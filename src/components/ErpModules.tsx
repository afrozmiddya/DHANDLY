"use client";

import { calculateInvoice } from "@/lib/finance/calculator";
import React, { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n/context";
import {
  ArrowLeft,
  Download,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  ActivityLog,
  CustomerLedgerEntry,
  CustomerWithBalance,
  Invoice,
  Payment,
  Product,
  ProductReturn,
  Purchase,
  Supplier,
} from "@/lib/types";

function fmtInr(n: number) {
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function CustomerProfileView({
  customerId,
  onBack,
  onNotify,
  onRefresh,
}: {
  customerId: string;
  onBack: () => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefresh: () => void;
}) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<"overview" | "invoices" | "payments" | "returns" | "ledger" | "activity">("overview");
  const [profile, setProfile] = useState<{
    customer: CustomerWithBalance;
    invoices: Invoice[];
    payments: Payment[];
    returns: ProductReturn[];
    ledger: CustomerLedgerEntry[];
    activity: ActivityLog[];
  } | null>(null);
  const [obType, setObType] = useState<"due" | "advance" | "none">("due");
  const [obAmount, setObAmount] = useState("");
  const [savingOb, setSavingOb] = useState(false);

  async function load() {
    const res = await fetch(`/api/customers/${customerId}`);
    if (res.ok) setProfile(await res.json());
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  async function handleSetOpeningBalance(e: React.FormEvent) {
    e.preventDefault();
    setSavingOb(true);
    try {
      const res = await fetch(`/api/customers/${customerId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: obType,
          amount: obType === "none" ? 0 : Number(obAmount || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to set opening balance");
      onNotify("Opening balance initialized in ledger", "success");
      await load();
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "error");
    } finally {
      setSavingOb(false);
    }
  }

  function exportLedgerCsv() {
    if (!profile) return;
    const rows = [
      ["Date", "Type", "Reference", "Debit", "Credit", "Balance", "Status", "Description"],
      ...profile.ledger.map((l) => [
        l.entry_date.slice(0, 10),
        l.entry_type,
        l.reference_number || "",
        String(l.debit),
        String(l.credit),
        String(l.running_balance ?? 0),
        l.balance_type || "",
        l.description.replace(/"/g, '""'),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ledger-${profile.customer.name.replace(/\s+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!profile) return <div className="text-xs text-slate-500 p-4">{t.common.loading}</div>;

  const { customer } = profile;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Customers
        </button>
        <div className="text-right">
          <h2 className="text-base font-bold text-slate-900">{customer.name}</h2>
          <p className="text-xs text-slate-500">
            {customer.phone || "No phone"} {customer.business_name ? `• ${customer.business_name}` : ""}
          </p>
        </div>
      </div>

      {/* Financial Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-slate-500">Total Invoiced</div>
          <div className="text-base font-bold tabular-nums">{fmtInr(customer.total_billed)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-slate-500">Total Paid</div>
          <div className="text-base font-bold tabular-nums text-emerald-700">{fmtInr(customer.total_paid)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-slate-500">Total Returns</div>
          <div className="text-base font-bold tabular-nums">{fmtInr(customer.total_returns ?? 0)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-slate-500">Outstanding Due</div>
          <div className="text-base font-bold tabular-nums text-amber-700">{fmtInr(customer.outstanding_balance)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-[11px] text-slate-500">Available Advance</div>
          <div className="text-base font-bold tabular-nums text-teal-700">{fmtInr(customer.advance_balance ?? 0)}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {(["overview", "invoices", "payments", "returns", "ledger", "activity"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
              tab === t ? "bg-teal-700 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
            <h3 className="font-semibold text-slate-900 text-sm">Customer Details</h3>
            <div><span className="text-slate-500">Type:</span> {customer.customer_type || "retail"}</div>
            <div><span className="text-slate-500">Email:</span> {customer.email || "—"}</div>
            <div><span className="text-slate-500">GSTIN:</span> {customer.gstin || "—"}</div>
            <div><span className="text-slate-500">Billing Address:</span> {customer.address || "—"}</div>
            <div><span className="text-slate-500">Shipping Address:</span> {customer.shipping_address || "—"}</div>
            <div><span className="text-slate-500">Notes:</span> {customer.notes || "—"}</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
            <h3 className="font-semibold text-slate-900 text-sm">Opening Balance</h3>
            {customer.opening_balance_set ? (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                Initialized as <strong className="uppercase">{customer.opening_balance_type}</strong>:{" "}
                <strong>{fmtInr(customer.opening_balance_amount ?? 0)}</strong>
              </div>
            ) : (
              <form onSubmit={handleSetOpeningBalance} className="space-y-2.5">
                <div className="flex gap-2">
                  {(["due", "advance", "none"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setObType(t)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize border ${
                        obType === t ? "border-teal-700 bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600"
                      }`}
                    >
                      {t === "due" ? "Opening Due" : t === "advance" ? "Opening Advance" : "Zero"}
                    </button>
                  ))}
                </div>
                {obType !== "none" && (
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={obAmount}
                    onChange={(e) => setObAmount(e.target.value)}
                    placeholder="Amount ₹ (positive number)"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
                  />
                )}
                <button
                  type="submit"
                  disabled={savingOb}
                  className="rounded-lg bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {savingOb ? "Saving..." : "Initialize Opening Balance"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {tab === "invoices" && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2">Invoice #</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2 text-right">Total</th>
                <th className="px-4 py-2 text-right">Paid</th>
                <th className="px-4 py-2 text-right">PDF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profile.invoices.map((i) => (
                <tr key={i.id}>
                  <td className="px-4 py-2 font-mono">{i.invoice_number}</td>
                  <td className="px-4 py-2 uppercase text-[10px]">{i.status}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtInr(i.total_amount)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-emerald-700">{fmtInr(i.paid_amount)}</td>
                  <td className="px-4 py-2 text-right">
                    <a
                      href={`/api/invoices/${i.id}/pdf`}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" /> PDF
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "payments" && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Method</th>
                <th className="px-4 py-2">Notes</th>
                <th className="px-4 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profile.payments.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2">{p.paid_at.slice(0, 10)}</td>
                  <td className="px-4 py-2 uppercase text-[10px]">{p.method}</td>
                  <td className="px-4 py-2">{p.notes || "—"}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-emerald-700">{fmtInr(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "returns" && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2">Return #</th>
                <th className="px-4 py-2">Invoice</th>
                <th className="px-4 py-2">Settlement</th>
                <th className="px-4 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profile.returns.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2 font-mono">{r.return_number}</td>
                  <td className="px-4 py-2">{r.invoice_number}</td>
                  <td className="px-4 py-2 uppercase text-[10px]">{r.settlement_type}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtInr(r.total_amount)}</td>
                </tr>
              ))}
              {profile.returns.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-400">{t.common.noData}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === "ledger" && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={exportLedgerCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export Ledger CSV
            </button>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2">Date</th>
                  <th className="px-4 py-2">Type</th>
                  <th className="px-4 py-2">Reference</th>
                  <th className="px-4 py-2 text-right">Debit</th>
                  <th className="px-4 py-2 text-right">Credit</th>
                  <th className="px-4 py-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profile.ledger.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-2">{e.entry_date.slice(0, 10)}</td>
                    <td className="px-4 py-2 font-mono text-[10px]">{e.entry_type}</td>
                    <td className="px-4 py-2">{e.reference_number || "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-amber-700">{e.debit > 0 ? fmtInr(e.debit) : "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-emerald-700">{e.credit > 0 ? fmtInr(e.credit) : "—"}</td>
                    <td className="px-4 py-2 text-right tabular-nums font-semibold">
                      {fmtInr(e.running_balance ?? 0)} <span className="text-[10px] uppercase text-slate-400">{e.balance_type}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "activity" && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
          {profile.activity.map((a) => (
            <div key={a.id} className="border-l-2 border-teal-600 pl-3 py-1">
              <div className="text-slate-800">{a.summary}</div>
              <div className="text-[10px] text-slate-400">{a.created_at.slice(0, 19)}</div>
            </div>
          ))}
          {profile.activity.length === 0 && <div className="text-slate-400">{t.common.noData}</div>}
        </div>
      )}
    </div>
  );
}

export function ProInvoicesModule({
  onNotify,
  onRefresh,
}: {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefresh: () => void;
}) {
  const { t } = useLanguage();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [lines, setLines] = useState<Array<{ productId: string; quantity: number; discountPercent: number; taxRate: number }>>([]);
  const [invDiscount, setInvDiscount] = useState("0");
  const [addCharges, setAddCharges] = useState("0");
  const [useAdvance, setUseAdvance] = useState(false);
  const [immediatePayment, setImmediatePayment] = useState("0");
  const [submitting, setSubmitting] = useState(false);
  const invoiceIdemKeyRef = useRef<string>(crypto.randomUUID());

  async function load() {
    const [iRes, cRes, pRes] = await Promise.all([
      fetch("/api/invoices"),
      fetch("/api/customers"),
      fetch("/api/products"),
    ]);
    if (iRes.ok) setInvoices((await iRes.json()).invoices || []);
    if (cRes.ok) {
      const cs = (await cRes.json()).customers || [];
      setCustomers(cs);

    }
    if (pRes.ok) {
      const ps = (await pRes.json()).products || [];
      setProducts(ps);

    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || lines.length === 0) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          items: lines,
          invoiceDiscountAmount: Number(invDiscount || 0),
          additionalCharges: Number(addCharges || 0),
          useAdvance,
          immediatePayment: Number(immediatePayment || 0),
          idempotencyKey: invoiceIdemKeyRef.current,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create invoice");
      invoiceIdemKeyRef.current = crypto.randomUUID();
      onNotify(`Invoice ${data.invoice.invoice_number} created (₹${data.invoice.total_amount})`, "success");
      setShowCreate(false);
      setLines([]);
      setCustomerId("");
      setImmediatePayment("0");
      setInvDiscount("0");
      setAddCharges("0");
      setUseAdvance(false);
      await load();
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(invoiceId: string) {
    const reason = window.prompt("Enter cancellation reason (stock & ledger will be reversed):");
    if (!reason) return;
    const res = await fetch(`/api/invoices/${invoiceId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (res.ok) {
      onNotify(`Cancelled ${data.invoice.invoice_number}`, "success");
      await load();
      onRefresh();
    } else {
      onNotify(data.error || "Cancel failed", "error");
    }
  }

  const selectedCustomer = customers.find((c) => c.id === customerId);
  const preview = calculateInvoice({
    items: lines.flatMap(line => {
      const product = products.find(p => p.id === line.productId);
      return product ? [{...line, productName:product.name, unit:product.unit, unitPrice:product.price}] : [];
    }),
    invoiceDiscountAmount:Number(invDiscount), additionalCharges:Number(addCharges),
    availableAdvance:selectedCustomer?.advance_balance ?? 0, useAdvance, immediatePayment:Number(immediatePayment)
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t.modules.invoicesTitle}</h2>
          <p className="text-xs text-slate-500">
            Server-calculated invoices with genuine A4 PDF downloads, advance allocation &amp; cancellation reversals.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
        >
          <Plus className="h-3.5 w-3.5" />
          {showCreate ? "Close Builder" : "New Invoice"}
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Customer</span>
              <select
                required value={customerId}
                onChange={(e) => {setCustomerId(e.target.value); setUseAdvance(false); setImmediatePayment("0");}}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
              >
                <option value="">Select customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Adv: {fmtInr(c.advance_balance ?? 0)} | Due: {fmtInr(c.outstanding_balance)})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Invoice Discount ₹</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={invDiscount}
                onChange={(e) => setInvDiscount(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Additional Charges ₹</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={addCharges}
                onChange={(e) => setAddCharges(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700">Line Items</span>
              <button
                type="button"
                onClick={() =>
                  products[0] &&
                  setLines([...lines, { productId: "", quantity: 1, discountPercent: 0, taxRate: 0 }])
                }
                className="rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50"
              >
                + Add Item
              </button>
            </div>
            {lines.length > 0 && <div className="grid grid-cols-12 gap-2 text-xs">
              <span className="col-span-5">Product</span><span className="col-span-2">Qty</span>
              <span className="col-span-2">Disc %</span><span className="col-span-2">Tax %</span></div>}
            {lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  required aria-label="Product" value={line.productId}
                  onChange={(e) => {
                    const next = [...lines];
                    const item = products.find(p => p.id === e.target.value);
                    next[idx] = {...line,productId:e.target.value,taxRate:item?.tax_rate ?? 0,discountPercent:item?.default_discount ?? 0};
                    setLines(next);
                  }}
                  className="col-span-5 rounded-lg border border-slate-200 px-2 py-1.5"
                >
                  <option value="">Select product</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({fmtInr(p.price)}/{p.unit}, stock: {p.stock_qty})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required aria-label="Quantity" value={line.quantity}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx].quantity = Number(e.target.value);
                    setLines(next);
                  }}
                  placeholder="Qty"
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5"
                />
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  required aria-label="Discount percent" value={line.discountPercent}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx].discountPercent = Number(e.target.value);
                    setLines(next);
                  }}
                  placeholder="Disc%"
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5"
                />
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  required aria-label="Tax percent" value={line.taxRate}
                  onChange={(e) => {
                    const next = [...lines];
                    next[idx].taxRate = Number(e.target.value);
                    setLines(next);
                  }}
                  placeholder="Tax%"
                  className="col-span-2 rounded-lg border border-slate-200 px-2 py-1.5"
                />
                <button
                  type="button"
                  aria-label="Remove line"
                  onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                  className="col-span-1 text-red-600 hover:text-red-800 flex justify-center"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={useAdvance}
                onChange={(e) => setUseAdvance(e.target.checked)}
              />
              Apply Available Customer Advance ({fmtInr(selectedCustomer?.advance_balance ?? 0)})
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Immediate Payment ₹</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={immediatePayment}
                onChange={(e) => setImmediatePayment(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
              />
            </label>
          </div>

          <p aria-live="polite" className="rounded bg-teal-50 p-3 font-medium">
            Estimated total {fmtInr(preview.grandTotal)} · Advance used {fmtInr(preview.advanceUsed)} · Due {fmtInr(preview.balanceDue)}
          </p>
          <button
            type="submit"
            disabled={submitting || !customerId || !lines.length || Number(immediatePayment) > preview.grandTotal - preview.advanceUsed}
            className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {submitting ? "Generating..." : "Create Server-Calculated Invoice"}
          </button>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">Invoice #</th>
              <th className="px-4 py-2.5 font-medium">Customer</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium text-right">Total</th>
              <th className="px-4 py-2.5 font-medium text-right">Paid / Adv</th>
              <th className="px-4 py-2.5 font-medium text-right">Balance</th>
              <th className="px-4 py-2.5 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoices.map((inv) => {
              const settled = inv.paid_amount + (inv.advance_used ?? 0);
              const bal = inv.status === "cancelled" ? 0 : Math.max(inv.total_amount - settled, 0);
              return (
                <tr key={inv.id}>
                  <td className="px-4 py-2.5 font-mono text-[11px]">{inv.invoice_number}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{inv.customer_name || "Customer"}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        inv.status === "paid"
                          ? "bg-emerald-100 text-emerald-800"
                          : inv.status === "cancelled"
                          ? "bg-slate-200 text-slate-600"
                          : inv.status === "partial"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{fmtInr(inv.total_amount)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{fmtInr(settled)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-amber-700">{fmtInr(bal)}</td>
                  <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                    <a
                      href={`/api/invoices/${inv.id}/pdf`}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50"
                    >
                      <Download className="h-3 w-3" /> PDF
                    </a>
                    <button
                      type="button"
                      onClick={() => window.open("/api/invoices/" + inv.id + "/pdf?inline=1", "_blank", "noopener,noreferrer")}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50"
                    >
                      <Printer className="h-3 w-3" /> Print preview
                    </button>
                    {inv.status !== "cancelled" && inv.status !== "void" && (
                      <button
                        type="button"
                        onClick={() => handleCancel(inv.id)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[11px] text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-3 w-3" /> Cancel
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ReturnsModule({
  onNotify,
  onRefresh,
}: {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefresh: () => void;
}) {
  const { t } = useLanguage();
  const [returns, setReturns] = useState<ProductReturn[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceId, setInvoiceId] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [settlementType, setSettlementType] = useState<"advance" | "cash" | "upi">("advance");
  const [restoreStock, setRestoreStock] = useState(true);
  const [reason, setReason] = useState("");
  const returnIdemKeyRef = useRef<string>(crypto.randomUUID());

  async function load() {
    const [rRes, iRes, pRes] = await Promise.all([
      fetch("/api/returns"),
      fetch("/api/invoices"),
      fetch("/api/products"),
    ]);
    if (rRes.ok) setReturns((await rRes.json()).returns || []);
    if (iRes.ok) {
      const invs = ((await iRes.json()).invoices || []).filter((i: Invoice) => i.status !== "cancelled");
      setInvoices(invs);

    }
    if (pRes.ok) {
      const ps = (await pRes.json()).products || [];
      setProducts(ps);

    }
  }

  useEffect(() => {
    load();
  }, []);

  const remaining = new Map<string, number>();
  for (const item of invoices.find(i => i.id === invoiceId)?.items ?? []) {
    if (item.product_id) remaining.set(item.product_id, (remaining.get(item.product_id) ?? 0) + Number(item.quantity));
  }
  for (const entry of returns.filter(r => r.invoice_id === invoiceId && r.status === "accepted")) {
    for (const item of entry.items ?? []) {
      remaining.set(item.product_id, Number(((remaining.get(item.product_id) ?? 0) - Number(item.quantity)).toFixed(3)));
    }
  }
  async function handleReturn(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/returns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceId,
        items: [{ productId, quantity: Number(quantity) }],
        settlementType,
        restoreStock,
        reason,
        idempotencyKey: returnIdemKeyRef.current,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      returnIdemKeyRef.current = crypto.randomUUID();
      onNotify(`Return ${data.returnRecord.return_number} processed (₹${data.returnRecord.total_amount})`, "success");
      setReason("");
      setProductId(""); setInvoiceId(""); setQuantity("1");
      await load();
      onRefresh();
    } else {
      onNotify(data.error || "Return failed", "error");
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.returnsTitle}</h2>
        <p className="text-xs text-slate-500">
          Validated against original invoice quantities with conditional stock restoration and ledger credit.
        </p>
      </div>

      <form onSubmit={handleReturn} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <select required aria-label="Original invoice" value={invoiceId} onChange={(e) => {setInvoiceId(e.target.value); setProductId(""); setQuantity("1");}} className="rounded-lg border border-slate-200 px-3 py-1.5">
          <option value="">Choose original invoice</option>
          {invoices.filter(i => i.status !== "void" && i.status !== "draft").map((i) => (
            <option key={i.id} value={i.id}>{i.invoice_number} — {i.customer_name} ({fmtInr(i.total_amount)})</option>
          ))}
        </select>
        <select required aria-label="Returned product" value={productId} onChange={(e) => setProductId(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-1.5">
          <option value="">Choose purchased item</option>
          {products.filter(p => (remaining.get(p.id) ?? 0) > 0).map((p) => (
            <option key={p.id} value={p.id}>{p.name} · {remaining.get(p.id)} {p.unit} left</option>
          ))}
        </select>
        <input type="number" aria-label="Return quantity" required max={remaining.get(productId)} min="0.001" step="0.001" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="Return Qty" className="rounded-lg border border-slate-200 px-3 py-1.5" />
        <select aria-label="Refund method" value={settlementType} onChange={(e) => setSettlementType(e.target.value as typeof settlementType)} className="rounded-lg border border-slate-200 px-3 py-1.5">
          <option value="advance">Credit to Customer Advance</option>
          <option value="cash">Cash Refund</option>
          <option value="upi">UPI Refund</option>
        </select>
        <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Return reason" className="rounded-lg border border-slate-200 px-3 py-1.5" />
        <label className="flex items-center gap-2 text-slate-700">
          <input type="checkbox" checked={restoreStock} onChange={(e) => setRestoreStock(e.target.checked)} />
          Restore returned stock to inventory
        </label>
        <button type="submit" className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 py-2 font-medium text-white hover:bg-teal-800">
          <RotateCcw className="h-3.5 w-3.5" /> Record Validated Return
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5">Return #</th>
              <th className="px-4 py-2.5">Customer</th>
              <th className="px-4 py-2.5">Invoice</th>
              <th className="px-4 py-2.5">Settlement</th>
              <th className="px-4 py-2.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {returns.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2.5 font-mono text-[11px]">{r.return_number}</td>
                <td className="px-4 py-2.5 font-medium">{r.customer_name}</td>
                <td className="px-4 py-2.5">{r.invoice_number}</td>
                <td className="px-4 py-2.5 uppercase text-[10px]">{r.settlement_type}</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{fmtInr(r.total_amount)}</td>
              </tr>
            ))}
            {returns.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-400">{t.common.noData}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SuppliersPurchasesModule({
  onNotify,
  onRefresh,
}: {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefresh: () => void;
}) {
  const { t } = useLanguage();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [supName, setSupName] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("10");
  const [unitCost, setUnitCost] = useState("60");
  const [paidAmount, setPaidAmount] = useState("0");
  const purchaseIdemKeyRef = useRef<string>(crypto.randomUUID());

  async function load() {
    const [sRes, puRes, prRes] = await Promise.all([
      fetch("/api/suppliers"),
      fetch("/api/purchases"),
      fetch("/api/products"),
    ]);
    if (sRes.ok) {
      const sups = (await sRes.json()).suppliers || [];
      setSuppliers(sups);
      if (!supplierId && sups[0]?.id) setSupplierId(sups[0].id);
    }
    if (puRes.ok) setPurchases((await puRes.json()).purchases || []);
    if (prRes.ok) {
      const ps = (await prRes.json()).products || [];
      setProducts(ps);
      if (!productId && ps[0]?.id) setProductId(ps[0].id);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAddSupplier(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/suppliers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", name: supName, phone: supPhone || undefined }),
    });
    if (res.ok) {
      setSupName("");
      setSupPhone("");
      onNotify("Supplier added", "success");
      await load();
    }
  }

  async function handleCreatePurchase(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        supplierId,
        paidAmount: Number(paidAmount || 0),
        items: [{ productId, quantity: Number(qty), unitCost: Number(unitCost) }],
        idempotencyKey: purchaseIdemKeyRef.current,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      purchaseIdemKeyRef.current = crypto.randomUUID();
      onNotify(`Purchase ${data.purchase.purchase_number} received & stock updated`, "success");
      await load();
      onRefresh();
    } else {
      onNotify(data.error || "Purchase failed", "error");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.suppliersTitle}</h2>
        <p className="text-xs text-slate-500">
          Record wholesale stock purchases separately from operational expenses with automatic stock &amp; supplier ledger updates.
        </p>
      </div>

      <form onSubmit={handleAddSupplier} className="rounded-xl border border-slate-200 bg-white p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <input type="text" required value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Supplier name *" className="rounded-lg border border-slate-200 px-3 py-1.5" />
        <input type="text" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="Phone" className="rounded-lg border border-slate-200 px-3 py-1.5" />
        <button type="submit" className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800">
          + Add Supplier
        </button>
      </form>

      {suppliers.length > 0 && products.length > 0 && (
        <form onSubmit={handleCreatePurchase} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
          <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1.5">
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1.5">
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input type="number" min="0.01" step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qty" className="rounded-lg border border-slate-200 px-2 py-1.5" />
          <input type="number" min="0" step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} placeholder="Unit Cost ₹" className="rounded-lg border border-slate-200 px-2 py-1.5" />
          <input type="number" min="0" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} placeholder="Paid ₹" className="rounded-lg border border-slate-200 px-2 py-1.5" />
          <button type="submit" className="rounded-lg bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800">
            Receive Stock
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-slate-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-teal-700" /> Suppliers ({suppliers.length})
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr><th className="px-4 py-2">Name</th><th className="px-4 py-2 text-right">Purchased</th><th className="px-4 py-2 text-right">Due</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2 font-medium">{s.name}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmtInr(s.total_purchased ?? 0)}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-semibold text-amber-700">{fmtInr(s.outstanding_balance ?? 0)}</td>
                </tr>
              ))}
              {suppliers.length === 0 && <tr><td colSpan={3} className="px-4 py-6 text-center text-slate-400">{t.common.noData}</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-slate-200 text-xs font-semibold text-slate-800">
            Recent Purchases ({purchases.length})
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr><th className="px-4 py-2">Purchase #</th><th className="px-4 py-2">Supplier</th><th className="px-4 py-2 text-right">Total</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2 font-mono text-[11px]">{p.purchase_number}</td>
                  <td className="px-4 py-2">{p.supplier_name}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-semibold">{fmtInr(p.total_amount)}</td>
                </tr>
              ))}
              {purchases.length === 0 && <tr><td colSpan={3} className="px-4 py-6 text-center text-slate-400">{t.common.noData}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
