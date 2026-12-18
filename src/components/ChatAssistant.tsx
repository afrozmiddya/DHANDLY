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
  Send,
  Sparkles,
  User,
} from "lucide-react";
import type { ChatTurnResponse, ExecutedAction } from "@/lib/types";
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

const QUICK_PROMPTS = [
  "Rahul ordered 5 kg rice and 2 kg sugar. He paid ₹500.",
  "Rahul wants the same order as last time, plus 2 kg atta.",
  "Show all customers with pending payments.",
  "Show today's deliveries and collections.",
];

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
  const { t } = useLanguage();
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmingToken, setConfirmingToken] = useState<string | null>(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  function hydrateMessages(
    raw: Array<{ id: string; role: string; content: string; action_results?: ExecutedAction[] }>
  ) {
    const rawMsgs = raw.filter(
      (m) => m.role === "user" || m.role === "assistant"
    ) as Array<{ id: string; role: "user" | "assistant"; content: string; action_results?: ExecutedAction[] }>;
    const confirmedIdx = rawMsgs.findLastIndex(
      (m) =>
        Array.isArray(m.action_results) &&
        m.action_results.some((a) => a.status === "success")
    );
    setMessages(
      rawMsgs.map((m, idx) => {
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
            pendingAct && pendingToken && idx > confirmedIdx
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
    const url = targetConversationId
      ? `/api/chat?conversationId=${encodeURIComponent(targetConversationId)}`
      : "/api/chat";
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.conversations)) {
          setConversations(data.conversations);
        }
        const activeId = targetConversationId || data?.conversations?.[0]?.id;
        if (activeId) {
          setConversationId(activeId);
        }
        if (Array.isArray(data?.messages)) {
          hydrateMessages(data.messages);
        }
      })
      .catch(() => {});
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
    if (!trimmed || loading) return;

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
        body: JSON.stringify({ message: trimmed, conversationId, messageId }),
      });
      const data = (await res.json()) as ChatTurnResponse & { error?: string; code?: string };

      if (!res.ok) {
        const isConflictOrAlreadyMutated =
          res.status === 409 ||
          data.code === "CONFLICT" ||
          Boolean(data.error?.includes("already recorded a financial mutation"));
        if (isConflictOrAlreadyMutated) {
          setMessages((prev) => [
            ...prev.filter((m) => m.retrySubmission?.messageId !== messageId),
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

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden h-[560px]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">DHANDLY AI Business Assistant</h2>
            <p className="text-xs text-slate-500">
              Tell it what happened. It executes orders, invoices, khata &amp; stock.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {conversations.length > 0 && (
            <select
              aria-label="Switch conversation"
              value={conversationId || ""}
              onChange={(e) => {
                const nextId = e.target.value;
                if (nextId) loadConversation(nextId);
              }}
              className="max-w-[160px] rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 focus:border-teal-600 focus:outline-none"
            >
              {!conversationId && <option value="">New Session</option>}
              {conversations.map((c, idx) => (
                <option key={c.id} value={c.id}>
                  {c.title || "Session"} #{conversations.length - idx}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              setConversationId(undefined);
              setMessages([]);
            }}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            New Session
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div className="h-10 w-10 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center mb-3">
              <Bot className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-slate-800">
              Ready to run your shop through conversation
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md">
              Try recording an order, logging a payment, checking pending dues, or repeating a
              customer&apos;s last order.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 max-w-xl">
              {QUICK_PROMPTS.map((prompt) => (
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

        {messages.map((msg) => (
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
              <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>

              {msg.retrySubmission && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    sendMessage(msg.retrySubmission!.message, msg.retrySubmission!.messageId)
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Retry with same ID
                </button>
              )}

              {/* Geniffy Memory Pill */}
              {msg.memoryContext && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1 rounded bg-white border border-slate-200 px-2 py-0.5">
                    <Brain className="h-3 w-3 text-teal-700" />
                    Geniffy:{" "}
                    {msg.memoryContext.used
                      ? `Scoped (${msg.memoryContext.customerName || "Shop"})`
                      : msg.memoryContext.error || "Unavailable"}
                  </span>
                  {msg.memoryContext.savedCount > 0 && (
                    <span className="rounded bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5">
                      +{msg.memoryContext.savedCount} memory saved
                    </span>
                  )}
                  {msg.memoryContext.correctedCount > 0 && (
                    <span className="rounded bg-amber-50 border border-amber-200 text-amber-700 px-2 py-0.5">
                      {msg.memoryContext.correctedCount} memory corrected
                    </span>
                  )}
                </div>
              )}

              {/* Executed Actions */}
              {msg.actions && msg.actions.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {msg.actions.map((act, idx) => {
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

                        {pdfUrl && (
                          <div className="rounded-lg border border-teal-200 bg-white p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800">
                                <FileText className="h-4 w-4 text-teal-700" />
                                <span>{invoiceNum} PDF</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewPdfUrl((cur) => (cur === pdfUrl ? null : pdfUrl))
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  {previewPdfUrl === pdfUrl ? "Hide Preview" : "Preview PDF"}
                                </button>
                                <a
                                  href={pdfUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md border border-teal-600 bg-white px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  Open PDF
                                </a>
                                <a
                                  href={pdfUrl}
                                  download={`${invoiceNum}.pdf`}
                                  className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-800"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  Download PDF
                                </a>
                              </div>
                            </div>
                            {previewPdfUrl === pdfUrl && (
                              <iframe
                                src={pdfUrl}
                                title={`${invoiceNum} PDF Preview`}
                                className="h-96 w-full rounded border border-slate-200 bg-slate-100"
                              />
                            )}
                          </div>
                        )}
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
                    disabled={confirmingToken === msg.pendingConfirmation.token}
                    onClick={() => handleConfirmDecision(msg.pendingConfirmation!, "confirm")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {confirmingToken === msg.pendingConfirmation.token ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Confirm Action
                  </button>
                  <button
                    type="button"
                    disabled={confirmingToken === msg.pendingConfirmation.token}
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
          placeholder='e.g. "Rahul ordered 5 kg rice and 2 kg sugar. He paid ₹500."'
          className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          Send
        </button>
      </form>
    </div>
  );
}
