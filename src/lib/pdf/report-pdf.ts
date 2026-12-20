import { businessDate } from "@/lib/business-date";
import { PDFDocument, rgb } from "pdf-lib";
import {
  buildNotoFontFaceCss,
  escapeHtml,
  renderHtmlToPdfBytes,
} from "@/lib/pdf/chromium-pdf";
import { drawMixedScriptText, loadPdfFonts } from "@/lib/pdf/invoice-pdf";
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
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  ${buildNotoFontFaceCss()}
  @page { size: A4; margin: 14mm; }
  body { margin: 0; font-family: 'Noto Sans', 'Noto Sans Bengali', 'Noto Sans Devanagari', sans-serif; color: #102A43; font-size: 10.5px; line-height: 1.45; }
  h1 { font-size: 16px; margin: 0 0 6px; color: #102A43; }
  .sub { font-size: 10.5px; color: #596678; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th { background: #f2f5fa; border-top: 1px solid #e0e6ed; border-bottom: 1px solid #e0e6ed; padding: 6px; text-align: left; font-size: 9.5px; }
  td { border-bottom: 1px solid #e0e6ed; padding: 6px; font-size: 9.5px; vertical-align: top; }
  tr { break-inside: avoid; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
</style>
</head>
<body>
  <h1>${escapeHtml(shop.name)} — Customer Ledger</h1>
  <div class="sub">
    Customer: <strong>${escapeHtml(customer.name)}</strong>${customer.phone ? ` (${escapeHtml(customer.phone)})` : ""}
    ${customer.address ? ` | ${escapeHtml(customer.address)}` : ""}
    | Outstanding: <strong>${escapeHtml(fmtRs(customer.outstanding_balance))}</strong>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:76px;">Date</th>
        <th style="width:92px;">Type</th>
        <th>Description</th>
        <th class="num" style="width:82px;">Debit</th>
        <th class="num" style="width:82px;">Credit</th>
      </tr>
    </thead>
    <tbody>
      ${entries
        .map(
          (e) => `<tr>
        <td>${escapeHtml((e.entry_date || e.created_at || "").slice(0, 10))}</td>
        <td>${escapeHtml(e.entry_type)}</td>
        <td>${escapeHtml(e.description || "")}</td>
        <td class="num">${escapeHtml(fmtRs(e.debit))}</td>
        <td class="num">${escapeHtml(fmtRs(e.credit))}</td>
      </tr>`
        )
        .join("")}
    </tbody>
  </table>
</body>
</html>`;

  const hasUnicode = /[^\x00-\xFF]/.test(
    [shop.name, customer.name, customer.address, ...entries.map((e) => e.description)]
      .filter(Boolean)
      .join(" ")
  );
  if (hasUnicode || entries.length > 35) {
    return await renderHtmlToPdfBytes(html);
  }

  const pdf = await PDFDocument.create();
  const fonts = await loadPdfFonts(pdf);
  const page = pdf.addPage([595.28, 841.89]);
  const navy = rgb(0.063, 0.165, 0.263);
  const slate = rgb(0.35, 0.4, 0.47);
  let y = 795;

  drawMixedScriptText(page, `${shop.name} - Customer Ledger`, {
    x: 42,
    y,
    size: 15,
    fonts,
    color: navy,
    preferBold: true,
  });
  y -= 20;

  drawMixedScriptText(
    page,
    `Customer: ${customer.name}${customer.phone ? ` (${customer.phone})` : ""} | Outstanding: ${fmtRs(customer.outstanding_balance)}`,
    { x: 42, y, size: 10, fonts, color: slate }
  );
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
    drawMixedScriptText(page, (e.description || "").slice(0, 42), {
      x: 185,
      y,
      size: 8.5,
      fonts,
      color: navy,
    });
    page.drawText(fmtRs(e.debit), { x: 430, y, size: 8.5, font: fonts.regular, color: navy });
    page.drawText(fmtRs(e.credit), { x: 500, y, size: 8.5, font: fonts.regular, color: navy });
    y -= 14;
  }

  return pdf.save();
}

export async function generateSummaryReportPdfBytes(params: {
  shop: Shop;
  reportType: "sales" | "dues";
  period?: string;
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
  const heading = reportType === "dues" ? "Customer Dues Report" : "Sales & Collections" + (params.period ? " (" + params.period + ")" : " Report");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  ${buildNotoFontFaceCss()}
  @page { size: A4; margin: 14mm; }
  body { margin: 0; font-family: 'Noto Sans', 'Noto Sans Bengali', 'Noto Sans Devanagari', sans-serif; color: #102A43; font-size: 11px; line-height: 1.5; }
  h1 { font-size: 16px; margin: 0 0 4px; color: #102A43; }
  .sub { font-size: 9.5px; color: #596678; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  th { background: #f2f5fa; border-top: 1px solid #e0e6ed; border-bottom: 1px solid #e0e6ed; padding: 7px 6px; text-align: left; font-size: 10px; }
  td { border-bottom: 1px solid #e0e6ed; padding: 7px 6px; font-size: 10px; }
  tr { break-inside: avoid; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .kpi-list { list-style: none; padding: 0; margin: 0; max-width: 360px; }
  .kpi-list li { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid #e0e6ed; }
</style>
</head>
<body>
  <h1>${escapeHtml(shop.name)} — ${escapeHtml(heading)}</h1>
  <div class="sub">Generated: ${escapeHtml(businessDate())}</div>
  ${
    reportType === "sales"
      ? `<ul class="kpi-list">
      <li><span>Today's Sales</span><strong>${escapeHtml(fmtRs(kpis.todaysSales))}</strong></li>
      <li><span>Total Revenue</span><strong>${escapeHtml(fmtRs(kpis.totalRevenue))}</strong></li>
      <li><span>Total Payments Received</span><strong>${escapeHtml(fmtRs(kpis.totalPaymentsReceived))}</strong></li>
      <li><span>Current Outstanding Dues</span><strong>${escapeHtml(fmtRs(kpis.totalOutstanding))}</strong></li>
      <li><span>Total Expenses</span><strong>${escapeHtml(fmtRs(kpis.totalExpenses))}</strong></li>
    </ul>`
      : `<table>
      <thead>
        <tr>
          <th>Customer</th>
          <th style="width:120px;">Phone</th>
          <th class="num" style="width:120px;">Outstanding</th>
        </tr>
      </thead>
      <tbody>
        ${customersWithDues
          .map(
            (c) => `<tr>
          <td>${escapeHtml(c.name)}${c.address ? ` <span style="color:#596678;">(${escapeHtml(c.address)})</span>` : ""}</td>
          <td>${escapeHtml(c.phone || "-")}</td>
          <td class="num"><strong>${escapeHtml(fmtRs(c.outstanding_balance))}</strong></td>
        </tr>`
          )
          .join("")}
      </tbody>
    </table>`
  }
</body>
</html>`;

  const hasUnicode = /[^\x00-\xFF]/.test(
    [shop.name, ...customersWithDues.map((c) => `${c.name} ${c.address || ""}`)]
      .filter(Boolean)
      .join(" ")
  );
  if (hasUnicode || (reportType === "dues" && customersWithDues.length > 35)) {
    return await renderHtmlToPdfBytes(html);
  }

  const pdf = await PDFDocument.create();
  const fonts = await loadPdfFonts(pdf);
  const page = pdf.addPage([595.28, 841.89]);
  const navy = rgb(0.063, 0.165, 0.263);
  const slate = rgb(0.35, 0.4, 0.47);
  let y = 795;

  drawMixedScriptText(page, `${shop.name} - ${heading}`, {
    x: 42,
    y,
    size: 15,
    fonts,
    color: navy,
    preferBold: true,
  });
  y -= 22;

  page.drawText(`Generated: ${businessDate()}`, {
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
      `Current Outstanding Dues: ${fmtRs(kpis.totalOutstanding)}`,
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
      drawMixedScriptText(page, c.name.slice(0, 32), { x: 42, y, size: 9, fonts, color: navy });
      page.drawText(c.phone || "-", { x: 260, y, size: 9, font: fonts.regular, color: slate });
      page.drawText(fmtRs(c.outstanding_balance), { x: 440, y, size: 9, font: fonts.regular, color: navy });
      y -= 15;
    }
  }

  return pdf.save();
}
