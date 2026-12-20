"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  Plus,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";
import { CustomerProfileView } from "@/components/ErpModules";
import { useLanguage } from "@/lib/i18n/context";
import type {
  BusinessSettings,
  CustomerWithBalance,
  Expense,
  Invoice,
  Order,
  Payment,
  Product,
  Reminder,
  Shop,
  StockMovement,
} from "@/lib/types";
import type { IntegrationStatus } from "@/lib/env";

export type SectionKey =
  | "overview"
  | "assistant"
  | "customers"
  | "products"
  | "orders"
  | "invoices"
  | "payments"
  | "returns"
  | "inventory"
  | "suppliers"
  | "expenses"
  | "reports"
  | "daily"
  | "settings";

function formatInr(val: number) {
  return `₹${val.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function useModuleList<T>(resource: "customers" | "products" | "orders") {
  const [rows, setRows] = useState<T[]>([]);
  const [listState, setListState] = useState<"loading" | "ready" | "error">("loading");
  const latest = useRef(0);
  const load = useCallback(async (query = "") => {
    const version = ++latest.current;
    setListState("loading");
    try {
      const url = `/api/${resource}${query ? `?q=${encodeURIComponent(query)}` : ""}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to load " + resource);
      const data = await res.json();
      if (version !== latest.current) return;
      setRows(data[resource] || []);
      setListState("ready");
    } catch {
      if (version === latest.current) setListState("error");
    }
  }, [resource]);
  useEffect(() => {
    void load();
  }, [load]);
  return { rows, listState, load };
}

export function CustomersModule({
  onNotify,
  onRefresh,
}: {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefresh: () => void;
}) {
  const { t } = useLanguage();
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);

  const { rows: customers, listState, load } = useModuleList<CustomerWithBalance>("customers");

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone: phone || undefined, address: address || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add customer");
      setName("");
      setPhone("");
      setAddress("");
      onNotify(`Customer "${data.customer.name}" saved.`, "success");
      await load(query);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "error");
    } finally {
      setSaving(false);
    }
  }

  async function draftReminder(customerId: string) {
    const res = await fetch("/api/reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId }),
    });
    const data = await res.json();
    if (res.ok) {
      onNotify(`Reminder drafted: "${data.reminder.draft_message}"`, "success");
    } else {
      onNotify(data.error || "Failed to draft reminder", "error");
    }
  }

  if (selectedCustomerId) {
    return (
      <CustomerProfileView
        customerId={selectedCustomerId}
        onBack={() => setSelectedCustomerId(null)}
        onNotify={onNotify}
        onRefresh={() => {
          load(query);
          onRefresh();
        }}
      />
    );
  }

  function exportCustomersCsv() {
    const rows = [
      ["Name", "Phone", "Total Billed", "Total Paid", "Outstanding Due", "Advance Balance"],
      ...customers.map((c) => [
        c.name,
        c.phone || "",
        String(c.total_billed),
        String(c.total_paid),
        String(c.outstanding_balance),
        String(c.advance_balance ?? 0),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "dhandly-customers.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{t.modules.customersTitle}</h2>
          <p className="text-xs text-slate-500">
            {t.modules.customersDescription}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCustomersCsv}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                load(e.target.value);
              }}
              placeholder={t.modules.searchCustomers}
              className="rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 sm:grid-cols-4 gap-2 rounded-xl border border-slate-200 bg-white p-3"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={`${t.modules.customerName} *`}
          required
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
        />
        <input
          type="text"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder={t.modules.phone}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
        />
        <input
          type="text"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder={t.modules.address}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          {t.modules.addCustomer}
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t.modules.customer}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.phone}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.billed}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.paid}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.outstanding}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.advance}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.action}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {listState !== "ready" && (
              <tr><td colSpan={7} role="status" className="p-4 text-center">
                {listState === "loading" ? t.common.loading : t.common.errorGeneric}
              </td></tr>
            )}
            {listState === "ready" && customers.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-2.5 font-medium text-slate-900">
                  <div>{c.name}</div>
                  {c.address && <div className="text-[11px] text-slate-400">{c.address}</div>}
                </td>
                <td className="px-4 py-2.5 text-slate-600">{c.phone || "—"}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{formatInr(c.total_billed)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">
                  {formatInr(c.total_paid)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                  <span className={c.outstanding_balance > 0 ? "text-amber-700" : "text-slate-500"}>
                    {formatInr(c.outstanding_balance)}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-teal-700">
                  {formatInr(c.advance_balance ?? 0)}
                </td>
                <td className="px-4 py-2.5 text-right space-x-1 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerId(c.id)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                  >
                    <Eye className="h-3 w-3" />
                    {t.modules.profile}
                  </button>
                  {c.outstanding_balance > 0 && (
                    <button
                      type="button"
                      onClick={() => draftReminder(c.id)}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                    >
                      <Send className="h-3 w-3" />
                      {t.modules.remind}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {listState === "ready" && customers.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  {t.common.noData}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ProductsModule({
  onNotify,
  onRefresh,
}: {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefresh: () => void;
}) {
  const { t } = useLanguage();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("kg");
  const [price, setPrice] = useState("");
  const [stockQty, setStockQty] = useState("");

  const { rows: products, listState, load } = useModuleList<Product>("products");

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        unit,
        price: Number(price),
        stockQty: Number(stockQty || 0),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setName("");
      setPrice("");
      setStockQty("");
      onNotify(`Added "${data.product.name}"`, "success");
      await load();
      onRefresh();
    } else {
      onNotify(data.error || "Failed to add product", "error");
    }
  }

  async function addStock(productId: string, delta: number) {
    const res = await fetch("/api/products", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, addStock: delta, notes: "Quick stock restock" }),
    });
    if (res.ok) {
      onNotify(`Added +${delta} stock`, "success");
      await load();
      onRefresh();
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.productsTitle}</h2>
        <p className="text-xs text-slate-500">{t.modules.productsDescription}</p>
      </div>

      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 sm:grid-cols-5 gap-2 rounded-xl border border-slate-200 bg-white p-3"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={`${t.modules.productName} *`}
          required
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        />
        <input
          type="text"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          placeholder={t.modules.unit}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        />
        <input
          type="number"
          step="0.01"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder={`${t.modules.price} ₹ *`}
          required
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        />
        <input
          type="number"
          step="0.01"
          value={stockQty}
          onChange={(e) => setStockQty(e.target.value)}
          placeholder={t.modules.openingStock}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
        >
          <Plus className="h-3.5 w-3.5" />
          {t.modules.addProduct}
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t.modules.product}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.unit}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.price}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.stock}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.status}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.restock}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {listState !== "ready" && (
              <tr><td colSpan={6} role="status" className="p-4 text-center">
                {listState === "loading" ? t.common.loading : t.common.errorGeneric}
              </td></tr>
            )}
            {listState === "ready" && products.map((p) => {
              const isLow = p.stock_qty <= p.low_stock_threshold;
              return (
                <tr key={p.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2.5 font-medium text-slate-900">{p.name}</td>
                  <td className="px-4 py-2.5 text-slate-500">{p.unit}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{formatInr(p.price)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-medium">
                    {p.stock_qty} {p.unit}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        isLow ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {isLow ? t.modules.lowStock : t.modules.inStock}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => addStock(p.id, 10)}
                      className="rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100"
                    >
                      +10 {p.unit}
                    </button>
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

export function OrdersModule() {
  const { t } = useLanguage();
  const { rows: orders, listState } = useModuleList<Order>("orders");

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.ordersTitle}</h2>
        <p className="text-xs text-slate-500">{t.modules.ordersDescription}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t.modules.order}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.customer}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.items}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.source}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.delivery}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.total}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {listState !== "ready" && (
              <tr><td colSpan={6} role="status" className="p-4 text-center">
                {listState === "loading" ? t.common.loading : t.common.errorGeneric}
              </td></tr>
            )}
            {listState === "ready" && orders.map((o) => (
              <tr key={o.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-2.5 font-mono text-[11px] text-slate-700">{o.order_number}</td>
                <td className="px-4 py-2.5 font-medium text-slate-900">{o.customer_name || t.modules.customer}</td>
                <td className="px-4 py-2.5 text-slate-600">
                  {o.items?.map((i) => `${i.quantity} ${i.unit} ${i.product_name}`).join(", ") || "—"}
                </td>
                <td className="px-4 py-2.5 uppercase text-[10px] text-slate-500">{t.modules[o.source] || o.source}</td>
                <td className="px-4 py-2.5">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                    {o.status === "cancelled" ? t.modules.cancelled : t.modules[o.delivery_status]}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                  <span className={o.status === "cancelled" ? "text-slate-400 line-through" : undefined}>{formatInr(o.total_amount)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InvoicesModule() {
  const { t } = useLanguage();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  useEffect(() => {
    fetch("/api/invoices")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setInvoices(d.invoices || []));
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.invoicesTitle}</h2>
        <p className="text-xs text-slate-500">Auto-generated invoices with live paid/unpaid reconciliation.</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t.modules.invoice}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.customer}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.status}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.total}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.paid}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.balance}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {invoices.map((inv) => (
              <tr key={inv.id}>
                <td className="px-4 py-2.5 font-mono text-[11px]">{inv.invoice_number}</td>
                <td className="px-4 py-2.5 font-medium text-slate-900">{inv.customer_name || "Customer"}</td>
                <td className="px-4 py-2.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      inv.status === "paid"
                        ? "bg-emerald-100 text-emerald-800"
                        : inv.status === "partial"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    {inv.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{formatInr(inv.total_amount)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">
                  {formatInr(inv.paid_amount)}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-amber-700">
                  {formatInr(Math.max(inv.total_amount - inv.paid_amount, 0))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PaymentsModule({
  onNotify,
  onRefresh,
}: {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefresh: () => void;
}) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const { t } = useLanguage();
  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "upi" | "bank_transfer" | "card" | "other">("cash");
  const [submitting, setSubmitting] = useState(false);
  const paymentIdemKeyRef = useRef<string>(crypto.randomUUID());

  async function load() {
    const [pRes, cRes] = await Promise.all([fetch("/api/payments"), fetch("/api/customers")]);
    if (pRes.ok) setPayments((await pRes.json()).payments || []);
    if (cRes.ok) {
      const custs = (await cRes.json()).customers || [];
      setCustomers(custs);

    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleRecord(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId,
          amount: Number(amount),
          method,
          idempotencyKey: paymentIdemKeyRef.current,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        paymentIdemKeyRef.current = crypto.randomUUID();
        setAmount("");
        setCustomerId("");
        onNotify(
          `Recorded ₹${data.result.payment.amount}. Remaining due: ₹${data.result.customerOutstanding}`,
          "success"
        );
        await load();
        onRefresh();
      } else {
        onNotify(data.error || "Failed to record payment", "error");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.paymentsTitle}</h2>
        <p className="text-xs text-slate-500">
          Record cash/UPI payments, settle open invoices FIFO, and update Geniffy memory.
        </p>
      </div>

      <form
        onSubmit={handleRecord}
        className="grid grid-cols-1 sm:grid-cols-4 gap-2 rounded-xl border border-slate-200 bg-white p-3"
      >
        <select
          required aria-label="Paying customer" value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        >
          <option value="">Select customer</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} {c.phone} (Due: {formatInr(c.outstanding_balance)})
            </option>
          ))}
        </select>
        <input
          type="number"
          step="0.01"
          aria-label="Payment amount" min="0.01" value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount ₹ *"
          required
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        />
        <select
          aria-label="Payment method" value={method}
          onChange={(e) => setMethod(e.target.value as typeof method)}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        >
          <option value="cash">{t.modules.cash}</option>
          <option value="upi">UPI</option>
          <option value="bank_transfer">{t.modules.bankTransfer}</option>
          <option value="card">{t.modules.card}</option>
        </select>
        <button
          type="submit"
          disabled={submitting || !customerId}
          className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {submitting ? t.common.loading : t.modules.recordPayment}
        </button>
        {customerId && customers.filter(c => c.id === customerId).map(c => (
          <p className="sm:col-span-4 text-sm" key={c.id}>
            {c.name} · Due {formatInr(c.outstanding_balance)} → {formatInr(Math.max(0,c.outstanding_balance - Number(amount)))}
          </p>
        ))}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t.modules.customer}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.method}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.notes}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.amount}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5 font-medium text-slate-900">{p.customer_name || "Customer"}</td>
                <td className="px-4 py-2.5 uppercase text-[10px] text-slate-500">{p.method}</td>
                <td className="px-4 py-2.5 text-slate-600">{p.notes || "—"}</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-emerald-700">
                  {formatInr(p.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function InventoryModule() {
  const { t } = useLanguage();
  const [movements, setMovements] = useState<StockMovement[]>([]);
  useEffect(() => {
    fetch("/api/inventory")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setMovements(d.movements || []));
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.inventoryTitle}</h2>
        <p className="text-xs text-slate-500">Immutable ledger of all stock purchases, sales, and adjustments.</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t.modules.product}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.type}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.delta}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.balanceAfter}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.notes}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {movements.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-2.5 font-medium text-slate-900">{m.product_name || m.product_id}</td>
                <td className="px-4 py-2.5 uppercase text-[10px] text-slate-500">{m.movement_type}</td>
                <td
                  className={`px-4 py-2.5 text-right tabular-nums font-medium ${
                    m.quantity_delta >= 0 ? "text-emerald-700" : "text-red-700"
                  }`}
                >
                  {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{m.balance_after}</td>
                <td className="px-4 py-2.5 text-slate-500">{m.notes || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ExpensesModule({
  onNotify,
  onRefresh,
}: {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefresh: () => void;
}) {
  const { t } = useLanguage();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [category, setCategory] = useState("transport");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");

  async function load() {
    const res = await fetch("/api/expenses");
    if (res.ok) setExpenses((await res.json()).expenses || []);
  }
  useEffect(() => {
    load();
  }, []);

  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef<{body: string; key: string} | null>(null);
  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    const payload = { category, description, amount: Number(amount) };
    const body = JSON.stringify(payload);
    if (pending.current?.body !== body) pending.current = {body, key: crypto.randomUUID()};
    inFlight.current = true;
    setSaving(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({...payload, idempotencyKey: pending.current.key}),
      });
      if (!res.ok) {
        onNotify((await res.json()).error || "Expense not saved", "error");
        return;
      }
      pending.current = null;
      setDescription("");
      setAmount("");
      onNotify("Expense recorded", "success");
      onRefresh();
      await load().catch(() => onNotify("Expense saved. Refresh to see it.", "error"));
    } catch {
      onNotify("Could not verify saving. Retry without changing the details.", "error");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.expensesTitle}</h2>
        <p className="text-xs text-slate-500">Track shop operating costs alongside daily sales.</p>
      </div>
      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 sm:grid-cols-4 gap-2 rounded-xl border border-slate-200 bg-white p-3"
      >
        <input disabled={saving}
          type="text"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder={t.modules.category}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        />
        <input disabled={saving}
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description *"
          required
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        />
        <input disabled={saving}
          type="number" min="0.01"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount ₹ *"
          required
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
        />
        <button
          type="submit" disabled={saving}
          className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
        >
          {saving ? t.common.loading : t.modules.recordExpense}
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-2.5 font-medium">{t.modules.date}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.category}</th>
              <th className="px-4 py-2.5 font-medium">{t.modules.description}</th>
              <th className="px-4 py-2.5 font-medium text-right">{t.modules.amount}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {expenses.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-2.5 text-slate-500">{e.expense_date}</td>
                <td className="px-4 py-2.5 uppercase text-[10px] text-slate-500">{e.category}</td>
                <td className="px-4 py-2.5 font-medium text-slate-900">{e.description}</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                  {formatInr(e.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DailyOpsModule({
  overdue = [],
  deliveries,
  collections,
  onNotify,
}: {
  overdue?: Order[];
  deliveries: Order[];
  collections: Array<{
    customerId: string;
    customerName: string;
    phone: string | null;
    outstandingBalance: number;
  }>;
  onNotify: (msg: string, type?: "success" | "error") => void;
}) {
  const { t } = useLanguage();
  const [reminders, setReminders] = useState<Reminder[]>([]);

  useEffect(() => {
    fetch("/api/reminders")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setReminders(d.reminders || []));
  }, []);

  async function draftReminder(customerId: string) {
    const res = await fetch("/api/reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customerId }),
    });
    const data = await res.json();
    if (res.ok) {
      setReminders((prev) => [data.reminder, ...prev]);
      onNotify("Payment reminder drafted", "success");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.dailyOpsTitle}</h2>
        <p className="text-xs text-slate-500">
          {t.modules.dailyDescription}
        </p>
        {overdue.length > 0 && <section className="mt-3 rounded-lg bg-amber-50 p-3 text-sm">
          <h3 className="font-semibold">Overdue deliveries ({overdue.length})</h3>
          {overdue.map(o => <p key={o.id}>{o.delivery_date} · {o.customer_name} · {o.order_number} · {formatInr(o.total_amount)}</p>)}
        </section>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t.modules.dailyDeliveries} ({deliveries.length})
          </h3>
          {deliveries.length === 0 ? (
            <p className="text-xs text-slate-400">{t.modules.noDeliveries}</p>
          ) : (
            <div className="space-y-2">
              {deliveries.map((d) => (
                <div key={d.id} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 text-xs">
                  <div className="flex items-center justify-between font-medium text-slate-900">
                    <span>{d.customer_name}</span>
                    <span className="tabular-nums">{formatInr(d.total_amount)}</span>
                  </div>
                  <div className="text-slate-500 mt-1">
                    {d.items?.map((i) => `${i.quantity} ${i.unit} ${i.product_name}`).join(", ")}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            {t.modules.dailyCollections} ({collections.length})
          </h3>
          {collections.length === 0 ? (
            <p className="text-xs text-slate-400">{t.modules.accountsSettled}</p>
          ) : (
            <div className="space-y-2">
              {collections.map((c) => (
                <div
                  key={c.customerId}
                  className="flex items-center justify-between rounded-lg border border-amber-200/70 bg-amber-50/40 p-3 text-xs"
                >
                  <div>
                    <div className="font-medium text-slate-900">{c.customerName}</div>
                    <div className="text-slate-500">{c.phone || t.modules.noPhoneOnFile}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums font-semibold text-amber-800">
                      {formatInr(c.outstandingBalance)}
                    </span>
                    <button
                      type="button"
                      onClick={() => draftReminder(c.customerId)}
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] hover:bg-slate-50"
                    >
                      {t.modules.remind}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {reminders.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">{t.modules.draftedPaymentReminders}</h3>
          {reminders.map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs">
              <div className="font-medium text-slate-900">
                {r.customer_name || "Customer"} — Due {formatInr(r.amount_due)}
              </div>
              <p className="text-slate-600 mt-1">{r.draft_message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReportsModule({
  kpis,
}: {
  kpis: {
    todaysSales: number;
    todaysOrderCount: number;
    todaysPaymentsReceived: number;
    totalOutstanding: number;
    customersWithDuesCount: number;
    lowStockCount: number;
    totalExpenses: number;
    totalInvoices: number;
  };
}) {
  const { t } = useLanguage();
  const [from,setFrom] = useState("");
  const [to,setTo] = useState("");
  const cards = [
    { label: t.dashboard.todaysSales, value: formatInr(kpis.todaysSales), sub: `Orders: ${kpis.todaysOrderCount}` },
    { label: t.dashboard.todaysCollections, value: formatInr(kpis.todaysPaymentsReceived), sub: "Cash & UPI" },
    { label: t.dashboard.totalOutstanding, value: formatInr(kpis.totalOutstanding), sub: `Customers: ${kpis.customersWithDuesCount}` },
    { label: t.modules.expensesTitle, value: formatInr(kpis.totalExpenses), sub: "" },
    { label: t.modules.invoicesTitle, value: String(kpis.totalInvoices), sub: "" },
    { label: t.dashboard.lowStock, value: String(kpis.lowStockCount), sub: "" },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t.modules.reportsTitle}</h2>
        <p className="text-xs text-slate-500">Dashboard totals · Select dates below for the sales PDF.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <form action="/api/reports/pdf" className="col-span-full flex flex-wrap gap-3 items-end text-sm">
          <input type="hidden" name="type" value="sales" />
          <label>From <input type="date" name="from" value={from} max={to} onChange={e=>setFrom(e.target.value)} /></label>
          <label>To <input type="date" name="to" value={to} min={from} onChange={e=>setTo(e.target.value)} /></label>
          <button className="rounded bg-teal-700 px-3 py-2 text-white">Sales PDF</button>
          <a href="/api/reports/pdf?type=dues" className="rounded border px-3 py-2">Current dues PDF</a>
        </form>
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">{c.label}</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{c.value}</div>
            <div className="mt-1 text-[11px] text-slate-400">{c.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsModule({
  shop,
  integrations,
  onNotify,
}: {
  shop: Shop;
  integrations: IntegrationStatus;
  onNotify: (msg: string, type?: "success" | "error") => void;
}) {
  const [settings, setSettings] = useState<BusinessSettings | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setSettings(d.settings));
  }, []);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoice_prefix: settings.invoice_prefix,
        default_tax_rate: settings.default_tax_rate,
        reminder_tone: settings.reminder_tone,
      }),
    });
    if (res.ok) onNotify("Business settings updated", "success");
    else onNotify("Failed to update settings", "error");
  }

  const statusRows = [
    { label: "Supabase PostgreSQL & Auth", ok: integrations.supabaseConfigured },
    { label: "Geniffy Persistent Memory SDK", ok: integrations.geniffyConfigured },
    { label: `AI Model Provider (${integrations.aiProvider})`, ok: integrations.aiConfigured },
  ];

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Shop &amp; Integration Settings</h2>
        <p className="text-xs text-slate-500">
          Shop: <span className="font-medium text-slate-800">{shop.name}</span> | Geniffy Space:{" "}
          <span className="font-mono text-slate-700">{shop.geniffy_space_id}</span>
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
        <h3 className="text-sm font-semibold text-slate-900">Integration configuration</h3>
        {statusRows.map((row) => (
          <div key={row.label} className="flex items-center justify-between text-xs py-1">
            <span className="text-slate-700">{row.label}</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                row.ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
              }`}
            >
              {row.ok ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
              {row.ok ? "Configured" : "Not configured"}
            </span>
          </div>
        ))}
      </div>

      {settings && (
        <form onSubmit={saveSettings} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Invoice &amp; Reminder Preferences</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-600">Invoice Prefix</span>
              <input
                type="text"
                value={settings.invoice_prefix}
                onChange={(e) => setSettings({ ...settings, invoice_prefix: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-600">Reminder Tone</span>
              <select
                value={settings.reminder_tone}
                onChange={(e) => setSettings({ ...settings, reminder_tone: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
              >
                <option value="polite">Polite</option>
                <option value="friendly">Friendly</option>
                <option value="firm">Firm</option>
              </select>
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Save Settings
          </button>
        </form>
      )}
    </div>
  );
}
