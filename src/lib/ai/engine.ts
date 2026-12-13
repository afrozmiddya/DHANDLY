import { generateText, tool } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { z } from "zod";
import { getEnv, getIntegrationStatus } from "@/lib/env";
import {
  appendChatMessage,
  getOrCreateConversation,
  listCustomers,
  listProducts,
} from "@/lib/db/repository";
import { retrieveScopedMemory } from "@/lib/geniffy/memory";
import {
  CustomerCreateSchema,
  CustomerSearchSchema,
  execCustomerCreate,
  execCustomerSearch,
  execExpenseCreate,
  execInventoryGet,
  execOrderCreate,
  execOrderRepeat,
  execPaymentRecord,
  execProductCreate,
  execProductSearch,
  execProductUpdate,
  execReminderDraft,
  execReportDailyCollections,
  execReportDailyDeliveries,
  execReportDues,
  execReportSales,
  ExpenseCreateSchema,
  OrderCreateSchema,
  OrderRepeatSchema,
  PaymentRecordSchema,
  ProductCreateSchema,
  ProductSearchSchema,
  ProductUpdateSchema,
  ReminderDraftSchema,
  type ToolExecutionContext,
} from "@/lib/ai/tools";
import type { ChatTurnResponse, ExecutedAction, Shop } from "@/lib/types";

function getLanguageModel() {
  const status = getIntegrationStatus();
  const env = getEnv();

  if (status.aiProvider === "google") {
    const google = createGoogleGenerativeAI({ apiKey: env.geminiApiKey });
    return google(env.aiModel || "gemini-2.5-flash");
  }
  if (status.aiProvider === "openai") {
    const openai = createOpenAI({ apiKey: env.openaiApiKey });
    return openai(env.aiModel || "gpt-4o-mini");
  }
  return null;
}

async function detectCustomerFromMessage(shopId: string, message: string) {
  const customers = await listCustomers(shopId);
  const lower = message.toLowerCase();
  return customers.find((c) => lower.includes(c.name.toLowerCase())) || null;
}

export async function runBusinessAssistantTurn(params: {
  shop: Shop;
  userId: string;
  message: string;
  conversationId?: string;
}): Promise<ChatTurnResponse> {
  const conv = await getOrCreateConversation(params.shop.id, params.userId, params.conversationId);
  await appendChatMessage(params.shop.id, conv.id, "user", params.message);

  // 1. Identify customer if mentioned & retrieve customer-scoped Geniffy memory
  const matchedCustomer = await detectCustomerFromMessage(params.shop.id, params.message);
  const memory = await retrieveScopedMemory({
    shopId: params.shop.id,
    spaceId: params.shop.geniffy_space_id,
    customerId: matchedCustomer?.id,
    customerName: matchedCustomer?.name,
    query: params.message,
  });

  const model = getLanguageModel();
  if (!model) {
    const errReply =
      "AI model provider is not configured. Add GEMINI_API_KEY (or OPENAI_API_KEY) to .env.local to enable natural-language business execution. Your structured modules and database remain active.";
    await appendChatMessage(params.shop.id, conv.id, "assistant", errReply);
    return {
      conversationId: conv.id,
      reply: errReply,
      actions: [],
      memoryContext: {
        used: memory.used,
        provider: memory.provider,
        spaceId: params.shop.geniffy_space_id,
        customerId: matchedCustomer?.id,
        customerName: matchedCustomer?.name,
        briefingSnippet: memory.briefingText || undefined,
        savedCount: 0,
        correctedCount: 0,
        error: memory.error,
      },
    };
  }

  let savedCount = 0;
  let correctedCount = 0;
  const actions: ExecutedAction[] = [];

  const toolCtx: ToolExecutionContext = {
    shop: params.shop,
    userId: params.userId,
    onMemorySaved: () => {
      savedCount += 1;
    },
    onMemoryCorrected: () => {
      correctedCount += 1;
    },
  };

  const products = await listProducts(params.shop.id);
  const catalogueHint = products
    .slice(0, 25)
    .map((p) => `${p.name} (₹${p.price}/${p.unit}, stock: ${p.stock_qty})`)
    .join("; ");

  const systemPrompt = [
    `You are DHANDLY, the AI Business Operating System assistant for "${params.shop.name}" (currency: INR ₹).`,
    `Your job is to execute real, validated business operations using the provided tools.`,
    `RULES:`,
    `1. NEVER invent prices, stock quantities, or customer balances. Always rely on tool results from PostgreSQL.`,
    `2. For repeat orders ("same as last time", "repeat last order"), call order_repeat first with confirmExecute=false to reconstruct and verify current prices/stock, unless the user explicitly said "confirm" or is confirming a draft.`,
    `3. If a customer or product is ambiguous, ask a concise clarification question.`,
    `4. Keep responses crisp, accurate, and formatted for a busy shop owner.`,
    `Current product catalogue snapshot: ${catalogueHint || "No products yet"}`,
    matchedCustomer
      ? `Detected customer: ${matchedCustomer.name} (ID: ${matchedCustomer.id}, Current DB Outstanding: ₹${matchedCustomer.outstanding_balance}).`
      : `No existing customer pre-matched from message.`,
    memory.used && memory.briefingText
      ? `Geniffy Scoped Customer Memory (${matchedCustomer ? matchedCustomer.name : "Shop"}):\n${memory.briefingText}`
      : `Geniffy Memory Status: ${memory.error || "No prior memory found for this query."}`,
  ].join("\n\n");

  const runTool = async (fn: () => Promise<ExecutedAction>) => {
    const res = await fn();
    actions.push(res);
    return res;
  };

  const result = await generateText({
    model,
    system: systemPrompt,
    prompt: params.message,
    maxSteps: 6,
    tools: {
      customer_search: tool({
        description: "Search for existing customers by name or phone.",
        parameters: CustomerSearchSchema,
        execute: async (args) => runTool(() => execCustomerSearch(toolCtx, args)),
      }),
      customer_create: tool({
        description: "Create a new customer profile.",
        parameters: CustomerCreateSchema,
        execute: async (args) => runTool(() => execCustomerCreate(toolCtx, args)),
      }),
      product_search: tool({
        description: "Search products in the shop catalogue.",
        parameters: ProductSearchSchema,
        execute: async (args) => runTool(() => execProductSearch(toolCtx, args)),
      }),
      product_create: tool({
        description: "Add a new product to the shop catalogue.",
        parameters: ProductCreateSchema,
        execute: async (args) => runTool(() => execProductCreate(toolCtx, args)),
      }),
      product_update: tool({
        description: "Update a product's price or add/adjust stock.",
        parameters: ProductUpdateSchema,
        execute: async (args) => runTool(() => execProductUpdate(toolCtx, args)),
      }),
      order_create: tool({
        description: "Create a confirmed order, generate invoice, deduct stock, and optionally record payment.",
        parameters: OrderCreateSchema,
        execute: async (args) => runTool(() => execOrderCreate(toolCtx, args)),
      }),
      order_repeat: tool({
        description: "Reconstruct a customer's previous order (plus any additional items) using Geniffy memory and PostgreSQL.",
        parameters: OrderRepeatSchema,
        execute: async (args) => runTool(() => execOrderRepeat(toolCtx, args)),
      }),
      payment_record: tool({
        description: "Record a customer payment and update open invoices and Geniffy memory.",
        parameters: PaymentRecordSchema,
        execute: async (args) => runTool(() => execPaymentRecord(toolCtx, args)),
      }),
      expense_create: tool({
        description: "Record a business expense.",
        parameters: ExpenseCreateSchema,
        execute: async (args) => runTool(() => execExpenseCreate(toolCtx, args)),
      }),
      inventory_get: tool({
        description: "Get current inventory levels and low-stock alerts.",
        parameters: z.object({}),
        execute: async () => runTool(() => execInventoryGet(toolCtx)),
      }),
      report_dues: tool({
        description: "Get all customers with pending outstanding payments.",
        parameters: z.object({}),
        execute: async () => runTool(() => execReportDues(toolCtx)),
      }),
      report_sales: tool({
        description: "Get today's sales and payments summary.",
        parameters: z.object({}),
        execute: async () => runTool(() => execReportSales(toolCtx)),
      }),
      report_daily_deliveries: tool({
        description: "Get today's pending deliveries list.",
        parameters: z.object({}),
        execute: async () => runTool(() => execReportDailyDeliveries(toolCtx)),
      }),
      report_daily_collections: tool({
        description: "Get today's payment collection list.",
        parameters: z.object({}),
        execute: async () => runTool(() => execReportDailyCollections(toolCtx)),
      }),
      reminder_draft: tool({
        description: "Draft a polite payment reminder message for a customer with dues.",
        parameters: ReminderDraftSchema,
        execute: async (args) => runTool(() => execReminderDraft(toolCtx, args)),
      }),
    },
  });

  const replyText = result.text || actions.map((a) => a.summary).join("\n") || "Done.";
  await appendChatMessage(params.shop.id, conv.id, "assistant", replyText, actions);

  const pendingAction = actions.find((a) => a.status === "needs_confirmation");

  return {
    conversationId: conv.id,
    reply: replyText,
    actions,
    memoryContext: {
      used: memory.used,
      provider: memory.provider,
      spaceId: params.shop.geniffy_space_id,
      customerId: matchedCustomer?.id,
      customerName: matchedCustomer?.name,
      briefingSnippet: memory.briefingText || undefined,
      savedCount,
      correctedCount,
      error: memory.error,
    },
    pendingConfirmation: pendingAction
      ? {
          token: conv.id,
          actionName: pendingAction.tool,
          description: pendingAction.summary,
          payload: pendingAction.data || {},
        }
      : undefined,
  };
}
