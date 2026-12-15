import { randomUUID } from "node:crypto";
import { generateText, tool } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { z } from "zod";
import { getEnv, getIntegrationStatus } from "@/lib/env";
import {
  appendChatMessage,
  claimChatRequest,
  completeChatRequest,
  DhandlyError,
  failChatRequest,
  getOrCreateConversation,
  listChatMessages,
  listCustomers,
  listProducts,
} from "@/lib/db/repository";
import { retrieveScopedMemory } from "@/lib/geniffy/memory";
import {
  CustomerCreateSchema,
  CustomerLedgerQuerySchema,
  CustomerSearchSchema,
  CustomerUpdateSchema,
  execCustomerAdvanceGet,
  execCustomerCreate,
  execCustomerLedgerGet,
  execCustomerSearch,
  execCustomerUpdate,
  execExpenseCreate,
  execInventoryGet,
  execInvoiceCancel,
  execInvoicePdfLink,
  execOrderAddItem,
  execOrderCorrect,
  execOrderCreate,
  execOrderRepeat,
  execPaymentCorrect,
  execPaymentRecord,
  execProductCreate,
  execProductSearch,
  execProductUpdate,
  execReminderDraft,
  execReportDailyCollections,
  execReportDailyDeliveries,
  execReportDues,
  execReportSales,
  execReturnCreate,
  execSupplierDuesGet,
  ExpenseCreateSchema,
  InvoiceCancelSchema,
  OrderAddItemSchema,
  OrderCorrectSchema,
  OrderCreateSchema,
  OrderRepeatSchema,
  PaymentCorrectSchema,
  PaymentRecordSchema,
  ProductCreateSchema,
  ProductSearchSchema,
  ProductUpdateSchema,
  ReminderDraftSchema,
  ReturnCreateSchema,
  type ToolExecutionContext,
} from "@/lib/ai/tools";
import type { ChatTurnResponse, ExecutedAction, Shop } from "@/lib/types";

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: unknown };
  thoughtSignature?: string;
}

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

const GEMINI_FUNCTION_DECLARATIONS = [
  {
    name: "customer_search",
    description: "Search for existing customers by name or phone.",
    parameters: {
      type: "OBJECT",
      properties: { query: { type: "STRING", description: "Customer name or phone" } },
      required: ["query"],
    },
  },
  {
    name: "customer_create",
    description: "Create a new customer profile.",
    parameters: {
      type: "OBJECT",
      properties: {
        name: { type: "STRING" },
        phone: { type: "STRING" },
        address: { type: "STRING" },
        notes: { type: "STRING" },
      },
      required: ["name"],
    },
  },
  {
    name: "customer_update",
    description: "Update an existing customer's name, phone, email, address, business name, GSTIN, or notes.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING", description: "Existing customer ID, exact name, or phone" },
        name: { type: "STRING" },
        phone: { type: "STRING" },
        email: { type: "STRING" },
        address: { type: "STRING" },
        shipping_address: { type: "STRING" },
        business_name: { type: "STRING" },
        gstin: { type: "STRING" },
        customer_type: { type: "STRING" },
        notes: { type: "STRING" },
      },
      required: ["customerNameOrId"],
    },
  },
  {
    name: "product_search",
    description: "Search products in the shop catalogue.",
    parameters: {
      type: "OBJECT",
      properties: { query: { type: "STRING" } },
      required: ["query"],
    },
  },
  {
    name: "product_create",
    description: "Add a new product to the shop catalogue.",
    parameters: {
      type: "OBJECT",
      properties: {
        name: { type: "STRING" },
        unit: { type: "STRING" },
        price: { type: "NUMBER" },
        stockQty: { type: "NUMBER" },
        lowStockThreshold: { type: "NUMBER" },
      },
      required: ["name", "price"],
    },
  },
  {
    name: "product_update",
    description: "Update a product price or add/adjust stock.",
    parameters: {
      type: "OBJECT",
      properties: {
        productNameOrId: { type: "STRING" },
        price: { type: "NUMBER" },
        addStock: { type: "NUMBER" },
        notes: { type: "STRING" },
      },
      required: ["productNameOrId"],
    },
  },
  {
    name: "order_create",
    description: "Create a confirmed order, generate invoice, deduct stock, and optionally record payment.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        createCustomerIfMissing: { type: "BOOLEAN" },
        items: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              productNameOrId: { type: "STRING" },
              quantity: { type: "NUMBER" },
            },
            required: ["productNameOrId", "quantity"],
          },
        },
        paymentAmount: { type: "NUMBER" },
        paymentMethod: { type: "STRING", enum: ["cash", "upi", "bank_transfer", "card", "other"] },
        deliveryDate: { type: "STRING" },
        notes: { type: "STRING" },
      },
      required: ["customerNameOrId", "items"],
    },
  },
  {
    name: "order_repeat",
    description: "Reconstruct a customer's previous order (plus any additional items) using Geniffy memory and PostgreSQL.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        additionalItems: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              productNameOrId: { type: "STRING" },
              quantity: { type: "NUMBER" },
            },
            required: ["productNameOrId", "quantity"],
          },
        },
        confirmExecute: { type: "BOOLEAN" },
        paymentAmount: { type: "NUMBER" },
        paymentMethod: { type: "STRING", enum: ["cash", "upi", "bank_transfer", "card", "other"] },
      },
      required: ["customerNameOrId"],
    },
  },
  {
    name: "payment_record",
    description: "Record a customer payment and update open invoices and Geniffy memory.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        amount: { type: "NUMBER" },
        method: { type: "STRING", enum: ["cash", "upi", "bank_transfer", "card", "other"] },
        notes: { type: "STRING" },
      },
      required: ["customerNameOrId", "amount"],
    },
  },
  {
    name: "payment_correct",
    description: "Safely correct a previously recorded customer payment amount via an audit-safe reversal/adjustment entry.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        paymentId: { type: "STRING" },
        newAmount: { type: "NUMBER" },
        reason: { type: "STRING" },
      },
      required: ["customerNameOrId", "newAmount"],
    },
  },
  {
    name: "expense_create",
    description: "Record a business expense.",
    parameters: {
      type: "OBJECT",
      properties: {
        category: { type: "STRING" },
        description: { type: "STRING" },
        amount: { type: "NUMBER" },
        paymentMethod: { type: "STRING" },
      },
      required: ["description", "amount"],
    },
  },
  {
    name: "inventory_get",
    description: "Get current inventory levels and low-stock alerts.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "report_dues",
    description: "Get all customers with pending outstanding payments.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "report_sales",
    description: "Get today's sales and payments summary.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "report_daily_deliveries",
    description: "Get today's pending deliveries list.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "report_daily_collections",
    description: "Get today's payment collection list.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "reminder_draft",
    description: "Draft a polite payment reminder message for a customer with dues.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        tone: { type: "STRING", enum: ["polite", "firm", "friendly"] },
      },
      required: ["customerNameOrId"],
    },
  },
  {
    name: "customer_advance_get",
    description: "Check a customer's available advance credit and outstanding balance.",
    parameters: {
      type: "OBJECT",
      properties: { query: { type: "STRING" } },
      required: ["query"],
    },
  },
  {
    name: "customer_ledger_get",
    description: "Retrieve a customer's ledger entries with optional date range.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        fromDate: { type: "STRING" },
        toDate: { type: "STRING" },
      },
      required: ["customerNameOrId"],
    },
  },
  {
    name: "supplier_dues_get",
    description: "Get all suppliers with pending balances owed by the shop.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "invoice_pdf_link",
    description: "Generate the downloadable PDF link for a customer's invoice or invoice number.",
    parameters: {
      type: "OBJECT",
      properties: { invoiceNumberOrCustomer: { type: "STRING" } },
      required: ["invoiceNumberOrCustomer"],
    },
  },
  {
    name: "order_correct",
    description: "Atomically correct an item quantity on an existing order, updating order, invoice, stock, and customer ledger.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        orderNumberOrId: { type: "STRING" },
        productNameOrId: { type: "STRING" },
        newQuantity: { type: "NUMBER" },
        reason: { type: "STRING" },
      },
      required: ["customerNameOrId", "productNameOrId", "newQuantity"],
    },
  },
  {
    name: "order_add_item",
    description: "Atomically add a product and quantity to an existing active order or invoice, updating totals, tax, stock, and customer ledger.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        orderNumberOrId: { type: "STRING" },
        invoiceNumberOrId: { type: "STRING" },
        productNameOrId: { type: "STRING" },
        quantity: { type: "NUMBER" },
        reason: { type: "STRING" },
      },
      required: ["productNameOrId", "quantity"],
    },
  },
  {
    name: "return_create",
    description: "Atomically record a customer product return against an invoice, restoring stock and crediting the customer.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        invoiceNumberOrId: { type: "STRING" },
        productNameOrId: { type: "STRING" },
        quantity: { type: "NUMBER" },
        refundMode: { type: "STRING", enum: ["credit_ledger", "cash_refund", "advance"] },
        reason: { type: "STRING" },
      },
      required: ["customerNameOrId", "productNameOrId", "quantity"],
    },
  },
  {
    name: "invoice_cancel",
    description:
      "Atomically cancel an invoice/order, restoring product stock, reversing the customer ledger debit, and preserving audit history.",
    parameters: {
      type: "OBJECT",
      properties: {
        customerNameOrId: { type: "STRING" },
        invoiceNumberOrId: { type: "STRING" },
        orderNumberOrId: { type: "STRING" },
        reason: { type: "STRING" },
      },
    },
  },
];

async function executeNamedTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ExecutedAction> {
  switch (name) {
    case "customer_search":
      return execCustomerSearch(ctx, args);
    case "customer_create":
      return execCustomerCreate(ctx, args);
    case "customer_update":
      return execCustomerUpdate(ctx, args);
    case "product_search":
      return execProductSearch(ctx, args);
    case "product_create":
      return execProductCreate(ctx, args);
    case "product_update":
      return execProductUpdate(ctx, args);
    case "order_create":
      return execOrderCreate(ctx, args);
    case "order_repeat":
      // Enforce server-side confirmation gate: LLM may only draft repeat orders;
      // execution requires explicit user confirmation via POST /api/chat confirmRepeatOrder.
      return execOrderRepeat(ctx, { ...args, confirmExecute: false });
    case "payment_record":
      return execPaymentRecord(ctx, args);
    case "payment_correct":
      return execPaymentCorrect(ctx, args);
    case "expense_create":
      return execExpenseCreate(ctx, args);
    case "inventory_get":
      return execInventoryGet(ctx);
    case "report_dues":
      return execReportDues(ctx);
    case "report_sales":
      return execReportSales(ctx);
    case "report_daily_deliveries":
      return execReportDailyDeliveries(ctx);
    case "report_daily_collections":
      return execReportDailyCollections(ctx);
    case "reminder_draft":
      return execReminderDraft(ctx, args);
    case "customer_advance_get":
      return execCustomerAdvanceGet(ctx, args);
    case "customer_ledger_get":
      return execCustomerLedgerGet(ctx, args);
    case "supplier_dues_get":
      return execSupplierDuesGet(ctx);
    case "invoice_pdf_link":
      return execInvoicePdfLink(ctx, args);
    case "order_correct":
      return execOrderCorrect(ctx, args);
    case "order_add_item":
      return execOrderAddItem(ctx, args);
    case "return_create":
      return execReturnCreate(ctx, args);
    case "invoice_cancel":
      return execInvoiceCancel(ctx, args);
    default:
      return { tool: name, status: "error", summary: `Unknown tool: ${name}` };
  }
}

export function buildGeminiContents(
  priorMessages: Array<{ id?: string; role: string; content: string }>,
  currentUserMessage: string,
  currentMessageId?: string
): GeminiContent[] {
  const relevant = priorMessages
    .filter(
      (m) =>
        m.id !== currentMessageId &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0
    )
    .slice(-30);

  const contents: GeminiContent[] = [];
  for (const msg of relevant) {
    const role: "user" | "model" = msg.role === "assistant" ? "model" : "user";
    const text = msg.content.trim();
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push({ text });
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }

  const prev = contents[contents.length - 1];
  if (prev && prev.role === "user") {
    prev.parts.push({ text: currentUserMessage });
  } else {
    contents.push({ role: "user", parts: [{ text: currentUserMessage }] });
  }
  return contents;
}

async function runGeminiToolLoop(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userMessage: string;
  historyMessages?: Array<{ id?: string; role: string; content: string }>;
  currentMessageId?: string;
  toolCtx: ToolExecutionContext;
  actions: ExecutedAction[];
}): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${params.model}:generateContent?key=${params.apiKey}`;
  const contents: GeminiContent[] = buildGeminiContents(
    params.historyMessages || [],
    params.userMessage,
    params.currentMessageId
  );

  for (let step = 0; step < 6; step += 1) {
    let res: Response | null = null;
    let json: {
      error?: { message?: string };
      candidates?: Array<{ content?: GeminiContent }>;
    } = {};

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: params.systemPrompt }] },
            contents,
            tools: [{ functionDeclarations: GEMINI_FUNCTION_DECLARATIONS }],
          }),
        });
        json = (await res.json()) as {
          error?: { message?: string };
          candidates?: Array<{ content?: GeminiContent }>;
        };
        if (res.ok && !json.error) break;
        const transient = res.status === 429 || res.status === 503 || res.status === 500;
        if (!transient || attempt === 2) {
          throw new Error(json.error?.message || `Gemini API error (${res.status})`);
        }
      } catch (err) {
        const isHttpError =
          err instanceof Error && err.message.startsWith("Gemini API error");
        if (isHttpError || attempt === 2) {
          throw err;
        }
      }
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }

    const modelContent = json.candidates?.[0]?.content;
    if (!modelContent?.parts) {
      break;
    }

    // Preserve full modelContent (including thoughtSignature) for multi-turn tool calling
    contents.push(modelContent);

    const functionCalls = modelContent.parts.filter((p) => p.functionCall);
    if (functionCalls.length === 0) {
      const text = modelContent.parts
        .map((p) => p.text || "")
        .join("")
        .trim();
      return text;
    }

    const responseParts: GeminiPart[] = [];
    for (const part of functionCalls) {
      const fc = part.functionCall!;
      let actionResult: ExecutedAction;
      try {
        actionResult = await executeNamedTool(fc.name, fc.args || {}, params.toolCtx);
      } catch (err) {
        actionResult = {
          tool: fc.name,
          status: "error",
          summary: err instanceof Error ? err.message : "Tool execution failed",
        };
      }
      params.actions.push(actionResult);
      if (actionResult.status === "needs_clarification") {
        // Hard server-side stop: never allow the LLM to guess a candidate UUID in a follow-up step of the same turn
        return actionResult.summary;
      }
      responseParts.push({
        functionResponse: {
          name: fc.name,
          response: actionResult,
        },
      });
    }

    contents.push({ role: "user", parts: responseParts });
  }

  return params.actions.map((a) => a.summary).join("\n") || "Done.";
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
  messageId?: string;
}): Promise<ChatTurnResponse> {
  if (!params.messageId || !params.messageId.trim()) {
    throw new DhandlyError("messageId is required for chat assistant execution.", "VALIDATION");
  }

  const conv = await getOrCreateConversation(params.shop.id, params.userId, params.conversationId);
  const claim = await claimChatRequest({
    shopId: params.shop.id,
    messageId: params.messageId,
    conversationId: conv.id,
    userId: params.userId,
  });
  if (claim.state === "completed") {
    return claim.response;
  }

  const userMsg = await appendChatMessage(
    params.shop.id,
    conv.id,
    "user",
    params.message,
    undefined,
    params.messageId
  );

  const actions: ExecutedAction[] = [];
  try {
    const matchedCustomer = await detectCustomerFromMessage(params.shop.id, params.message);
    const memory = await retrieveScopedMemory({
      shopId: params.shop.id,
      spaceId: params.shop.geniffy_space_id,
      customerId: matchedCustomer?.id,
      customerName: matchedCustomer?.name,
      query: params.message,
    });

    const status = getIntegrationStatus();
    const env = getEnv();

    if (!status.aiConfigured) {
      const errReply =
        "AI model provider is not configured. Add GEMINI_API_KEY (or OPENAI_API_KEY) to .env.local to enable natural-language business execution. Your structured modules and database remain active.";
      await appendChatMessage(params.shop.id, conv.id, "assistant", errReply);
      const response: ChatTurnResponse = {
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
      await completeChatRequest({
        shopId: params.shop.id,
        messageId: params.messageId,
        leaseToken: claim.leaseToken,
        response,
        hasFinancialMutation: false,
      });
      return response;
    }

    let savedCount = 0;
    let correctedCount = 0;

    const products = await listProducts(params.shop.id);
    const { messages: priorMessages } = await listChatMessages(params.shop.id, conv.id);

    const toolCtx: ToolExecutionContext = {
      shop: params.shop,
      userId: params.userId,
      conversationId: conv.id,
      messageId: userMsg.id,
      leaseToken: claim.leaseToken,
      userMessage: params.message,
      priorMessages: priorMessages.filter((m) => m.id !== userMsg.id),
      operationCounters: {},
      onMemorySaved: () => {
        savedCount += 1;
      },
      onMemoryCorrected: () => {
        correctedCount += 1;
      },
    };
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
    `5. Prior conversation messages are for context and resolving follow-up references only; NEVER treat an old message as authorization for a new payment, order, return, or correction.`,
    `6. NEVER use product_update to correct an order quantity. Always use order_correct to fix order quantities, order_add_item to add items, invoice_cancel to cancel an order/invoice, return_create for returns, and payment_correct to adjust a recorded payment.`,
    `Current product catalogue snapshot: ${catalogueHint || "No products yet"}`,
    matchedCustomer
      ? `Detected customer: ${matchedCustomer.name} (ID: ${matchedCustomer.id}, Current DB Outstanding: ₹${matchedCustomer.outstanding_balance}).`
      : `No existing customer pre-matched from message.`,
    memory.used && memory.briefingText
      ? `Geniffy Scoped Customer Memory (${matchedCustomer ? matchedCustomer.name : "Shop"}):\n${memory.briefingText}`
      : `Geniffy Memory Status: ${memory.error || "No prior memory found for this query."}`,
  ].join("\n\n");

  let replyText = "";

  if (status.aiProvider === "google") {
    replyText = await runGeminiToolLoop({
      apiKey: env.geminiApiKey,
      model: env.aiModel || "gemini-3.5-flash-lite",
      systemPrompt,
      userMessage: params.message,
      historyMessages: priorMessages,
      currentMessageId: userMsg.id,
      toolCtx,
      actions,
    });
  } else {
    const openai = createOpenAI({ apiKey: env.openaiApiKey });
    const runTool = async (fn: () => Promise<ExecutedAction>) => {
      const res = await fn();
      actions.push(res);
      return res;
    };
    const openAiMessages = buildGeminiContents(priorMessages, params.message, userMsg.id).map((c) => ({
      role: (c.role === "model" ? "assistant" : "user") as "user" | "assistant",
      content: c.parts.map((p) => p.text || "").join("\n"),
    }));
    const result = await generateText({
      model: openai(env.aiModel || "gpt-4o-mini"),
      system: systemPrompt,
      messages: openAiMessages,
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
        customer_update: tool({
          description: "Update an existing customer's name, phone, email, address, business name, GSTIN, or notes.",
          parameters: CustomerUpdateSchema,
          execute: async (args) => runTool(() => execCustomerUpdate(toolCtx, args)),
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
          execute: async (args) =>
            runTool(() => execOrderRepeat(toolCtx, { ...args, confirmExecute: false })),
        }),
        payment_record: tool({
          description: "Record a customer payment and update open invoices and Geniffy memory.",
          parameters: PaymentRecordSchema,
          execute: async (args) => runTool(() => execPaymentRecord(toolCtx, args)),
        }),
        payment_correct: tool({
          description: "Safely correct a previously recorded customer payment amount via an audit-safe reversal/adjustment entry.",
          parameters: PaymentCorrectSchema,
          execute: async (args) => runTool(() => execPaymentCorrect(toolCtx, args)),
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
        customer_advance_get: tool({
          description: "Check a customer's available advance credit and outstanding balance.",
          parameters: CustomerSearchSchema,
          execute: async (args) => runTool(() => execCustomerAdvanceGet(toolCtx, args)),
        }),
        customer_ledger_get: tool({
          description: "Retrieve a customer's ledger entries with optional date range.",
          parameters: CustomerLedgerQuerySchema,
          execute: async (args) => runTool(() => execCustomerLedgerGet(toolCtx, args)),
        }),
        supplier_dues_get: tool({
          description: "Get all suppliers with pending balances owed by the shop.",
          parameters: z.object({}),
          execute: async () => runTool(() => execSupplierDuesGet(toolCtx)),
        }),
        invoice_pdf_link: tool({
          description: "Generate the downloadable PDF link for a customer's invoice.",
          parameters: z.object({ invoiceNumberOrCustomer: z.string().min(1) }),
          execute: async (args) => runTool(() => execInvoicePdfLink(toolCtx, args)),
        }),
        order_correct: tool({
          description: "Atomically correct an item quantity on an existing order, updating order, invoice, stock, and ledger.",
          parameters: OrderCorrectSchema,
          execute: async (args) => runTool(() => execOrderCorrect(toolCtx, args)),
        }),
        order_add_item: tool({
          description: "Atomically add a product and quantity to an existing active order or invoice, updating totals, tax, stock, and customer ledger.",
          parameters: OrderAddItemSchema,
          execute: async (args) => runTool(() => execOrderAddItem(toolCtx, args)),
        }),
        return_create: tool({
          description: "Atomically record a customer product return against an invoice, restoring stock and crediting the customer.",
          parameters: ReturnCreateSchema,
          execute: async (args) => runTool(() => execReturnCreate(toolCtx, args)),
        }),
        invoice_cancel: tool({
          description:
            "Atomically cancel an invoice/order, restoring product stock, reversing the customer ledger debit, and preserving audit history.",
          parameters: InvoiceCancelSchema,
          execute: async (args) => runTool(() => execInvoiceCancel(toolCtx, args)),
        }),
      },
    });
    replyText = result.text || actions.map((a) => a.summary).join("\n") || "Done.";
  }

  const pendingAction = actions.find((a) => a.status === "needs_confirmation");
  const confirmationToken = pendingAction ? randomUUID() : undefined;
  if (pendingAction && confirmationToken) {
    pendingAction.data = { ...(pendingAction.data || {}), confirmationToken };
  }

  await appendChatMessage(params.shop.id, conv.id, "assistant", replyText, actions);

  const finalResponse: ChatTurnResponse = {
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
    pendingConfirmation:
      pendingAction && confirmationToken
        ? {
            token: confirmationToken,
            actionName: pendingAction.tool,
            description: pendingAction.summary,
            payload: pendingAction.data || {},
          }
        : undefined,
  };

  await completeChatRequest({
    shopId: params.shop.id,
    messageId: params.messageId,
    leaseToken: claim.leaseToken,
    response: finalResponse,
    hasFinancialMutation: actions.some((a) => a.status === "success"),
  });

  return finalResponse;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Assistant turn failed";
    await failChatRequest({
      shopId: params.shop.id,
      messageId: params.messageId,
      leaseToken: claim.leaseToken,
      errorMessage: errMsg,
      hasFinancialMutation: actions.some((a) => a.status === "success"),
    });
    await appendChatMessage(
      params.shop.id,
      conv.id,
      "assistant",
      `Request failed: ${errMsg}`,
      actions.length > 0 ? actions : undefined
    ).catch(() => {});
    throw err;
  }
}
