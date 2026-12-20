"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  Brain,
  CheckCircle2,
  AlertTriangle,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageCircle,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import type { ChatTurnResponse, ExecutedAction } from "@/lib/types";
import { rejectsDraft } from "@/lib/ai/repeat-intent";
import { useLanguage } from "@/lib/i18n/context";

interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: ExecutedAction[];
  memoryContext?: ChatTurnResponse["memoryContext"];
  pendingConfirmation?: ChatTurnResponse["pendingConfirmation"];
  retrySubmission?: { message: string; messageId: string };
}

const QUICK_PROMPTS = { en: [
  "Rahul ordered 5 kg rice and 2 kg sugar. He paid ₹500.",
  "Rahul wants the same order as last time, plus 2 kg atta.",
  "Show all customers with pending payments.",
  "Show today's deliveries and collections.",
],
  bn: [
    "রাহুল ৫ কেজি চাল আর ২ কেজি চিনি নিয়েছে। ₹৫০০ দিয়েছে।",
    "রাহুলের আগের অর্ডারের সঙ্গে ২ কেজি আটা যোগ করো।",
    "কাদের টাকা বাকি আছে দেখাও।",
    "আজকের ডেলিভারি আর আদায় দেখাও।",
  ],
  hi: [
    "राहुल ने 5 किलो चावल और 2 किलो चीनी ली। उसने ₹500 दिए।",
    "राहुल का पिछला ऑर्डर दोहराओ और 2 किलो आटा जोड़ो।",
    "किन ग्राहकों का भुगतान बाकी है?",
    "आज की डिलीवरी और वसूली दिखाओ।",
  ],
};

interface ConversationSummary {
  id: string;
  title: string;
  updated_at?: string;
}

export function ChatAssistant({
  onDataChanged,
  onNotify,
}: {
  onDataChanged: () => void;
  onNotify: (msg: string, type?: "success" | "error") => void;
}) {
  const { t, language } = useLanguage();
  const historyVersion = useRef(0);
  const [historyState, setHistoryState] = useState<"loading" | "ready" | "error">("loading");
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmingToken, setConfirmingToken] = useState<string | null>(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewBlobUrls, setPreviewBlobUrls] = useState<Record<string, string>>({});
  const [previewLoadingUrl, setPreviewLoadingUrl] = useState<string | null>(null);
  const [previewErrorUrl, setPreviewErrorUrl] = useState<string | null>(null);
  const [whatsappPhones, setWhatsappPhones] = useState<Record<string, string>>({});
  const [whatsappInputOpen, setWhatsappInputOpen] = useState<Record<string, boolean>>({});
  const [whatsappDrafts, setWhatsappDrafts] = useState<Record<string, string>>({});
  const [whatsappSavingKey, setWhatsappSavingKey] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  function hydrateMessages(
    raw: Array<{ id: string; role: string; content: string; action_results?: ExecutedAction[] }>, activeToken: string | null
  ) {
    const rawMsgs = raw.filter(
      (m) => m.role === "user" || m.role === "assistant"
    ) as Array<{ id: string; role: "user" | "assistant"; content: string; action_results?: ExecutedAction[] }>;
    setMessages(
      rawMsgs.map((m) => {
        const actions = Array.isArray(m.action_results) ? m.action_results : undefined;
        const pendingAct = actions?.find((a) => a.status === "needs_confirmation");
        const pendingToken = (pendingAct?.data as { confirmationToken?: string } | undefined)
          ?.confirmationToken;
        return {
          id: m.id,
          role: m.role,
          content: m.content,
          actions,
          pendingConfirmation:
            pendingAct && pendingToken && pendingToken === activeToken
              ? {
                  token: pendingToken,
                  actionName: pendingAct.tool,
                  description: pendingAct.summary,
                  payload: pendingAct.data || {},
                }
              : undefined,
        };
      })
    );
  }

  function loadConversation(targetConversationId?: string) {
    const version = ++historyVersion.current;
    setHistoryState("loading");
    const url = targetConversationId
      ? `/api/chat?conversationId=${encodeURIComponent(targetConversationId)}`
      : "/api/chat";
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (version !== historyVersion.current) return;
        if (!data) return setHistoryState("error");
        setHistoryState("ready");
        if (Array.isArray(data?.conversations)) {
          setConversations(data.conversations);
        }
        const activeId = targetConversationId || data?.conversations?.[0]?.id;
        if (activeId) {
          setConversationId(activeId);
        }
        if (Array.isArray(data?.messages)) {
          hydrateMessages(data.messages, data.activeToken);
        }
      })
      .catch(() => { if (version === historyVersion.current) setHistoryState("error"); });
  }

  useEffect(() => {
    loadConversation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function sendMessage(text: string, existingMessageId?: string) {
    const trimmed = text.trim();
    if (!trimmed || loading || confirmingToken || historyState !== "ready") return;

    const messageId = existingMessageId || crypto.randomUUID();
    if (!existingMessageId) {
      const userMsg: UiMessage = {
        id: messageId,
        role: "user",
        content: trimmed,
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
    }
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, conversationId, messageId, language }),
      });
      const data = (await res.json()) as ChatTurnResponse & { error?: string; code?: string };

      if (!res.ok) {
        const isConflictOrAlreadyMutated =
          res.status === 409 ||
          data.code === "CONFLICT" ||
          Boolean(data.error?.includes("already recorded a financial mutation"));
        if (isConflictOrAlreadyMutated) {
          setMessages((prev) => [
            ...prev.filter((m) => m.retrySubmission?.messageId !== messageId)
          .map(m => data.pendingConfirmation || rejectsDraft(trimmed) ? { ...m, pendingConfirmation: undefined } : m),
            {
              id: `err-${messageId}`,
              role: "assistant",
              content:
                data.error ||
                "A financial mutation was already recorded for this message. Refreshing your ledger and chat history.",
            },
          ]);
          onDataChanged();
          if (conversationId) loadConversation(conversationId);
          onNotify(data.error || "Refreshing ledger state", "error");
          return;
        }
        throw new Error(data.error || "Failed to process request");
      }

      if (data.conversationId) {
        setConversationId(data.conversationId);
        setConversations((prev) =>
          prev.some((c) => c.id === data.conversationId)
            ? prev
            : [{ id: data.conversationId, title: "Business Assistant" }, ...prev]
        );
      }

      const assistantMsg: UiMessage = {
        id: `asst-${messageId}`,
        role: "assistant",
        content: data.reply,
        actions: data.actions,
        memoryContext: data.memoryContext,
        pendingConfirmation: data.pendingConfirmation,
      };
      setMessages((prev) => [
        ...prev.filter((m) => m.retrySubmission?.messageId !== messageId),
        assistantMsg,
      ]);

      if (data.actions?.some((a) => a.status === "success")) {
        onDataChanged();
        const firstSuccess = data.actions.find((a) => a.status === "success");
        if (firstSuccess) onNotify(firstSuccess.summary, "success");
      }
    } catch (err) {
      const errText = err instanceof Error ? err.message : "Request failed";
      setMessages((prev) => [
        ...prev.filter((m) => m.retrySubmission?.messageId !== messageId),
        {
          id: `err-${messageId}`,
          role: "assistant",
          content: errText,
          retrySubmission: { message: trimmed, messageId },
        },
      ]);
      onNotify(errText, "error");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmDecision(
    pending: NonNullable<ChatTurnResponse["pendingConfirmation"]>,
    decision: "confirm" | "cancel"
  ) {
    setConfirmingToken(pending.token);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: decision === "confirm" ? `Confirm ${pending.actionName}` : `Cancel ${pending.actionName}`,
          conversationId,
          language,
          confirmAction: {
            confirmationToken: pending.token,
            decision,
          },
        }),
      });
      const data = (await res.json()) as ChatTurnResponse & { error?: string; cancelled?: boolean };
      if (!res.ok) throw new Error(data.error || `Failed to ${decision} action`);

      setMessages((prev) => [
        ...prev.map((m) =>
          m.pendingConfirmation?.token === pending.token
            ? { ...m, pendingConfirmation: undefined }
            : m
        ),
        {
          id: `${decision}-${Date.now()}`,
          role: "assistant",
          content: data.reply,
          actions: data.actions,
        },
      ]);
      if (decision === "confirm" && data.actions?.some((a) => a.status === "success")) {
        onDataChanged();
        onNotify(data.reply, "success");
      } else if (decision === "cancel" || data.cancelled) {
        onNotify(data.reply, "success");
      } else if (data.actions?.some((a) => a.status === "error")) {
        onNotify(data.reply, "error");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Confirmation failed";
      if (msg.toLowerCase().includes("expired") || msg.toLowerCase().includes("already")) {
        setMessages((prev) =>
          prev.map((m) =>
            m.pendingConfirmation?.token === pending.token
              ? { ...m, pendingConfirmation: undefined }
              : m
          )
        );
      }
      onNotify(msg, "error");
    } finally {
      setConfirmingToken(null);
    }
  }

  async function togglePdfPreview(pdfUrl: string) {
    if (previewPdfUrl === pdfUrl) {
      setPreviewPdfUrl(null);
      return;
    }
    setPreviewPdfUrl(pdfUrl);
    if (previewBlobUrls[pdfUrl]) return;

    setPreviewLoadingUrl(pdfUrl);
    setPreviewErrorUrl(null);
    try {
      const res = await fetch(`${pdfUrl}?inline=1`, { cache: "no-store" });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || `Failed to load PDF (${res.status})`);
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      setPreviewBlobUrls((prev) => ({ ...prev, [pdfUrl]: blobUrl }));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load PDF preview";
      setPreviewErrorUrl(pdfUrl);
      onNotify(message, "error");
    } finally {
      setPreviewLoadingUrl(null);
    }
  }

  function normalizeWhatsAppPhone(raw: string): string | null {
    const digits = raw.replace(/\D/g, "");
    if (digits.length < 10) return null;
    if (digits.length === 10) return `91${digits}`;
    return digits;
  }

  function openWhatsAppInvoice(params: {
    phone: string;
    invoiceNum: string;
    customerName: string;
    totalAmount?: number | string;
    shopName?: string;
    pdfUrl: string;
  }) {
    const normalized = normalizeWhatsAppPhone(params.phone);
    if (!normalized) {
      onNotify("Enter a valid 10+ digit WhatsApp number.", "error");
      return false;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const fullUrl = `${origin}${params.pdfUrl}?inline=1`;
    const amountPart = params.totalAmount !== undefined ? ` for ₹${params.totalAmount}` : "";
    const shopPart = params.shopName ? ` from ${params.shopName}` : "";
    const text = `Hello ${params.customerName}, here is your invoice ${params.invoiceNum}${amountPart}${shopPart}: ${fullUrl}`;
    window.open(`https://wa.me/${normalized}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    return true;
  }

  async function handleSaveAndSendWhatsApp(params: {
    key: string;
    customerId?: string;
    invoiceNum: string;
    customerName: string;
    totalAmount?: number | string;
    shopName?: string;
    pdfUrl: string;
  }) {
    const draft = (whatsappDrafts[params.key] || "").trim();
    const normalized = normalizeWhatsAppPhone(draft);
    if (!normalized) {
      onNotify("Please enter a valid 10+ digit WhatsApp number.", "error");
      return;
    }
    setWhatsappSavingKey(params.key);
    try {
      if (params.customerId) {
        const res = await fetch(`/api/customers/${params.customerId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phone: draft }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as { error?: string }).error || "Failed to save WhatsApp number");
        }
        onDataChanged();
      }
      setWhatsappPhones((prev) => ({ ...prev, [params.key]: draft }));
      setWhatsappInputOpen((prev) => ({ ...prev, [params.key]: false }));
      openWhatsAppInvoice({
        phone: draft,
        invoiceNum: params.invoiceNum,
        customerName: params.customerName,
        totalAmount: params.totalAmount,
        shopName: params.shopName,
        pdfUrl: params.pdfUrl,
      });
      onNotify(`WhatsApp opened for ${params.customerName}.`, "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to save WhatsApp number", "error");
    } finally {
      setWhatsappSavingKey(null);
    }
  }

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden h-[560px]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t.assistant.title}</h2>
            <p className="text-xs text-slate-500">
              {t.assistant.subtitle}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {conversations.length > 0 && (
            <select
              aria-label={t.modules.switchConversation}
              disabled={loading || !!confirmingToken}
              value={conversationId || ""}
              onChange={(e) => {
                const nextId = e.target.value;
                if (nextId) loadConversation(nextId);
              }}
              className="max-w-[160px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 focus:border-teal-600 focus:outline-none"
            >
              {!conversationId && <option value="">{t.assistant.newSession}</option>}
              {conversations.map((c, idx) => (
                <option key={c.id} value={c.id}>
                  {c.title || t.modules.session} #{conversations.length - idx}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={loading || !!confirmingToken}
            onClick={() => {
              historyVersion.current++;
              setHistoryState("ready");
              setInput("");
              setConversationId(undefined);
              setMessages([]);
            }}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            {t.assistant.newSession}
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {historyState !== "ready" && <p role="status">{historyState === "loading" ? t.common.loading : t.common.errorGeneric}</p>}
        {historyState === "ready" && messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div className="h-10 w-10 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center mb-3">
              <Bot className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-slate-800">
              {t.assistant.emptyTitle}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md">
              {t.assistant.emptyDesc}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 max-w-xl">
              {QUICK_PROMPTS[language].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:border-teal-600 hover:bg-teal-50/50 transition-colors text-left"
                >
                  &ldquo;{prompt}&rdquo;
                </button>
              ))}
            </div>
          </div>
        )}

        {historyState === "ready" && messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {msg.role === "assistant" && (
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white mt-0.5">
                <Bot className="h-3.5 w-3.5" />
              </div>
            )}

            <div
              className={`max-w-[82%] space-y-2 ${
                msg.role === "user"
                  ? "rounded-xl bg-slate-900 px-3.5 py-2.5 text-sm text-white"
                  : "rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-800"
              }`}
            >
              <p className="whitespace-pre-wrap leading-relaxed">{msg.role === "assistant" ? msg.content.replace(/\*\*([^*]+)\*\*/g, "$1") : msg.content}</p>

              {msg.retrySubmission && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    sendMessage(msg.retrySubmission!.message, msg.retrySubmission!.messageId)
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {t.modules.retryWithSameId}
                </button>
              )}

              {/* Geniffy Memory Pill */}
              {msg.memoryContext && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1 rounded bg-white border border-slate-200 px-2 py-0.5">
                    <Brain className="h-3 w-3 text-teal-700" />
                    Geniffy:{" "}
                    {msg.memoryContext.used
                      ? `${t.modules.scoped} (${msg.memoryContext.customerName || t.modules.shop})`
                      : msg.memoryContext.error || t.modules.unavailable}
                  </span>
                  {msg.memoryContext.savedCount > 0 && (
                    <span className="rounded bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5">
                      +{msg.memoryContext.savedCount} {t.modules.memorySaved}
                    </span>
                  )}
                  {msg.memoryContext.correctedCount > 0 && (
                    <span className="rounded bg-amber-50 border border-amber-200 text-amber-700 px-2 py-0.5">
                      {msg.memoryContext.correctedCount} {t.modules.memoryCorrected}
                    </span>
                  )}
                </div>
              )}

              {/* Executed Actions */}
              {msg.actions && msg.actions.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {msg.actions.map((act, idx) => {
                    if (act.status === "needs_confirmation" && act.summary === msg.content) return null;
                    const pdfUrl =
                      act.status === "success" &&
                      act.data &&
                      typeof (act.data as { pdfUrl?: unknown }).pdfUrl === "string"
                        ? (act.data as { pdfUrl: string }).pdfUrl
                        : null;
                    const invoiceNum =
                      act.data && typeof (act.data as { invoiceNumber?: unknown }).invoiceNumber === "string"
                        ? (act.data as { invoiceNumber: string }).invoiceNumber
                        : "invoice";

                    return (
                      <div key={`${act.tool}-${idx}`} className="space-y-1.5">
                        <div
                          className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                            act.status === "success"
                              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                              : act.status === "error"
                              ? "border-red-200 bg-red-50/70 text-red-900"
                              : "border-amber-200 bg-amber-50/70 text-amber-900"
                          }`}
                        >
                          {act.status === "success" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700" />
                          )}
                          <div>
                            <span className="font-mono text-[10px] uppercase tracking-wider opacity-75 mr-1.5">
                              [{act.tool}]
                            </span>
                            <span>{act.summary}</span>
                          </div>
                        </div>

                        {pdfUrl && (() => {
                          const actData = (act.data || {}) as {
                            invoiceId?: string;
                            invoiceNumber?: string;
                            customerId?: string;
                            customerName?: string;
                            customerPhone?: string;
                            totalAmount?: number;
                            shopName?: string;
                          };
                          const cardKey = actData.invoiceId || pdfUrl;
                          const effectivePhone =
                            whatsappPhones[cardKey] ?? actData.customerPhone ?? "";
                          const hasValidPhone = Boolean(normalizeWhatsAppPhone(effectivePhone));
                          const showPhoneInput = Boolean(whatsappInputOpen[cardKey]);

                          return (
                            <div className="rounded-lg border border-teal-200 bg-white p-2.5 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800">
                                  <FileText className="h-4 w-4 text-teal-700" />
                                  <span>{invoiceNum} PDF</span>
                                  {hasValidPhone && (
                                    <span className="text-[11px] font-normal text-slate-500">
                                      ({effectivePhone})
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => togglePdfPreview(pdfUrl)}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                                  >
                                    <FileText className="h-3.5 w-3.5" />
                                    {previewPdfUrl === pdfUrl ? t.assistant.hidePreview : t.assistant.previewPdf}
                                  </button>
                                  <a
                                    href={`${pdfUrl}?inline=1`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-md border border-teal-600 bg-white px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" />
                                    {t.assistant.openPdf}
                                  </a>
                                  <a
                                    href={pdfUrl}
                                    download={`${invoiceNum}.pdf`}
                                    className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-800"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                    {t.assistant.downloadPdf}
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (hasValidPhone && !showPhoneInput) {
                                        openWhatsAppInvoice({
                                          phone: effectivePhone,
                                          invoiceNum,
                                          customerName: actData.customerName || "Customer",
                                          totalAmount: actData.totalAmount,
                                          shopName: actData.shopName,
                                          pdfUrl,
                                        });
                                      } else {
                                        setWhatsappDrafts((prev) => ({
                                          ...prev,
                                          [cardKey]: prev[cardKey] ?? effectivePhone,
                                        }));
                                        setWhatsappInputOpen((prev) => ({
                                          ...prev,
                                          [cardKey]: !prev[cardKey],
                                        }));
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                    {t.assistant.sendWhatsapp}
                                  </button>
                                </div>
                              </div>

                              {showPhoneInput && (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    handleSaveAndSendWhatsApp({
                                      key: cardKey,
                                      customerId: actData.customerId,
                                      invoiceNum,
                                      customerName: actData.customerName || "Customer",
                                      totalAmount: actData.totalAmount,
                                      shopName: actData.shopName,
                                      pdfUrl,
                                    });
                                  }}
                                  className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50/50 p-2"
                                >
                                  <input
                                    type="tel"
                                    value={whatsappDrafts[cardKey] ?? ""}
                                    onChange={(e) =>
                                      setWhatsappDrafts((prev) => ({
                                        ...prev,
                                        [cardKey]: e.target.value,
                                      }))
                                    }
                                    placeholder={t.assistant.whatsappPlaceholder}
                                    className="flex-1 min-w-[180px] rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
                                  />
                                  <button
                                    type="submit"
                                    disabled={whatsappSavingKey === cardKey}
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    {whatsappSavingKey === cardKey ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <MessageCircle className="h-3.5 w-3.5" />
                                    )}
                                    {t.assistant.saveAndSend}
                                  </button>
                                </form>
                              )}

                              {previewPdfUrl === pdfUrl && (
                                <div className="rounded border border-slate-200 bg-slate-100 overflow-hidden">
                                  {previewLoadingUrl === pdfUrl ? (
                                    <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500">
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                      {t.assistant.loadingPreview}
                                    </div>
                                  ) : previewErrorUrl === pdfUrl ? (
                                    <div className="flex h-32 items-center justify-center px-3 text-xs text-red-600">
                                      {t.assistant.previewError}
                                    </div>
                                  ) : previewBlobUrls[pdfUrl] ? (
                                    <iframe
                                      src={previewBlobUrls[pdfUrl]}
                                      title={`${invoiceNum} PDF Preview`}
                                      className="h-96 w-full bg-white"
                                    />
                                  ) : null}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Confirmation Controls */}
              {msg.pendingConfirmation && (
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!!confirmingToken || loading}
                    onClick={() => handleConfirmDecision(msg.pendingConfirmation!, "confirm")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {confirmingToken === msg.pendingConfirmation.token ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    {t.assistant.confirmAction}
                  </button>
                  <button
                    type="button"
                    disabled={!!confirmingToken || loading}
                    onClick={() => handleConfirmDecision(msg.pendingConfirmation!, "cancel")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              )}
            </div>

            {msg.role === "user" && (
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700 mt-0.5">
                <User className="h-3.5 w-3.5" />
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" />
            {t.assistant.thinking}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="border-t border-slate-200 bg-white p-3 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t.assistant.placeholder}
          className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={historyState !== "ready" || loading || !!confirmingToken || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {t.assistant.send}
        </button>
      </form>
    </div>
  );
}
