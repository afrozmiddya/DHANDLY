"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  CustomerWithBalance,
  Product,
  WhatsAppConnection,
  WhatsAppInboxMessage,
} from "@/lib/types";

type InboxFilter = "all" | "new" | "drafts" | "reviewed" | "needs_attention";

export function WhatsAppInboxModule({
  onNotify,
  onRefresh,
}: {
  onNotify: (msg: string, type?: "success" | "error") => void;
  onRefresh: () => void;
}) {
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [messages, setMessages] = useState<WhatsAppInboxMessage[]>([]);
  const [connections, setConnections] = useState<WhatsAppConnection[]>([]);
  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Connection form
  const [phoneNumberId, setPhoneNumberId] = useState("");
  const [displayPhone, setDisplayPhone] = useState("");
  const [connecting, setConnecting] = useState(false);

  // Draft review state
  const [draftCustomerId, setDraftCustomerId] = useState("");
  const [draftItems, setDraftItems] = useState<Array<{ productId: string; quantity: number }>>([]);
  const [confirming, setConfirming] = useState(false);

  async function load(activeFilter = filter) {
    const [inRes, cRes, pRes] = await Promise.all([
      fetch(`/api/whatsapp/inbox?filter=${activeFilter}`),
      fetch("/api/customers"),
      fetch("/api/products"),
    ]);
    if (inRes.ok) {
      const data = await inRes.json();
      setMessages(data.messages || []);
      setConnections(data.connections || []);
      if (!selectedId && data.messages?.[0]?.id) {
        setSelectedId(data.messages[0].id);
      }
    }
    if (cRes.ok) setCustomers((await cRes.json()).customers || []);
    if (pRes.ok) setProducts((await pRes.json()).products || []);
  }

  useEffect(() => {
    load(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const selected = messages.find((m) => m.id === selectedId) || messages[0] || null;

  useEffect(() => {
    if (!selected) return;
    setDraftCustomerId(selected.draft?.customer_id || selected.matched_customer_id || customers[0]?.id || "");
    const mapped =
      selected.draft?.items.map((it) => ({
        productId: it.matched_product_id || products[0]?.id || "",
        quantity: it.quantity ?? 1,
      })) || [];
    setDraftItems(mapped);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    if (!phoneNumberId.trim()) return;
    setConnecting(true);
    try {
      const res = await fetch("/api/whatsapp/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumberId: phoneNumberId.trim(),
          displayPhoneNumber: displayPhone.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to connect number");
      setPhoneNumberId("");
      setDisplayPhone("");
      onNotify(`Connected WhatsApp Phone ID ${data.connection.phone_number_id}`, "success");
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed", "error");
    } finally {
      setConnecting(false);
    }
  }

  async function handleConfirmOrder() {
    if (!selected || !draftCustomerId || draftItems.length === 0) {
      onNotify("Select a customer and at least one valid product.", "error");
      return;
    }
    setConfirming(true);
    try {
      const res = await fetch("/api/whatsapp/inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          messageId: selected.id,
          customerId: draftCustomerId,
          items: draftItems.filter((i) => i.productId && i.quantity > 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to confirm order");
      onNotify(
        `Order ${data.orderResult.orderNumber} created (₹${data.orderResult.totalAmount})`,
        "success"
      );
      await load();
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Confirmation failed", "error");
    } finally {
      setConfirming(false);
    }
  }

  async function handleDismiss() {
    if (!selected) return;
    const res = await fetch("/api/whatsapp/inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss", messageId: selected.id }),
    });
    if (res.ok) {
      onNotify("Draft dismissed", "success");
      await load();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-teal-700" />
            WhatsApp Inbound Order Inbox
          </h2>
          <p className="text-xs text-slate-500">
            Inbound-only Meta Cloud API capture. Orders are drafted safely and never created until you confirm.
          </p>
        </div>
        <button
          type="button"
          onClick={() => load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {/* Inbound-only badge + Connection bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-teal-800 font-medium">
            <ShieldCheck className="h-4 w-4 text-teal-700" />
            <span>Inbound-Only Mode Active (Zero outbound WhatsApp API calls)</span>
          </div>
          <div className="text-slate-500">
            Connected numbers:{" "}
            {connections.length > 0
              ? connections.map((c) => `${c.display_phone_number || c.phone_number_id}`).join(", ")
              : "None yet"}
          </div>
        </div>

        <form onSubmit={handleConnect} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            required
            value={phoneNumberId}
            onChange={(e) => setPhoneNumberId(e.target.value)}
            placeholder="Meta phone_number_id *"
            className="rounded-lg border border-slate-200 px-3 py-1.5"
          />
          <input
            type="text"
            value={displayPhone}
            onChange={(e) => setDisplayPhone(e.target.value)}
            placeholder="Display phone (e.g. +1 555 000 0000)"
            className="rounded-lg border border-slate-200 px-3 py-1.5"
          />
          <button
            type="submit"
            disabled={connecting}
            className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {connecting ? "Connecting..." : "Connect WhatsApp Number"}
          </button>
        </form>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { key: "all", label: "All Messages" },
            { key: "new", label: "New" },
            { key: "drafts", label: "Order Drafts" },
            { key: "needs_attention", label: "Needs Attention" },
            { key: "reviewed", label: "Reviewed" },
          ] as const
        ).map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              filter === f.key
                ? "bg-teal-700 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Inbox Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Message List */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
          {messages.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No incoming WhatsApp messages yet for this filter.
            </div>
          ) : (
            messages.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={`w-full text-left p-3.5 space-y-1 hover:bg-slate-50 transition-colors ${
                  selected?.id === m.id ? "bg-teal-50/50 border-l-2 border-teal-700" : ""
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-900">
                    {m.matched_customer_name || m.sender_name || m.sender_phone}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {new Date(m.message_timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                <p className="text-xs text-slate-600 line-clamp-2">{m.text_body || `[${m.message_type}]`}</p>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                    {m.processing_status}
                  </span>
                  {m.draft?.status === "pending" && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                      Pending Draft
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Right: Detail & Draft Review */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          {!selected ? (
            <div className="text-xs text-slate-400 py-10 text-center">
              Select a WhatsApp message to review extracted order details.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {selected.sender_name || "Unknown Sender"}
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Phone className="h-3 w-3" /> {selected.sender_phone} •{" "}
                    {new Date(selected.message_timestamp).toLocaleString()}
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                  {selected.message_type} • {selected.processing_status}
                </span>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-800 whitespace-pre-wrap">
                {selected.text_body || `(${selected.message_type} message — manual review required)`}
              </div>

              {selected.draft && selected.draft.uncertain_fields.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                  <div>
                    <strong>Uncertain fields:</strong> {selected.draft.uncertain_fields.join(", ")}. Please
                    verify before confirming.
                  </div>
                </div>
              )}

              {selected.draft?.status === "confirmed" ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  <span>This draft has been confirmed and converted to an order.</span>
                </div>
              ) : selected.draft?.status === "dismissed" ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  This draft was dismissed.
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Matched / Selected Customer</span>
                    <select
                      value={draftCustomerId}
                      onChange={(e) => setDraftCustomerId(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-1.5"
                    >
                      <option value="">-- Select Customer --</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.phone || "No phone"})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-700">Draft Order Items</span>
                      <button
                        type="button"
                        onClick={() =>
                          products[0] &&
                          setDraftItems([...draftItems, { productId: products[0].id, quantity: 1 }])
                        }
                        className="rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50"
                      >
                        + Add Item
                      </button>
                    </div>
                    {draftItems.map((it, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <select
                          value={it.productId}
                          onChange={(e) => {
                            const next = [...draftItems];
                            next[idx].productId = e.target.value;
                            setDraftItems(next);
                          }}
                          className="col-span-7 rounded-lg border border-slate-200 px-2 py-1.5"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (₹{p.price}/{p.unit}, stock: {p.stock_qty})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={it.quantity}
                          onChange={(e) => {
                            const next = [...draftItems];
                            next[idx].quantity = Number(e.target.value);
                            setDraftItems(next);
                          }}
                          className="col-span-3 rounded-lg border border-slate-200 px-2 py-1.5"
                        />
                        <button
                          type="button"
                          onClick={() => setDraftItems(draftItems.filter((_, i) => i !== idx))}
                          className="col-span-2 text-red-600 hover:underline text-[11px]"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      disabled={confirming || draftItems.length === 0 || !draftCustomerId}
                      onClick={handleConfirmOrder}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {confirming ? "Confirming..." : "Confirm & Create Order"}
                    </button>
                    {selected.draft && (
                      <button
                        type="button"
                        onClick={handleDismiss}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
