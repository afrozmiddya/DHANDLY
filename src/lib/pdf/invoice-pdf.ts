import fs from "node:fs";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, StandardFonts, rgb } from "pdf-lib";
import type { BusinessSettings, CustomerWithBalance, Invoice, InvoiceItem, Shop } from "@/lib/types";

export interface PdfFontSet {
  regular: PDFFont;
  bold: PDFFont;
  bengali?: PDFFont;
  devanagari?: PDFFont;
  unicodeReady: boolean;
}

function tryReadFont(filename: string): Uint8Array | null {
  const candidates = [
    path.join(process.cwd(), "public", "fonts", filename),
    path.join(process.cwd(), "src", "lib", "pdf", "fonts", filename),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p);
    }
  }
  return null;
}

function ensureFontkitRegeneratorRuntime(): void {
  const g = globalThis as unknown as { regeneratorRuntime?: unknown };
  if (g.regeneratorRuntime) return;
  g.regeneratorRuntime = {
    mark<T>(fn: T): T {
      return fn;
    },
    wrap(
      innerFn: (ctx: {
        prev: number;
        next: number;
        done: boolean;
        stop: () => undefined;
        abrupt: (type: string, val?: unknown) => unknown;
      }) => unknown
    ) {
      const ctx = {
        prev: 0,
        next: 0,
        done: false,
        stop() {
          ctx.done = true;
          return undefined;
        },
        abrupt(_type: string, val?: unknown) {
          ctx.done = true;
          return val;
        },
      };
      return {
        next(): IteratorResult<unknown> {
          if (ctx.done) return { value: undefined, done: true };
          ctx.prev = ctx.next;
          const value = innerFn(ctx);
          if (ctx.done) return { value: undefined, done: true };
          return { value, done: false };
        },
        [Symbol.iterator]() {
          return this;
        },
      };
    },
  };
}

export async function loadPdfFonts(pdf: PDFDocument): Promise<PdfFontSet> {
  ensureFontkitRegeneratorRuntime();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const latinBytes = tryReadFont("NotoSans-Regular.ttf");
  const bnBytes = tryReadFont("NotoSansBengali-Regular.ttf");
  const hiBytes = tryReadFont("NotoSansDevanagari-Regular.ttf");

  const unicodeLatin = latinBytes ? await pdf.embedFont(latinBytes) : regular;
  const bengali = bnBytes ? await pdf.embedFont(bnBytes) : undefined;
  const devanagari = hiBytes ? await pdf.embedFont(hiBytes) : undefined;

  return {
    regular: unicodeLatin,
    bold,
    bengali,
    devanagari,
    unicodeReady: Boolean(bengali && devanagari),
  };
}

export function pickSafeFontAndText(
  text: string,
  fonts: PdfFontSet,
  preferBold = false
): { font: PDFFont; text: string } {
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const hasDevanagari = /[\u0900-\u097F]/.test(text);

  if (hasBengali && fonts.bengali) {
    return { font: fonts.bengali, text };
  }
  if (hasDevanagari && fonts.devanagari) {
    return { font: fonts.devanagari, text };
  }
  if (!hasBengali && !hasDevanagari) {
    // Strip any other non-WinAnsi chars only if using StandardFonts
    const safe = text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
    return { font: preferBold ? fonts.bold : fonts.regular, text: safe };
  }
  // Fallback when Noto TTF fonts are not yet placed in public/fonts/: avoid WinAnsi encoding crash
  const fallbackSafe = text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
  return { font: preferBold ? fonts.bold : fonts.regular, text: fallbackSafe };
}

function fmtMoney(amount: number, currency = "INR"): string {
  const prefix = currency === "INR" ? "Rs. " : `${currency} `;
  return `${prefix}${amount.toFixed(2)}`;
}

export async function generateInvoicePdfBytes(params: {
  shop: Shop;
  settings: BusinessSettings;
  customer: CustomerWithBalance;
  invoice: Invoice;
  items: InvoiceItem[];
}): Promise<Uint8Array> {
  const { shop, settings, customer, invoice, items } = params;
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4 in points
  const fonts = await loadPdfFonts(pdf);
  const fontRegular = fonts.regular;
  const fontBold = fonts.bold;

  const navy = rgb(0.063, 0.165, 0.263); // #102A43
  const teal = rgb(0.059, 0.616, 0.541); // #0F9D8A
  const slate = rgb(0.35, 0.4, 0.47);
  const border = rgb(0.88, 0.9, 0.93);
  const white = rgb(1, 1, 1);

  const margin = 42;
  const pageWidth = 595.28;
  let y = 800;

  // Header Banner
  page.drawRectangle({
    x: margin,
    y: y - 54,
    width: pageWidth - margin * 2,
    height: 62,
    color: navy,
  });

  const businessTitle = settings.business_name || shop.name;
  page.drawText(businessTitle.toUpperCase(), {
    x: margin + 16,
    y: y - 22,
    size: 16,
    font: fontBold,
    color: white,
  });

  const subInfo = [
    settings.address || shop.address || "",
    settings.phone || shop.phone || "",
    settings.gstin ? `GSTIN: ${settings.gstin}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
  if (subInfo) {
    page.drawText(subInfo.slice(0, 90), {
      x: margin + 16,
      y: y - 40,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.82, 0.88, 0.92),
    });
  }

  page.drawText("TAX INVOICE", {
    x: pageWidth - margin - 110,
    y: y - 24,
    size: 13,
    font: fontBold,
    color: teal,
  });

  y -= 82;

  // Bill To & Invoice Metadata
  page.drawText("BILL TO:", { x: margin, y, size: 8.5, font: fontBold, color: slate });
  page.drawText("INVOICE DETAILS:", { x: 350, y, size: 8.5, font: fontBold, color: slate });
  y -= 15;

  const custNamePick = pickSafeFontAndText(
    customer.business_name ? `${customer.name} (${customer.business_name})` : customer.name,
    fonts,
    true
  );
  page.drawText(custNamePick.text, {
    x: margin,
    y,
    size: 10.5,
    font: custNamePick.font,
    color: navy,
  });
  page.drawText(`Invoice No: ${invoice.invoice_number}`, {
    x: 350,
    y,
    size: 9.5,
    font: fontBold,
    color: navy,
  });
  y -= 14;

  if (customer.phone) {
    page.drawText(`Phone: ${customer.phone}`, { x: margin, y, size: 9, font: fontRegular, color: slate });
  }
  const invDate = (invoice.invoice_date || invoice.created_at).slice(0, 10);
  page.drawText(`Date: ${invDate}`, { x: 350, y, size: 9, font: fontRegular, color: slate });
  y -= 13;

  if (customer.address) {
    page.drawText(customer.address.slice(0, 52), { x: margin, y, size: 9, font: fontRegular, color: slate });
  }
  page.drawText(`Due Date: ${(invoice.due_date || invDate).slice(0, 10)}`, {
    x: 350,
    y,
    size: 9,
    font: fontRegular,
    color: slate,
  });
  y -= 13;

  if (customer.gstin) {
    page.drawText(`Customer GSTIN: ${customer.gstin}`, { x: margin, y, size: 8.5, font: fontRegular, color: slate });
  }
  page.drawText(`Status: ${invoice.status.toUpperCase()}`, {
    x: 350,
    y,
    size: 9,
    font: fontBold,
    color: teal,
  });

  y -= 26;

  // Table Header
  const cols = {
    sl: margin + 8,
    item: margin + 32,
    qty: 280,
    rate: 345,
    disc: 415,
    total: 480,
  };

  const drawTableHeader = (targetPage: typeof page, topY: number) => {
    targetPage.drawRectangle({
      x: margin,
      y: topY - 16,
      width: pageWidth - margin * 2,
      height: 22,
      color: rgb(0.95, 0.96, 0.98),
      borderColor: border,
      borderWidth: 1,
    });
    targetPage.drawText("#", { x: cols.sl, y: topY - 10, size: 8.5, font: fontBold, color: navy });
    targetPage.drawText("ITEM DESCRIPTION", { x: cols.item, y: topY - 10, size: 8.5, font: fontBold, color: navy });
    targetPage.drawText("QTY", { x: cols.qty, y: topY - 10, size: 8.5, font: fontBold, color: navy });
    targetPage.drawText("RATE", { x: cols.rate, y: topY - 10, size: 8.5, font: fontBold, color: navy });
    targetPage.drawText("DISC%", { x: cols.disc, y: topY - 10, size: 8.5, font: fontBold, color: navy });
    targetPage.drawText("TOTAL", { x: cols.total, y: topY - 10, size: 8.5, font: fontBold, color: navy });
  };

  let currentPage = page;
  drawTableHeader(currentPage, y);
  y -= 28;

  items.forEach((item, index) => {
    if (y < 140) {
      currentPage = pdf.addPage([595.28, 841.89]);
      y = 790;
      currentPage.drawText(`${businessTitle} — ${invoice.invoice_number} (cont.)`, {
        x: margin,
        y,
        size: 9,
        font: fontBold,
        color: slate,
      });
      y -= 22;
      drawTableHeader(currentPage, y);
      y -= 28;
    }
    currentPage.drawText(String(index + 1), { x: cols.sl, y, size: 9, font: fontRegular, color: slate });
    const descPick = pickSafeFontAndText(item.description.slice(0, 38), fonts, true);
    currentPage.drawText(descPick.text, { x: cols.item, y, size: 9, font: descPick.font, color: navy });
    currentPage.drawText(`${item.quantity} ${item.unit}`, { x: cols.qty, y, size: 9, font: fontRegular, color: slate });
    currentPage.drawText(item.unit_price.toFixed(2), { x: cols.rate, y, size: 9, font: fontRegular, color: slate });
    currentPage.drawText(`${(item.discount_percent ?? 0).toFixed(1)}%`, { x: cols.disc, y, size: 9, font: fontRegular, color: slate });
    currentPage.drawText(item.line_total.toFixed(2), { x: cols.total, y, size: 9, font: fontBold, color: navy });

    currentPage.drawLine({
      start: { x: margin, y: y - 6 },
      end: { x: pageWidth - margin, y: y - 6 },
      thickness: 0.5,
      color: border,
    });
    y -= 20;
  });

  if (y < 210) {
    currentPage = pdf.addPage([595.28, 841.89]);
    y = 780;
  }

  y -= 10;

  // Totals Summary Box
  const summaryX = 340;
  const valX = 465;
  const currency = settings.currency || shop.currency || "INR";

  const rows: Array<[string, string, boolean?]> = [
    ["Subtotal", fmtMoney(invoice.subtotal, currency)],
    ["Discount", fmtMoney(invoice.discount_amount, currency)],
    ["Tax / GST", fmtMoney(invoice.tax_amount, currency)],
    ["Additional Charges", fmtMoney(invoice.additional_charges ?? 0, currency)],
    ["Grand Total", fmtMoney(invoice.total_amount, currency), true],
    ["Advance Applied", fmtMoney(invoice.advance_used ?? 0, currency)],
    ["Amount Paid", fmtMoney(invoice.paid_amount, currency)],
    [
      "Invoice Balance Due",
      fmtMoney(Math.max(invoice.total_amount - invoice.paid_amount - (invoice.advance_used ?? 0), 0), currency),
      true,
    ],
    ["Customer Total Outstanding", fmtMoney(customer.outstanding_balance, currency)],
  ];

  for (const [label, val, bold] of rows) {
    currentPage.drawText(label, {
      x: summaryX,
      y,
      size: bold ? 9.5 : 8.5,
      font: bold ? fontBold : fontRegular,
      color: bold ? navy : slate,
    });
    currentPage.drawText(val, {
      x: valX,
      y,
      size: bold ? 9.5 : 8.5,
      font: bold ? fontBold : fontRegular,
      color: bold ? navy : slate,
    });
    y -= 15;
  }

  // Footer & Signature
  const footerY = 85;
  currentPage.drawLine({
    start: { x: margin, y: footerY + 28 },
    end: { x: pageWidth - margin, y: footerY + 28 },
    thickness: 0.75,
    color: border,
  });

  currentPage.drawText(`Terms: ${invoice.payment_terms || settings.default_payment_terms || "Due on receipt"}`, {
    x: margin,
    y: footerY + 12,
    size: 8,
    font: fontRegular,
    color: slate,
  });
  currentPage.drawText(settings.invoice_footer || "Thank you for your business!", {
    x: margin,
    y: footerY - 2,
    size: 8.5,
    font: fontBold,
    color: teal,
  });
  currentPage.drawText("Authorised Signatory", {
    x: pageWidth - margin - 105,
    y: footerY - 2,
    size: 8.5,
    font: fontBold,
    color: navy,
  });

  return pdf.save();
}
