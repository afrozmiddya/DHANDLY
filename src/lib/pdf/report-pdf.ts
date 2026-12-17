import { PDFDocument, rgb } from "pdf-lib";
import { loadPdfFonts, pickSafeFontAndText } from "@/lib/pdf/invoice-pdf";
import type { CustomerLedgerEntry, CustomerWithBalance, Shop } from "@/lib/types";

function fmtRs(amount: number): string {
  return `Rs. ${Number(amount || 0).toFixed(2)}`;
}

export async function generateCustomerLedgerPdfBytes(params: {
  shop: Shop;
  customer: CustomerWithBalance;
  entries: CustomerLedgerEntry[];
}): Promise<Uint8Array> {
  const { shop, customer, entries } = params;
  const pdf = await PDFDocument.create();
  const fonts = await loadPdfFonts(pdf);
  const page = pdf.addPage([595.28, 841.89]);
  const navy = rgb(0.063, 0.165, 0.263);
  const slate = rgb(0.35, 0.4, 0.47);
  let y = 795;

  const title = pickSafeFontAndText(`${shop.name} - Customer Ledger`, fonts, true);
  page.drawText(title.text, { x: 42, y, size: 15, font: title.font, color: navy });
  y -= 20;

  const cust = pickSafeFontAndText(
    `Customer: ${customer.name}${customer.phone ? ` (${customer.phone})` : ""} | Outstanding: ${fmtRs(customer.outstanding_balance)}`,
    fonts
  );
  page.drawText(cust.text, { x: 42, y, size: 10, font: cust.font, color: slate });
  y -= 24;

  page.drawText("Date", { x: 42, y, size: 9, font: fonts.bold, color: navy });
  page.drawText("Type", { x: 115, y, size: 9, font: fonts.bold, color: navy });
  page.drawText("Description", { x: 185, y, size: 9, font: fonts.bold, color: navy });
  page.drawText("Debit", { x: 430, y, size: 9, font: fonts.bold, color: navy });
  page.drawText("Credit", { x: 500, y, size: 9, font: fonts.bold, color: navy });
  y -= 16;

  for (const e of entries.slice(0, 35)) {
    if (y < 60) break;
    page.drawText((e.created_at || "").slice(0, 10), {
      x: 42,
      y,
      size: 8.5,
      font: fonts.regular,
      color: slate,
    });
    page.drawText(e.entry_type, { x: 115, y, size: 8.5, font: fonts.regular, color: slate });
    const desc = pickSafeFontAndText((e.description || "").slice(0, 42), fonts);
    page.drawText(desc.text, { x: 185, y, size: 8.5, font: desc.font, color: navy });
    page.drawText(fmtRs(e.debit), { x: 430, y, size: 8.5, font: fonts.regular, color: navy });
    page.drawText(fmtRs(e.credit), { x: 500, y, size: 8.5, font: fonts.regular, color: navy });
    y -= 14;
  }

  return pdf.save();
}

export async function generateSummaryReportPdfBytes(params: {
  shop: Shop;
  reportType: "sales" | "dues";
  kpis: {
    todaysSales: number;
    totalRevenue: number;
    totalPaymentsReceived: number;
    totalOutstanding: number;
    totalExpenses: number;
  };
  customersWithDues: CustomerWithBalance[];
}): Promise<Uint8Array> {
  const { shop, reportType, kpis, customersWithDues } = params;
  const pdf = await PDFDocument.create();
  const fonts = await loadPdfFonts(pdf);
  const page = pdf.addPage([595.28, 841.89]);
  const navy = rgb(0.063, 0.165, 0.263);
  const slate = rgb(0.35, 0.4, 0.47);
  let y = 795;

  const heading = reportType === "dues" ? "Customer Dues Report" : "Sales & Collections Report";
  const title = pickSafeFontAndText(`${shop.name} - ${heading}`, fonts, true);
  page.drawText(title.text, { x: 42, y, size: 15, font: title.font, color: navy });
  y -= 22;

  page.drawText(`Generated: ${new Date().toISOString().slice(0, 10)}`, {
    x: 42,
    y,
    size: 9,
    font: fonts.regular,
    color: slate,
  });
  y -= 22;

  if (reportType === "sales") {
    const lines = [
      `Today's Sales: ${fmtRs(kpis.todaysSales)}`,
      `Total Revenue: ${fmtRs(kpis.totalRevenue)}`,
      `Total Payments Received: ${fmtRs(kpis.totalPaymentsReceived)}`,
      `Total Outstanding Dues: ${fmtRs(kpis.totalOutstanding)}`,
      `Total Expenses: ${fmtRs(kpis.totalExpenses)}`,
    ];
    for (const line of lines) {
      page.drawText(line, { x: 42, y, size: 10.5, font: fonts.regular, color: navy });
      y -= 18;
    }
  } else {
    page.drawText("Customer", { x: 42, y, size: 9.5, font: fonts.bold, color: navy });
    page.drawText("Phone", { x: 260, y, size: 9.5, font: fonts.bold, color: navy });
    page.drawText("Outstanding", { x: 440, y, size: 9.5, font: fonts.bold, color: navy });
    y -= 16;

    for (const c of customersWithDues.slice(0, 35)) {
      if (y < 60) break;
      const namePick = pickSafeFontAndText(c.name.slice(0, 32), fonts);
      page.drawText(namePick.text, { x: 42, y, size: 9, font: namePick.font, color: navy });
      page.drawText(c.phone || "-", { x: 260, y, size: 9, font: fonts.regular, color: slate });
      page.drawText(fmtRs(c.outstanding_balance), { x: 440, y, size: 9, font: fonts.regular, color: navy });
      y -= 15;
    }
  }

  return pdf.save();
}
