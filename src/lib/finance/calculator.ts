/**
 * Deterministic server-side financial calculation engine using integer minor units (paise)
 * so JavaScript floating-point precision never corrupts invoice or ledger math.
 */

export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}

export function fromPaise(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export interface LineCalcInput {
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountPercent?: number;
  taxRate?: number;
}

export interface LineCalcOutput extends LineCalcInput {
  grossPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  lineTotalPaise: number;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
}

export interface InvoiceCalcInput {
  items: LineCalcInput[];
  invoiceDiscountAmount?: number;
  invoiceDiscountPercent?: number;
  additionalCharges?: number;
  availableAdvance?: number;
  useAdvance?: boolean;
  requestedAdvanceAmount?: number;
  immediatePayment?: number;
}

export interface InvoiceCalcOutput {
  items: LineCalcOutput[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  additionalCharges: number;
  grandTotal: number;
  advanceUsed: number;
  paidAmount: number;
  balanceDue: number;
  status: "unpaid" | "partial" | "paid";
}

export function calculateInvoice(input: InvoiceCalcInput): InvoiceCalcOutput {
  let subtotalPaise = 0;
  let lineTaxPaise = 0;

  const calculatedItems: LineCalcOutput[] = input.items.map((item) => {
    const unitPaise = toPaise(item.unitPrice);
    const grossPaise = Math.round(unitPaise * item.quantity);
    const discPct = Math.max(0, Math.min(100, item.discountPercent ?? 0));
    const discountPaise = Math.round((grossPaise * discPct) / 100);
    const taxablePaise = Math.max(0, grossPaise - discountPaise);
    const taxRate = Math.max(0, Math.min(100, item.taxRate ?? 0));
    const taxPaise = Math.round((taxablePaise * taxRate) / 100);
    const lineTotalPaise = taxablePaise + taxPaise;

    subtotalPaise += taxablePaise;
    lineTaxPaise += taxPaise;

    return {
      ...item,
      grossPaise,
      discountPaise,
      taxablePaise,
      taxPaise,
      lineTotalPaise,
      discountAmount: fromPaise(discountPaise),
      taxAmount: fromPaise(taxPaise),
      lineTotal: fromPaise(lineTotalPaise),
    };
  });

  let invDiscountPaise = toPaise(input.invoiceDiscountAmount ?? 0);
  if (invDiscountPaise === 0 && (input.invoiceDiscountPercent ?? 0) > 0) {
    const pct = Math.max(0, Math.min(100, input.invoiceDiscountPercent ?? 0));
    invDiscountPaise = Math.round((subtotalPaise * pct) / 100);
  }
  invDiscountPaise = Math.min(invDiscountPaise, subtotalPaise);

  const additionalPaise = Math.max(0, toPaise(input.additionalCharges ?? 0));
  const grandTotalPaise = Math.max(0, subtotalPaise - invDiscountPaise + lineTaxPaise + additionalPaise);

  const availAdvPaise = Math.max(0, toPaise(input.availableAdvance ?? 0));
  let advanceUsedPaise = 0;
  if (input.useAdvance && availAdvPaise > 0) {
    const reqAdv =
      input.requestedAdvanceAmount !== undefined
        ? Math.max(0, toPaise(input.requestedAdvanceAmount))
        : availAdvPaise;
    advanceUsedPaise = Math.min(availAdvPaise, reqAdv, grandTotalPaise);
  }

  const remainingAfterAdvPaise = Math.max(0, grandTotalPaise - advanceUsedPaise);
  const immediatePayPaise = Math.max(0, toPaise(input.immediatePayment ?? 0));
  const settledPaise = Math.min(grandTotalPaise, advanceUsedPaise + immediatePayPaise);
  const balanceDuePaise = Math.max(0, grandTotalPaise - settledPaise);

  const status: "unpaid" | "partial" | "paid" =
    balanceDuePaise === 0 && grandTotalPaise >= 0
      ? settledPaise > 0 || grandTotalPaise === 0
        ? "paid"
        : "unpaid"
      : settledPaise > 0
      ? "partial"
      : "unpaid";

  return {
    items: calculatedItems,
    subtotal: fromPaise(subtotalPaise),
    discountAmount: fromPaise(invDiscountPaise),
    taxAmount: fromPaise(lineTaxPaise),
    additionalCharges: fromPaise(additionalPaise),
    grandTotal: fromPaise(grandTotalPaise),
    advanceUsed: fromPaise(advanceUsedPaise),
    paidAmount: fromPaise(Math.min(immediatePayPaise, remainingAfterAdvPaise)),
    balanceDue: fromPaise(balanceDuePaise),
    status,
  };
}
