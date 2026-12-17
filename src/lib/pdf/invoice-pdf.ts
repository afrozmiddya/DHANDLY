import { PDFDocument, type PDFFont, StandardFonts, rgb } from "pdf-lib";
import {
  buildNotoFontFaceCss,
  escapeHtml,
  renderHtmlToPdfBytes,
} from "@/lib/pdf/chromium-pdf";
import type { BusinessSettings, CustomerWithBalance, Invoice, InvoiceItem, Shop } from "@/lib/types";

export interface PdfFontSet {
  regular: PDFFont;
  bold: PDFFont;
  bengali?: PDFFont;
  devanagari?: PDFFont;
  unicodeReady: boolean;
}

export async function loadPdfFonts(pdf: PDFDocument): Promise<PdfFontSet> {
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  return {
    regular,
    bold,
    unicodeReady: true,
  };
}

export function pickSafeFontAndText(
  text: string,
  fonts: PdfFontSet,
  preferBold = false
): { font: PDFFont; text: string } {
  const hasBengali = /[\u0980-\u09FF]/.test(text);
  const hasDevanagari = /[\u0900-\u097F]/.test(text);

  if (hasBengali && !hasDevanagari && fonts.bengali) {
    return { font: fonts.bengali, text };
  }
  if (hasDevanagari && !hasBengali && fonts.devanagari) {
    return { font: fonts.devanagari, text };
  }
  if (!hasBengali && !hasDevanagari) {
    const safe = text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
    return { font: preferBold ? fonts.bold : fonts.regular, text: safe };
  }
  const fallbackSafe = text.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
  return { font: preferBold ? fonts.bold : fonts.regular, text: fallbackSafe };
}

export function drawMixedScriptText(
  page: import("pdf-lib").PDFPage,
  text: string,
  opts: {
    x: number;
    y: number;
    size: number;
    fonts: PdfFontSet;
    color: import("pdf-lib").RGB;
    preferBold?: boolean;
  }
): void {
  const runs = text.match(/[\u0980-\u09FF]+|[\u0900-\u097F]+|[^\u0980-\u09FF\u0900-\u097F]+/g) || [];
  let cursorX = opts.x;
  for (const run of runs) {
    const picked = pickSafeFontAndText(run, opts.fonts, opts.preferBold);
    try {
      page.drawText(picked.text, {
        x: cursorX,
        y: opts.y,
        size: opts.size,
        font: picked.font,
        color: opts.color,
      });
      cursorX += picked.font.widthOfTextAtSize(picked.text, opts.size);
    } catch {
      const safe = run.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
      const fallbackFont = opts.preferBold ? opts.fonts.bold : opts.fonts.regular;
      page.drawText(safe, {
        x: cursorX,
        y: opts.y,
        size: opts.size,
        font: fallbackFont,
        color: opts.color,
      });
      cursorX += fallbackFont.widthOfTextAtSize(safe, opts.size);
    }
  }
}

function fmtMoney(amount: number, currency = "INR"): string {
  const prefix = currency === "INR" ? "Rs. " : `${currency} `;
  return `${prefix}${amount.toFixed(2)}`;
}

function buildInvoiceHtml(params: {
  shop: Shop;
  settings: BusinessSettings;
  customer: CustomerWithBalance;
  invoice: Invoice;
  items: InvoiceItem[];
}): string {
  const { shop, settings, customer, invoice, items } = params;
  const businessTitle = settings.business_name || shop.name;
  const subInfo = [
    settings.address || shop.address || "",
    settings.phone || shop.phone || "",
    settings.gstin ? `GSTIN: ${settings.gstin}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
  const invDate = (invoice.invoice_date || invoice.created_at).slice(0, 10);
  const dueDate = (invoice.due_date || invDate).slice(0, 10);
  const currency = settings.currency || shop.currency || "INR";
  const balanceDue = Math.max(invoice.total_amount - invoice.paid_amount - (invoice.advance_used ?? 0), 0);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  ${buildNotoFontFaceCss()}
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Noto Sans', 'Noto Sans Bengali', 'Noto Sans Devanagari', sans-serif;
    color: #102A43;
    font-size: 11px;
    line-height: 1.45;
  }
  .banner {
    background: #102A43;
    color: #ffffff;
    padding: 14px 18px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-radius: 4px;
    margin-bottom: 18px;
  }
  .banner-title { font-size: 18px; font-weight: 700; letter-spacing: 0.3px; }
  .banner-sub { font-size: 9.5px; color: #d1e0eb; margin-top: 3px; }
  .banner-tag { font-size: 14px; font-weight: 700; color: #0F9D8A; }
  .meta-grid { display: flex; justify-content: space-between; gap: 24px; margin-bottom: 18px; }
  .meta-col { flex: 1; }
  .meta-col.right { max-width: 220px; }
  .label { font-size: 9px; font-weight: 700; color: #596678; letter-spacing: 0.4px; margin-bottom: 4px; }
  .cust-name { font-size: 12px; font-weight: 700; color: #102A43; }
  .muted { font-size: 10px; color: #596678; }
  .status { font-size: 10px; font-weight: 700; color: #0F9D8A; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  thead { display: table-header-group; }
  th {
    background: #f2f5fa;
    border-top: 1px solid #e0e6ed;
    border-bottom: 1px solid #e0e6ed;
    padding: 7px 6px;
    font-size: 9.5px;
    text-align: left;
    color: #102A43;
  }
  td {
    border-bottom: 1px solid #e0e6ed;
    padding: 7px 6px;
    font-size: 10px;
    vertical-align: top;
  }
  tr { break-inside: avoid; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .summary-wrap { display: flex; justify-content: flex-end; margin-top: 8px; break-inside: avoid; }
  .summary-table { width: 250px; border-collapse: collapse; }
  .summary-table td { border: none; padding: 3px 4px; font-size: 10px; }
  .summary-table tr.bold td { font-weight: 700; font-size: 11px; color: #102A43; }
  .footer {
    margin-top: 28px;
    padding-top: 10px;
    border-top: 1px solid #e0e6ed;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    break-inside: avoid;
  }
  .footer-thanks { color: #0F9D8A; font-weight: 700; font-size: 10px; margin-top: 4px; }
</style>
</head>
<body>
  <div class="banner">
    <div>
      <div class="banner-title">${escapeHtml(businessTitle.toUpperCase())}</div>
      ${subInfo ? `<div class="banner-sub">${escapeHtml(subInfo)}</div>` : ""}
    </div>
    <div class="banner-tag">TAX INVOICE</div>
  </div>

  <div class="meta-grid">
    <div class="meta-col">
      <div class="label">BILL TO:</div>
      <div class="cust-name">${escapeHtml(customer.business_name ? `${customer.name} (${customer.business_name})` : customer.name)}</div>
      ${customer.phone ? `<div class="muted">Phone: ${escapeHtml(customer.phone)}</div>` : ""}
      ${customer.address ? `<div class="muted">${escapeHtml(customer.address)}</div>` : ""}
      ${customer.gstin ? `<div class="muted">Customer GSTIN: ${escapeHtml(customer.gstin)}</div>` : ""}
    </div>
    <div class="meta-col right">
      <div class="label">INVOICE DETAILS:</div>
      <div class="cust-name" style="font-size:10.5px;">Invoice No: ${escapeHtml(invoice.invoice_number)}</div>
      <div class="muted">Date: ${escapeHtml(invDate)}</div>
      <div class="muted">Due Date: ${escapeHtml(dueDate)}</div>
      <div class="status">Status: ${escapeHtml(invoice.status.toUpperCase())}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:28px;">#</th>
        <th>ITEM DESCRIPTION</th>
        <th style="width:72px;">QTY</th>
        <th class="num" style="width:68px;">RATE</th>
        <th class="num" style="width:52px;">DISC%</th>
        <th class="num" style="width:82px;">TOTAL</th>
      </tr>
    </thead>
    <tbody>
      ${items
        .map(
          (item, idx) => `<tr>
        <td class="muted">${idx + 1}</td>
        <td><strong>${escapeHtml(item.description)}</strong></td>
        <td class="muted">${escapeHtml(item.quantity)} ${escapeHtml(item.unit)}</td>
        <td class="num muted">${item.unit_price.toFixed(2)}</td>
        <td class="num muted">${(item.discount_percent ?? 0).toFixed(1)}%</td>
        <td class="num"><strong>${item.line_total.toFixed(2)}</strong></td>
      </tr>`
        )
        .join("")}
    </tbody>
  </table>

  <div class="summary-wrap">
    <table class="summary-table">
      <tr><td class="muted">Subtotal</td><td class="num">${escapeHtml(fmtMoney(invoice.subtotal, currency))}</td></tr>
      <tr><td class="muted">Discount</td><td class="num">${escapeHtml(fmtMoney(invoice.discount_amount, currency))}</td></tr>
      <tr><td class="muted">Tax / GST</td><td class="num">${escapeHtml(fmtMoney(invoice.tax_amount, currency))}</td></tr>
      <tr><td class="muted">Additional Charges</td><td class="num">${escapeHtml(fmtMoney(invoice.additional_charges ?? 0, currency))}</td></tr>
      <tr class="bold"><td>Grand Total</td><td class="num">${escapeHtml(fmtMoney(invoice.total_amount, currency))}</td></tr>
      <tr><td class="muted">Advance Applied</td><td class="num">${escapeHtml(fmtMoney(invoice.advance_used ?? 0, currency))}</td></tr>
      <tr><td class="muted">Amount Paid</td><td class="num">${escapeHtml(fmtMoney(invoice.paid_amount, currency))}</td></tr>
      <tr class="bold"><td>Invoice Balance Due</td><td class="num">${escapeHtml(fmtMoney(balanceDue, currency))}</td></tr>
      <tr><td class="muted">Customer Total Outstanding</td><td class="num">${escapeHtml(fmtMoney(customer.outstanding_balance, currency))}</td></tr>
    </table>
  </div>

  <div class="footer">
    <div>
      <div class="muted">Terms: ${escapeHtml(invoice.payment_terms || settings.default_payment_terms || "Due on receipt")}</div>
      <div class="footer-thanks">${escapeHtml(settings.invoice_footer || "Thank you for your business!")}</div>
    </div>
    <div style="font-weight:700;font-size:10px;">Authorised Signatory</div>
  </div>
</body>
</html>`;
}

function hasNonWinAnsiChars(text: string): boolean {
  return /[^\x00-\xFF]/.test(text);
}

export async function generateInvoicePdfBytes(params: {
  shop: Shop;
  settings: BusinessSettings;
  customer: CustomerWithBalance;
  invoice: Invoice;
  items: InvoiceItem[];
}): Promise<Uint8Array> {
  const { shop, settings, customer, invoice, items } = params;
  const allText = [
    shop.name,
    shop.address,
    settings.business_name,
    settings.address,
    settings.invoice_footer,
    customer.name,
    customer.business_name,
    customer.address,
    ...items.map((i) => `${i.description} ${i.unit}`),
  ]
    .filter(Boolean)
    .join(" ");

  if (hasNonWinAnsiChars(allText)) {
    const htmlBytes = await renderHtmlToPdfBytes(buildInvoiceHtml(params));
    if (htmlBytes) {
      return htmlBytes;
    }
  }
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

  drawMixedScriptText(
    page,
    customer.business_name ? `${customer.name} (${customer.business_name})` : customer.name,
    { x: margin, y, size: 10.5, fonts, color: navy, preferBold: true }
  );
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
    drawMixedScriptText(currentPage, item.description.slice(0, 38), {
      x: cols.item,
      y,
      size: 9,
      fonts,
      color: navy,
      preferBold: true,
    });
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
