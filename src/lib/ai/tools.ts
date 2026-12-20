import { cancelledRepeatRequest, readOnlyOrderRequest } from "./repeat-intent";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  addOrderItem,
  correctOrderItemQuantity,
  correctPaymentAmount,
  createCustomer,
  createExpense,
  createOrderTransaction,
  createProduct,
  createReminder,
  DhandlyError,
  listCustomers,
  listInvoices,
  listOrders,
  listPayments,
  listProducts,
  logActivity,
  markChatRequestMutated,
  recordPayment,
  updateProduct,
} from "@/lib/db/repository";
import {
  cancelInvoice,
  createProductReturn,
  getInvoiceDetail,
  listCustomerLedger,
  listCustomersWithAdvances,
  listSuppliers,
  updateCustomerDetails,
} from "@/lib/db/erp-repository";
import {
  type PriorContextMessage,
  validateCancelAuthorization,
  validateCustomerUpdateAuthorization,
  validateOrderAddItemAuthorization,
  validateOrderAuthorization,
  validateOrderCorrectionAuthorization,
  validatePaymentAuthorization,
  validatePaymentCorrectionAuthorization,
  validateProductUpdateAuthorization,
  validateReturnAuthorization,
} from "@/lib/ai/authorization";
import {
  correctCustomerPaymentMemory,
  retrieveScopedMemory,
  saveCustomerMemory,
} from "@/lib/geniffy/memory";
import { getDashboardSummary } from "@/lib/reports/service";
import type { ExecutedAction, Shop } from "@/lib/types";

export interface ToolExecutionContext {
  shop: Shop;
  userId: string;
  role?: "owner" | "manager" | "staff";
  conversationId?: string;
  messageId?: string;
  leaseToken?: string;
  userMessage?: string;
  priorMessages?: PriorContextMessage[];
  operationCounters?: Record<string, number>;
  requireConfirmation?: boolean;
  // Only set by the server after it claims the stored confirmation.
  approvedOrder?: string;
  approvedProduct?: string;
  repeatSnapshot?: { orderId: string; fingerprint: string };
  onMemorySaved?: () => void;
  onMemoryCorrected?: () => void;
}

function checkToolRole(
  ctx: ToolExecutionContext,
  toolName: string,
  allowedRoles: Array<"owner" | "manager" | "staff">
): ExecutedAction | null {
  if (ctx.requireConfirmation && readOnlyOrderRequest(ctx.userMessage || "") &&
      ["order.create", "order.repeat", "order.add_item", "order.correct", "product.update", "invoice.cancel"].includes(toolName)) {
    return { tool: toolName, status: "needs_clarification", summary: "No changes made. Please ask for a quote or specify the order to view." };
  }
  const role = ctx.role;
  if (!role || !["owner", "manager", "staff"].includes(role)) {
    return {
      tool: toolName,
      status: "error",
      summary: `Permission denied: valid authenticated shop role is required for ${toolName}.`,
    };
  }
  if (!allowedRoles.includes(role)) {
    return {
      tool: toolName,
      status: "error",
      summary: `Permission denied: ${toolName} requires ${allowedRoles.join(" or ")} role (current role: ${role}).`,
    };
  }
  return null;
}

async function ensureActiveLease(ctx: ToolExecutionContext): Promise<void> {
  if (ctx.leaseToken && ctx.messageId) {
    await markChatRequestMutated({
      shopId: ctx.shop.id,
      messageId: ctx.messageId,
      leaseToken: ctx.leaseToken,
    });
  }
}

function deriveMessageScopedKey(
  ctx: ToolExecutionContext,
  operation:
    | "order.create"
    | "order.repeat"
    | "payment.record"
    | "payment.correct"
    | "order.correct"
    | "order.add_item"
    | "return.create"
    | "expense.create"
    | "invoice.cancel",
  explicitKey?: string
): string | null {
  if (explicitKey && explicitKey.trim()) return explicitKey.trim();
  if (!ctx.messageId) return null;
  if (!ctx.operationCounters) ctx.operationCounters = {};
  const seq = (ctx.operationCounters[operation] ?? 0) + 1;
  ctx.operationCounters[operation] = seq;
  const prefix =
    operation === "order.create"
      ? "ord"
      : operation === "order.repeat"
        ? "rep"
        : operation === "payment.record"
          ? "pay"
          : operation === "payment.correct"
            ? "pcor"
            : operation === "order.correct"
              ? "cor"
              : operation === "order.add_item"
                ? "add"
                : operation === "expense.create"
                  ? "exp"
                  : operation === "invoice.cancel"
                    ? "can"
                    : "ret";
  const digest = createHash("sha256")
    .update(`${ctx.shop.id}|${ctx.messageId}|${operation}|${seq}`)
    .digest("hex")
    .slice(0, 32);
  return `${prefix}-${digest}`;
}

export const CustomerSearchSchema = z.object({
  query: z.string().min(1).describe("Customer name or phone number to search"),
});

export const CustomerCreateSchema = z.object({
  name: z.string().min(1).describe("Customer full name"),
  phone: z.string().optional().describe("Phone number if explicitly provided"),
  address: z.string().optional().describe("Delivery address if explicitly provided"),
  notes: z.string().optional().describe("Customer notes or preferences"),
});

export const CustomerUpdateSchema = z.object({
  customerNameOrId: z.string().min(1).describe("Existing customer ID, exact name, or phone"),
  name: z.string().trim().min(1).optional().describe("Updated customer name"),
  phone: z.string().trim().min(4).max(30).nullable().optional().describe("Updated phone number"),
  email: z.string().trim().email().nullable().optional().describe("Updated email"),
  address: z.string().trim().nullable().optional().describe("Updated billing/delivery address"),
  shipping_address: z.string().trim().nullable().optional().describe("Updated shipping address"),
  business_name: z.string().trim().nullable().optional().describe("Updated business name"),
  gstin: z.string().trim().nullable().optional().describe("Updated GSTIN"),
  customer_type: z.string().trim().min(1).optional().describe("Customer type"),
  notes: z.string().trim().nullable().optional().describe("Updated customer notes"),
});

export const ProductSearchSchema = z.object({
  query: z.string().min(1).describe("Product name or SKU to search"),
});

export const ProductCreateSchema = z.object({
  name: z.string().min(1),
  unit: z.string().default("kg"),
  price: z.number().nonnegative(),
  stockQty: z.number().nonnegative().default(0),
  lowStockThreshold: z.number().nonnegative().default(5),
});

export const ProductUpdateSchema = z.object({
  productNameOrId: z.string().min(1).describe("Product ID or exact/partial name"),
  price: z.number().nonnegative().optional(),
  addStock: z.number().optional().describe("Positive to add stock, negative to reduce"),
  notes: z.string().optional(),
});

export const OrderCreateSchema = z.object({
  customerNameOrId: z.string().min(1).describe("Customer ID or name"),
  createCustomerIfMissing: z.boolean().default(true),
  items: z
    .array(
      z.object({
        productNameOrId: z.string().min(1),
        quantity: z.number().positive(),
      })
    )
    .min(1),
  paymentAmount: z.number().nonnegative().default(0),
  paymentMethod: z.enum(["cash", "upi", "bank_transfer", "card", "other"]).default("cash"),
  deliveryDate: z.string().optional().describe("YYYY-MM-DD"),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export const OrderRepeatSchema = z.object({
  customerNameOrId: z.string().min(1),
  additionalItems: z
    .array(
      z.object({
        productNameOrId: z.string().min(1),
        quantity: z.number().positive(),
      })
    )
    .default([]),
  confirmExecute: z
    .boolean()
    .default(false)
    .describe("Set true only when the owner explicitly confirms placing the reconstructed repeat order"),
  paymentAmount: z.number().nonnegative().default(0),
  paymentMethod: z.enum(["cash", "upi", "bank_transfer", "card", "other"]).default("cash"),
  idempotencyKey: z.string().optional(),
});

export const PaymentRecordSchema = z.object({
  customerNameOrId: z.string().min(1),
  amount: z.number().positive(),
  method: z.enum(["cash", "upi", "bank_transfer", "card", "other"]).default("cash"),
  notes: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export const PaymentCorrectSchema = z.object({
  customerNameOrId: z.string().min(1),
  paymentId: z.string().optional(),
  newAmount: z.number().nonnegative(),
  reason: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export const ExpenseCreateSchema = z.object({
  category: z.string().default("general"),
  description: z.string().min(1),
  amount: z.number().positive(),
  paymentMethod: z.string().default("cash"),
  idempotencyKey: z.string().optional(),
});

export const ReminderDraftSchema = z.object({
  customerNameOrId: z.string().min(1),
  tone: z.enum(["polite", "firm", "friendly"]).default("polite"),
});

export const OrderCorrectSchema = z.object({
  customerNameOrId: z.string().min(1),
  orderNumberOrId: z.string().optional(),
  productNameOrId: z.string().min(1),
  newQuantity: z.number().nonnegative().describe("Corrected quantity, or 0 to remove this item from a multi-item order"),
  reason: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

export const ReturnCreateSchema = z.object({
  customerNameOrId: z.string().min(1),
  invoiceNumberOrId: z.string().optional(),
  productNameOrId: z.string().min(1),
  quantity: z.number().positive(),
  refundMode: z.enum(["credit_ledger", "cash_refund", "advance"]).default("credit_ledger"),
  reason: z.string().optional(),
  idempotencyKey: z.string().optional(),
});

async function resolveCustomer(shopId: string, nameOrId: string) {
  const all = await listCustomers(shopId);
  const byId = all.find((c) => c.id === nameOrId);
  if (byId) return { match: byId, ambiguous: [] as typeof all };

  const q = nameOrId.trim().toLowerCase();
  const exact = all.filter((c) => c.name.toLowerCase() === q);
  if (exact.length === 1) return { match: exact[0], ambiguous: [] };

  const partial = all.filter((c) => c.name.toLowerCase().includes(q));
  if (partial.length === 1) return { match: partial[0], ambiguous: [] };
  if (partial.length > 1) return { match: null, ambiguous: partial };

  return { match: null, ambiguous: [] };
}

async function resolveProduct(shopId: string, nameOrId: string) {
  const all = await listProducts(shopId);
  const byId = all.find((p) => p.id === nameOrId);
  if (byId) return { match: byId, ambiguous: [] as typeof all };

  const q = nameOrId.trim().toLowerCase();
  const exact = all.filter((p) => p.name.toLowerCase() === q);
  if (exact.length === 1) return { match: exact[0], ambiguous: [] };

  const partial = all.filter((p) => p.name.toLowerCase().includes(q));
  if (partial.length === 1) return { match: partial[0], ambiguous: [] };
  if (partial.length > 1) return { match: null, ambiguous: partial };

  return { match: null, ambiguous: [] };
}

export async function execCustomerSearch(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const args = CustomerSearchSchema.parse(rawArgs);
  const matches = await listCustomers(ctx.shop.id, args.query);
  return {
    tool: "customer.search",
    status: "success",
    summary: `Found ${matches.length} customer(s) matching "${args.query}"`,
    data: { customers: matches },
  };
}

export async function execCustomerCreate(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "customer.create", ["owner", "manager", "staff"]);
  if (roleDeny) return roleDeny;
  const args = CustomerCreateSchema.parse(rawArgs);
  const customer = await createCustomer(ctx.shop.id, args);
  await logActivity(ctx.shop.id, {
    actorUserId: ctx.userId,
    actionType: "customer.create",
    entityType: "customer",
    entityId: customer.id,
    summary: `Created customer ${customer.name}`,
  });
  return {
    tool: "customer.create",
    status: "success",
    summary: `Customer "${customer.name}" is ready.`,
    data: { customer },
  };
}

export async function execCustomerUpdate(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "customer.update", ["owner", "manager", "staff"]);
  if (roleDeny) return roleDeny;
  const args = CustomerUpdateSchema.parse(rawArgs);
  const patch: Parameters<typeof updateCustomerDetails>[2] = {};
  if (args.name !== undefined) patch.name = args.name;
  if (args.phone !== undefined) patch.phone = args.phone;
  if (args.email !== undefined) patch.email = args.email;
  if (args.address !== undefined) patch.address = args.address;
  if (args.shipping_address !== undefined) patch.shipping_address = args.shipping_address;
  if (args.business_name !== undefined) patch.business_name = args.business_name;
  if (args.gstin !== undefined) patch.gstin = args.gstin;
  if (args.customer_type !== undefined) patch.customer_type = args.customer_type;
  if (args.notes !== undefined) patch.notes = args.notes;

  if (Object.keys(patch).length === 0) {
    return {
      tool: "customer.update",
      status: "needs_clarification",
      summary: "Please specify which customer fields (such as name, phone, or address) should be updated.",
    };
  }

  const resolved = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  if (resolved.ambiguous.length > 1) {
    return {
      tool: "customer.update",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.customerNameOrId}": ${resolved.ambiguous.map((c) => c.name).join(", ")}. Which customer would you like to update?`,
      data: { candidates: resolved.ambiguous },
    };
  }
  if (!resolved.match) {
    return {
      tool: "customer.update",
      status: "error",
      summary: `Customer "${args.customerNameOrId}" was not found in your shop.`,
    };
  }

  const allCustomers = await listCustomers(ctx.shop.id);
  const authCheck = validateCustomerUpdateAuthorization({
    userMessage: ctx.userMessage,
    customer: resolved.match,
    allCustomers,
    patch: patch as Record<string, unknown>,
    priorMessages: ctx.priorMessages,
  });
  if (!authCheck.ok) {
    return {
      tool: "customer.update",
      status: "needs_clarification",
      summary: authCheck.reason || "Customer update requires explicit confirmation in the current message.",
    };
  }

  if (patch.name) {
    const targetNameLower = patch.name.trim().toLowerCase();
    const duplicate = allCustomers.find(
      (c) => c.id !== resolved.match!.id && c.name.trim().toLowerCase() === targetNameLower
    );
    if (duplicate) {
      return {
        tool: "customer.update",
        status: "needs_clarification",
        summary: `Another customer named "${duplicate.name}" already exists. Please specify a distinct name or update the existing profile directly.`,
        data: { candidates: [resolved.match, duplicate] },
      };
    }
  }

  const previousName = resolved.match.name;
  const updated = await updateCustomerDetails(ctx.shop.id, resolved.match.id, patch);
  await logActivity(ctx.shop.id, {
    actorUserId: ctx.userId,
    actionType: "customer.update",
    entityType: "customer",
    entityId: updated.id,
    summary: patch.name && previousName !== updated.name
      ? `Renamed customer ${previousName} to ${updated.name}`
      : `Updated customer ${updated.name}`,
    metadata: patch.name ? { oldName: previousName, newName: updated.name } : undefined,
  });

  const changedFields = Object.keys(patch).join(", ");
  return {
    tool: "customer.update",
    status: "success",
    summary: `Updated ${updated.name} (${changedFields}).`,
    data: { customer: updated, ...(patch.name ? { oldName: previousName } : {}) },
  };
}

export async function execProductSearch(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const args = ProductSearchSchema.parse(rawArgs);
  const products = await listProducts(ctx.shop.id, args.query);
  return {
    tool: "product.search",
    status: "success",
    summary: `Found ${products.length} product(s) matching "${args.query}"`,
    data: { products },
  };
}

export async function execProductCreate(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "product.create", ["owner", "manager"]);
  if (roleDeny) return roleDeny;
  const args = ProductCreateSchema.parse(rawArgs);
  const product = await createProduct(ctx.shop.id, args);
  await logActivity(ctx.shop.id, {
    actorUserId: ctx.userId,
    actionType: "product.create",
    entityType: "product",
    entityId: product.id,
    summary: `Added product ${product.name} at ₹${product.price}/${product.unit} (stock: ${product.stock_qty})`,
  });
  return {
    tool: "product.create",
    status: "success",
    summary: `Added ${product.name} at ₹${product.price}/${product.unit} with ${product.stock_qty} ${product.unit} in stock.`,
    data: { product },
  };
}

export async function execProductUpdate(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "product.update", ["owner", "manager"]);
  if (roleDeny) return roleDeny;
  const args = ProductUpdateSchema.parse(rawArgs);
  const authCheck = validateProductUpdateAuthorization({ userMessage: ctx.userMessage });
  if (!authCheck.ok) {
    return {
      tool: "product.update",
      status: "error",
      summary: authCheck.reason || "Standalone stock update blocked for order/return context.",
    };
  }
  const resolved = await resolveProduct(ctx.shop.id, args.productNameOrId);
  if (resolved.ambiguous.length > 1) {
    return {
      tool: "product.update",
      status: "needs_clarification",
      summary: `Multiple products matched "${args.productNameOrId}": ${resolved.ambiguous.map((p) => p.name).join(", ")}. Please clarify which one.`,
      data: { candidates: resolved.ambiguous },
    };
  }
  if (!resolved.match) {
    return {
      tool: "product.update",
      status: "error",
      summary: `Product "${args.productNameOrId}" was not found in your catalogue.`,
    };
  }

  const product = resolved.match;
  const version = JSON.stringify([product.id, product.name, product.unit, product.price, product.stock_qty]);
  if (ctx.requireConfirmation) {
    if (args.price !== undefined && !/(?:catalog(?:ue)?|permanent|selling price|price list|স্থায়ী|ক্যাটালগ|বিক্রয়মূল্য|स्थायी|कैटलॉग|बिक्री मूल्य)/iu.test(ctx.userMessage || "")) {
      return { tool: "product.update", status: "needs_clarification",
        summary: "Is this a one-time sale price or a permanent catalogue change? No price was changed." };
    }
    return { tool: "product.update", status: "needs_confirmation",
      summary: `Change the catalogue for all future sales of ${product.name}? Price ₹${product.price} → ₹${args.price ?? product.price}/${product.unit}. Stock ${product.stock_qty} → ${Number(product.stock_qty) + (args.addStock ?? 0)} ${product.unit}.`,
      data: { validatedArgs: { ...args, productNameOrId: product.id, version } } };
  }
  if (ctx.approvedProduct !== undefined && version !== ctx.approvedProduct) {
    return { tool: "product.update", status: "needs_clarification", summary: "Product changed. Request a new preview." };
  }
  const updated = await updateProduct(ctx.shop.id, resolved.match.id, {
    approvedVersion: ctx.approvedProduct,
    price: args.price,
    addStock: args.addStock,
    notes: args.notes,
  });

  await logActivity(ctx.shop.id, {
    actorUserId: ctx.userId,
    actionType: "product.update",
    entityType: "product",
    entityId: updated.id,
    summary: `Updated ${updated.name}: price ₹${updated.price}/${updated.unit}, stock ${updated.stock_qty} ${updated.unit}`,
  });

  return {
    tool: "product.update",
    status: "success",
    summary: `Updated ${updated.name}: ₹${updated.price}/${updated.unit}, stock now ${updated.stock_qty} ${updated.unit}.`,
    data: { product: updated },
  };
}

export async function execOrderCreate(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "order.create", ["owner", "manager", "staff"]);
  if (roleDeny) return roleDeny;
  const args = OrderCreateSchema.parse(rawArgs);

  const resolvedCust = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  const customer = resolvedCust.match;
  const ambiguous = resolvedCust.ambiguous;
  if (ambiguous.length > 1) {
    return {
      tool: "order.create",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.customerNameOrId}": ${ambiguous.map((c) => c.name).join(", ")}. Which customer is this order for?`,
      data: { candidates: ambiguous },
    };
  }
  if (!customer && !args.createCustomerIfMissing) {
    return {
      tool: "order.create",
      status: "needs_clarification",
      summary: `Customer "${args.customerNameOrId}" does not exist yet. Should I create a new customer profile?`,
    };
  }

  const resolvedItems: Array<{
    productId: string;
    quantity: number;
    name: string;
    unit: string;
    unitPrice: number;
    stockQty: number;
    lineTotal: number;
  }> = [];
  for (const item of args.items) {
    const prodRes = await resolveProduct(ctx.shop.id, item.productNameOrId);
    if (prodRes.ambiguous.length > 1) {
      return {
        tool: "order.create",
        status: "needs_clarification",
        summary: `Multiple products match "${item.productNameOrId}": ${prodRes.ambiguous.map((p) => p.name).join(", ")}. Please specify.`,
        data: { candidates: prodRes.ambiguous },
      };
    }
    if (!prodRes.match) {
      return {
        tool: "order.create",
        status: "error",
        summary: `Product "${item.productNameOrId}" was not found in your catalogue. Add the product first before creating the order.`,
      };
    }
    resolvedItems.push({
      productId: prodRes.match.id,
      quantity: item.quantity,
      name: prodRes.match.name,
      unit: prodRes.match.unit,
      unitPrice: prodRes.match.price,
      stockQty: prodRes.match.stock_qty,
      lineTotal: Number((item.quantity * prodRes.match.price).toFixed(2)),
    });
  }

  const allCustomers = await listCustomers(ctx.shop.id);
  const authTarget = customer ?? {
    id: "pending-new-customer",
    name: args.customerNameOrId,
    phone: null,
  };
  const orderAuth = validateOrderAuthorization({
    userMessage: ctx.userMessage,
    customer: authTarget,
    allCustomers,
    items: resolvedItems.map((i) => ({ productName: i.name, quantity: i.quantity })),
    priorMessages: ctx.priorMessages,
  });
  if (!orderAuth.ok) {
    return {
      tool: "order.create",
      status: "needs_clarification",
      summary: orderAuth.reason || "Order requires explicit customer, product, quantity, and intent confirmation.",
    };
  }
  if (args.paymentAmount > 0) {
    const payAuth = validatePaymentAuthorization({
      userMessage: ctx.userMessage,
      customer: authTarget,
      allCustomers,
      amount: args.paymentAmount,
      priorMessages: ctx.priorMessages,
    });
    if (!payAuth.ok) {
      return {
        tool: "order.create",
        status: "needs_clarification",
        summary: payAuth.reason || "Payment amount in order requires explicit confirmation.",
      };
    }
  }

  if (!customer) {
    const q = args.customerNameOrId.trim().toLowerCase();
    // Check if the name refers to a customer that was recently renamed in this conversation
    const renamedMatch = (ctx.priorMessages || [])
      .flatMap((m) => (Array.isArray(m.action_results) ? m.action_results : []))
      .find((act) => {
        const d = (act as { tool?: string; data?: { oldName?: string; customer?: { name?: string } } })?.data;
        return (
          (act as { tool?: string })?.tool === "customer.update" &&
          typeof d?.oldName === "string" &&
          d.oldName.trim().toLowerCase() === q
        );
      }) as { data?: { oldName?: string; customer?: { name?: string } } } | undefined;

    if (renamedMatch?.data?.customer?.name) {
      return {
        tool: "order.create",
        status: "needs_clarification",
        summary: `"${args.customerNameOrId}" was renamed to "${renamedMatch.data.customer.name}". Did you mean ${renamedMatch.data.customer.name}, or should I create a new customer profile?`,
      };
    }

    const similar = allCustomers.filter(
      (c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase())
    );
    if (similar.length > 0) {
      return {
        tool: "order.create",
        status: "needs_clarification",
        summary: `Did you mean existing customer ${similar.map((c) => c.name).join(" / ")}, or should I create a new customer "${args.customerNameOrId}"?`,
        data: { candidates: similar },
      };
    }
  }

  const quote = JSON.stringify([customer?.id ?? null, customer?.name ?? args.customerNameOrId,
    resolvedItems.map(i => [i.productId, i.name, i.unit, i.quantity, i.unitPrice]),
    args.paymentAmount, args.paymentMethod]);
  if (ctx.approvedOrder !== undefined && ctx.approvedOrder !== quote) {
    return { tool: "order.create", status: "needs_clarification", data: { changed: true },
      summary: "Order details or prices changed. Please request a fresh preview." };
  }
  if (ctx.requireConfirmation) {
    const insufficient = resolvedItems.find((i) => i.stockQty < i.quantity);
    if (insufficient) {
      return {
        tool: "order.create",
        status: "error",
        data: { insufficientStock: true, productName: insufficient.name, unit: insufficient.unit, available: insufficient.stockQty, requested: insufficient.quantity },
        summary: `Insufficient stock for ${insufficient.name}: available ${insufficient.stockQty} ${insufficient.unit}, requested ${insufficient.quantity}.`,
      };
    }
    const draftTotal = Number(resolvedItems.reduce((s, i) => s + i.lineTotal, 0).toFixed(2));
    const customerLabel = customer?.name || args.customerNameOrId.trim();
    const itemsLabel = resolvedItems
      .map((i) => `${i.quantity} ${i.unit} ${i.name} (₹${i.lineTotal})`)
      .join(", ");
    const payLabel =
      args.paymentAmount > 0
        ? ` Immediate payment: ₹${args.paymentAmount} (${args.paymentMethod}).`
        : "";
    return {
      tool: "order.create",
      status: "needs_confirmation",
      summary: `Proposed order for ${customerLabel}: ${itemsLabel}. Estimated subtotal: ₹${draftTotal}.${payLabel} Confirm to create order?`,
      data: {
        actionName: "order.create",
        customerId: customer?.id,
        customerName: customerLabel,
        currentOutstanding: customer?.outstanding_balance ?? 0,
        items: resolvedItems,
        draftTotal,
        paymentAmount: args.paymentAmount,
        paymentMethod: args.paymentMethod,
        validatedArgs: {
          customerNameOrId: customer?.id || args.customerNameOrId.trim(),
          quote,
          createCustomerIfMissing: !customer,
          items: resolvedItems.map((i) => ({ productNameOrId: i.productId, quantity: i.quantity })),
          paymentAmount: args.paymentAmount,
          paymentMethod: args.paymentMethod,
          deliveryDate: args.deliveryDate,
          notes: args.notes,
        },
      },
    };
  }

  try {
    await ensureActiveLease(ctx);
    const orderIdemKey = deriveMessageScopedKey(ctx, "order.create", args.idempotencyKey);
    if (!orderIdemKey) {
      return {
        tool: "order.create",
        status: "error",
        summary: "A persistent messageId or explicit idempotencyKey is required for atomic order creation.",
      };
    }
    const txResult = await createOrderTransaction({
      shopId: ctx.shop.id,
      customerId: customer?.id,
      newCustomerName: customer ? undefined : args.customerNameOrId.trim(),
      items: resolvedItems.map((i) => ({ productId: i.productId, quantity: i.quantity,
        expected: { price: i.unitPrice, unit: i.unit, name: i.name } })),
      paymentAmount: args.paymentAmount,
      paymentMethod: args.paymentMethod,
      deliveryDate: args.deliveryDate,
      notes: args.notes,
      source: "chat",
      idempotencyKey: orderIdemKey,
    });

    const effectiveCustomerId = txResult.customerId || customer?.id || "";
    const effectiveCustomerName = customer?.name || args.customerNameOrId.trim();

    let memSaved = false;
    if (!txResult.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "order.create",
        entityType: "order",
        entityId: txResult.orderId,
        summary: `Order ${txResult.orderNumber} for ${effectiveCustomerName}: ₹${txResult.totalAmount} (paid ₹${txResult.paidAmount}, due ₹${txResult.customerOutstanding})`,
        metadata: txResult as unknown as Record<string, unknown>,
      });

      const itemListText = txResult.items
        .map((i) => `${i.quantity} ${i.unit} ${i.productName} (₹${i.lineTotal})`)
        .join(", ");

      const memSave = await saveCustomerMemory({
        shopId: ctx.shop.id,
        spaceId: ctx.shop.geniffy_space_id,
        customerId: effectiveCustomerId,
        customerName: effectiveCustomerName,
        entityType: "order",
        entityId: txResult.orderId,
        summary: `Order ${txResult.orderNumber} on ${new Date().toISOString().slice(0, 10)}: ${itemListText}. Total ₹${txResult.totalAmount}, Paid ₹${txResult.paidAmount}, Outstanding ₹${txResult.customerOutstanding}.`,
      });
      memSaved = memSave.saved;
      if (memSaved) ctx.onMemorySaved?.();
    }

    return {
      tool: "order.create",
      status: "success",
      summary: `Order ${txResult.orderNumber} & Invoice ${txResult.invoiceNumber} created for ${effectiveCustomerName}. Total ₹${txResult.totalAmount}, Paid ₹${txResult.paidAmount}. Customer outstanding: ₹${txResult.customerOutstanding}.`,
      data: { ...txResult, customerId: effectiveCustomerId, customerName: effectiveCustomerName, geniffySaved: memSaved },
    };
  } catch (err) {
    if (err instanceof DhandlyError) {
      return { tool: "order.create", status: "error", summary: err.message };
    }
    throw err;
  }
}

export async function execOrderRepeat(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "order.repeat", ["owner", "manager", "staff"]);
  if (roleDeny) return roleDeny;
  const args = OrderRepeatSchema.parse(rawArgs);
  const { match: customer, ambiguous } = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  if (ambiguous.length > 1) {
    return {
      tool: "order.repeat",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.customerNameOrId}": ${ambiguous.map((c) => c.name).join(", ")}.`,
    };
  }
  if (!customer) {
    return {
      tool: "order.repeat",
      status: "error",
      summary: `Customer "${args.customerNameOrId}" not found.`,
    };
  }

  // 1. Retrieve scoped Geniffy memory for this customer
  const memory = await retrieveScopedMemory({
    shopId: ctx.shop.id,
    spaceId: ctx.shop.geniffy_space_id,
    customerId: customer.id,
    customerName: customer.name,
    query: `previous order items for ${customer.name}`,
  });

  // 2. Retrieve authoritative last order from PostgreSQL
  const pastOrders = await listOrders(ctx.shop.id, customer.id);
  const request = cancelledRepeatRequest(ctx.userMessage || "", ctx.priorMessages);
  const reference = request?.match(/\bORD-[\w-]+/i)?.[0];
  const candidates = pastOrders.filter(o =>
    o.status !== "draft" && (o.status === "cancelled") === Boolean(request) &&
    (!reference || o.order_number.toLowerCase() === reference.toLowerCase())
  );
  if (request && candidates.length > 1 && !ctx.repeatSnapshot) {
    return { tool: "order.repeat", status: "needs_clarification",
      data: { customerId: customer.id, cancelledOrders: candidates.map(o => o.order_number) },
      summary: `Which cancelled order should I repeat? ${candidates.map(o => o.order_number).join(", ")}` };
  }
  const lastOrder = ctx.repeatSnapshot
    ? candidates.find(o => o.id === ctx.repeatSnapshot?.orderId)
    : candidates[0];
  if (!lastOrder?.items?.length) {
    return {
      tool: "order.repeat",
      status: "error",
      summary: request ? `No matching cancelled order found for ${customer.name}.`
        : `No previous order found for ${customer.name} to repeat.`,
      data: { memoryBriefing: memory.briefingText, noCancelledOrder: Boolean(request) },
    };
  }

  // Merge last order items + additional items, verifying current DB price & stock
  const itemQtyMap = new Map<string, number>();
  for (const item of lastOrder.items) {
    itemQtyMap.set(item.product_id, (itemQtyMap.get(item.product_id) || 0) + item.quantity);
  }

  for (const add of args.additionalItems) {
    const prodRes = await resolveProduct(ctx.shop.id, add.productNameOrId);
    if (!prodRes.match) {
      return {
        tool: "order.repeat",
        status: "error",
        summary: `Additional product "${add.productNameOrId}" not found in catalogue.`,
      };
    }
    itemQtyMap.set(prodRes.match.id, (itemQtyMap.get(prodRes.match.id) || 0) + add.quantity);
  }

  const allProducts = await listProducts(ctx.shop.id);
  const prodMap = new Map(allProducts.map((p) => [p.id, p]));
  const draftItems: Array<{
    productId: string;
    productName: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    availableStock: number;
  }> = [];

  for (const [productId, quantity] of itemQtyMap.entries()) {
    const prod = prodMap.get(productId);
    if (!prod?.is_active || prod.stock_qty < quantity) {
      return { tool: "order.repeat", status: "error",
        data: prod?.is_active ? { insufficientStock: true, productName: prod.name, unit: prod.unit, available: prod.stock_qty, requested: quantity } : {},
        summary: prod?.is_active
        ? `Insufficient stock for ${prod.name}: available ${prod.stock_qty} ${prod.unit}, requested ${quantity}.`
        : "An original product is no longer available. Please review the order." };
    }
    draftItems.push({
      productId: prod.id,
      productName: prod.name,
      unit: prod.unit,
      quantity,
      unitPrice: prod.price,
      lineTotal: Number((quantity * prod.price).toFixed(2)),
      availableStock: prod.stock_qty,
    });
  }

  const draftTotal = Number(draftItems.reduce((s, i) => s + i.lineTotal, 0).toFixed(2));

  const fingerprint = createHash("sha256").update(JSON.stringify(
    draftItems.map(i => [i.productId, i.productName, i.unit, i.quantity, i.unitPrice])
      .sort(([a], [b]) => String(a).localeCompare(String(b)))
  )).digest("hex");
  if (ctx.repeatSnapshot && ctx.repeatSnapshot.fingerprint !== fingerprint) {
    return { tool: "order.repeat", status: "needs_clarification",
      data: { changed: true },
      summary: "Order details or prices changed. Please request a fresh preview." };
  }
  if (!args.confirmExecute || ctx.requireConfirmation) {
    return {
      tool: "order.repeat",
      status: "needs_confirmation",
      summary: `Reconstructed repeat order for ${customer.name} (based on ${lastOrder.order_number}): ${draftItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(", ")}. Total ₹${draftTotal}. Immediate payment: ₹${args.paymentAmount} (${args.paymentMethod}). Current outstanding: ₹${customer.outstanding_balance}.`,
      data: {
        customerId: customer.id,
        customerName: customer.name,
        previousOrderNumber: lastOrder.order_number,
        repeatSnapshot: { orderId: lastOrder.id, fingerprint },
        additionalItems: args.additionalItems,
        paymentAmount: args.paymentAmount,
        paymentMethod: args.paymentMethod,
        items: draftItems,
        draftTotal,
        currentOutstanding: customer.outstanding_balance,
        geniffyUsed: memory.used,
        geniffyBriefing: memory.briefingText,
      },
    };
  }

  await ensureActiveLease(ctx);
  const repeatIdemKey = deriveMessageScopedKey(ctx, "order.repeat", args.idempotencyKey);
  if (!repeatIdemKey) {
    return {
      tool: "order.repeat",
      status: "error",
      summary: "A persistent confirmationToken or idempotencyKey is required for atomic repeat-order confirmation.",
    };
  }

  const txResult = await createOrderTransaction({
    shopId: ctx.shop.id,
    customerId: customer.id,
    items: draftItems.map((i) => ({ productId: i.productId, quantity: i.quantity,
        expected: { price: i.unitPrice, unit: i.unit, name: i.productName } })),
    paymentAmount: args.paymentAmount,
    paymentMethod: args.paymentMethod,
    source: "repeat",
    notes: `Repeat of ${lastOrder.order_number}`,
    idempotencyKey: repeatIdemKey,
  });

  if (!txResult.idempotentReplay) {
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "order.repeat",
      entityType: "order",
      entityId: txResult.orderId,
      summary: `Repeated order for ${customer.name} (${txResult.orderNumber}): ₹${txResult.totalAmount}`,
    });

    const memSave = await saveCustomerMemory({
      shopId: ctx.shop.id,
      spaceId: ctx.shop.geniffy_space_id,
      customerId: customer.id,
      customerName: customer.name,
      entityType: "order",
      entityId: txResult.orderId,
      summary: `Repeat order ${txResult.orderNumber}: ${draftItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(", ")}. Total ₹${txResult.totalAmount}, Paid ₹${txResult.paidAmount}, Outstanding ₹${txResult.customerOutstanding}.`,
    });
    if (memSave.saved) ctx.onMemorySaved?.();
  }

  return {
    tool: "order.repeat",
    status: "success",
    summary: `Repeat order ${txResult.orderNumber} created for ${customer.name}. Total ₹${txResult.totalAmount}. Updated outstanding balance: ₹${txResult.customerOutstanding}.`,
    data: { ...txResult, customerName: customer.name },
  };
}

export async function execPaymentRecord(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "payment.record", ["owner", "manager", "staff"]);
  if (roleDeny) return roleDeny;
  const args = PaymentRecordSchema.parse(rawArgs);
  const { match: customer, ambiguous } = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  if (ambiguous.length > 1) {
    return {
      tool: "payment.record",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.customerNameOrId}": ${ambiguous.map((c) => c.name).join(", ")}.`,
    };
  }
  if (!customer) {
    return {
      tool: "payment.record",
      status: "error",
      summary: `Customer "${args.customerNameOrId}" not found.`,
    };
  }

  const allCustomers = await listCustomers(ctx.shop.id);
  const payAuth = validatePaymentAuthorization({
    userMessage: ctx.userMessage,
    customer,
    allCustomers,
    amount: args.amount,
    priorMessages: ctx.priorMessages,
  });
  if (!payAuth.ok) {
    return {
      tool: "payment.record",
      status: "needs_clarification",
      summary: payAuth.reason || "Payment requires explicit customer, direction, and amount.",
    };
  }

  if (ctx.requireConfirmation) {
    return {
      tool: "payment.record",
      status: "needs_confirmation",
      summary: `Proposed payment: Record ₹${args.amount} (${args.method}) from ${customer.name} (current outstanding: ₹${customer.outstanding_balance}). Confirm to record payment?`,
      data: {
        actionName: "payment.record",
        customerId: customer.id,
        customerName: customer.name,
        amount: args.amount,
        method: args.method,
        currentOutstanding: customer.outstanding_balance,
        validatedArgs: {
          customerNameOrId: customer.id,
          amount: args.amount,
          method: args.method,
          notes: args.notes,
        },
      },
    };
  }

  const paymentIdemKey = deriveMessageScopedKey(ctx, "payment.record", args.idempotencyKey);
  if (!paymentIdemKey) {
    return {
      tool: "payment.record",
      status: "error",
      summary: "A persistent messageId or explicit idempotencyKey is required for atomic payment recording.",
    };
  }

  await ensureActiveLease(ctx);

  const res = await recordPayment({
    shopId: ctx.shop.id,
    customerId: customer.id,
    amount: args.amount,
    method: args.method,
    notes: args.notes,
    idempotencyKey: paymentIdemKey,
  });

  let correctedCount = 0;
  if (!res.idempotentReplay) {
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "payment.record",
      entityType: "payment",
      entityId: res.payment.id,
      summary: `Recorded ₹${res.payment.amount} (${res.payment.method}) from ${customer.name}. Remaining due: ₹${res.customerOutstanding}`,
    });

    const corr = await correctCustomerPaymentMemory({
      shopId: ctx.shop.id,
      spaceId: ctx.shop.geniffy_space_id,
      customerId: customer.id,
      customerName: customer.name,
      updatedStatement: `Payment of ₹${res.payment.amount} (${res.payment.method}) recorded on ${new Date().toISOString().slice(0, 10)}. Remaining outstanding balance is now ₹${res.customerOutstanding}.`,
    });
    correctedCount = corr.correctedCount;
    if (corr.correctedCount > 0) ctx.onMemoryCorrected?.();
    if (corr.savedNew) ctx.onMemorySaved?.();
  }

  return {
    tool: "payment.record",
    status: "success",
    summary: `Recorded ₹${res.payment.amount} from ${customer.name}. Remaining outstanding balance: ₹${res.customerOutstanding}.`,
    data: {
      payment: res.payment,
      customerName: customer.name,
      customerOutstanding: res.customerOutstanding,
      geniffyCorrected: correctedCount,
    },
  };
}

export async function execPaymentCorrect(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "payment.correct", ["owner", "manager"]);
  if (roleDeny) return roleDeny;
  const args = PaymentCorrectSchema.parse(rawArgs);
  const { match: customer, ambiguous } = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  if (ambiguous.length > 1) {
    return {
      tool: "payment.correct",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.customerNameOrId}": ${ambiguous.map((c) => c.name).join(", ")}. Which customer's payment should be corrected?`,
      data: { candidates: ambiguous },
    };
  }
  if (!customer) {
    return {
      tool: "payment.correct",
      status: "error",
      summary: `Customer "${args.customerNameOrId}" not found.`,
    };
  }

  const allCustomers = await listCustomers(ctx.shop.id);
  const authCheck = validatePaymentCorrectionAuthorization({
    userMessage: ctx.userMessage,
    customer,
    allCustomers,
    newAmount: args.newAmount,
    priorMessages: ctx.priorMessages,
  });
  if (!authCheck.ok) {
    return {
      tool: "payment.correct",
      status: "needs_clarification",
      summary: authCheck.reason || "Payment correction requires explicit customer and corrected amount.",
    };
  }

  const allCustPayments = (await listPayments(ctx.shop.id)).filter(
    (p) => p.customer_id === customer.id
  );
  const originalPayments = allCustPayments
    .filter((p) => !p.is_reversal && !p.reversed_payment_id)
    .map((orig) => {
      const priorAdj = allCustPayments
        .filter(
          (adj) =>
            adj.id !== orig.id &&
            (adj.reversed_payment_id === orig.id || adj.reference === orig.id)
        )
        .reduce((s, adj) => s + (adj.is_reversal ? -adj.amount : adj.amount), 0);
      const effectiveAmount = Number((orig.amount + priorAdj).toFixed(2));
      return { orig, effectiveAmount };
    });

  let targetEntry = args.paymentId
    ? originalPayments.find((entry) => entry.orig.id === args.paymentId)
    : undefined;

  if (!targetEntry) {
    if (originalPayments.length === 0) {
      return {
        tool: "payment.correct",
        status: "error",
        summary: `No recorded payments found for ${customer.name} to correct.`,
      };
    }
    const activeEntries = originalPayments.filter((e) => e.effectiveAmount > 0);
    const pool = activeEntries.length > 0 ? activeEntries : originalPayments;
    if (pool.length > 1) {
      // If the user mentioned the old/effective amount in their message, try to disambiguate uniquely
      const msg = ctx.userMessage || "";
      const matchingByOld = pool.filter(
        (e) =>
          new RegExp(`\\b${Math.round(e.effectiveAmount)}\\b`).test(msg.replace(/,/g, "")) ||
          new RegExp(`\\b${Math.round(e.orig.amount)}\\b`).test(msg.replace(/,/g, ""))
      );
      if (matchingByOld.length === 1) {
        targetEntry = matchingByOld[0];
      } else {
        return {
          tool: "payment.correct",
          status: "needs_clarification",
          summary: `${customer.name} has ${pool.length} payments (${pool
            .slice(0, 5)
            .map((e) =>
              e.effectiveAmount !== e.orig.amount
                ? `₹${e.effectiveAmount} net of ₹${e.orig.amount} (${e.orig.method})`
                : `₹${e.effectiveAmount} (${e.orig.method})`
            )
            .join(", ")}). Which payment should be corrected to ₹${args.newAmount}?`,
          data: {
            candidates: pool.slice(0, 5).map((e) => ({
              ...e.orig,
              effective_amount: e.effectiveAmount,
            })),
          },
        };
      }
    } else {
      targetEntry = pool[0];
    }
  }

  if (!targetEntry) {
    return {
      tool: "payment.correct",
      status: "error",
      summary: `Target payment not found for ${customer.name}.`,
    };
  }
  const targetPayment = targetEntry.orig;

  if (ctx.requireConfirmation) {
    return {
      tool: "payment.correct",
      status: "needs_confirmation",
      summary: `Proposed payment correction for ${customer.name}: Adjust payment from ₹${targetEntry.effectiveAmount} to ₹${args.newAmount} (${targetPayment.method}). Confirm to apply audit-safe adjustment?`,
      data: {
        actionName: "payment.correct",
        customerId: customer.id,
        customerName: customer.name,
        paymentId: targetPayment.id,
        previousAmount: targetEntry.effectiveAmount,
        newAmount: args.newAmount,
        validatedArgs: {
          customerNameOrId: customer.id,
          paymentId: targetPayment.id,
          newAmount: args.newAmount,
          reason: args.reason,
        },
      },
    };
  }

  try {
    await ensureActiveLease(ctx);
    const idemKey = deriveMessageScopedKey(ctx, "payment.correct", args.idempotencyKey);
    if (!idemKey) {
      return {
        tool: "payment.correct",
        status: "error",
        summary: "A persistent messageId or explicit idempotencyKey is required for payment correction.",
      };
    }

    const res = await correctPaymentAmount({
      shopId: ctx.shop.id,
      customerId: customer.id,
      paymentId: targetPayment.id,
      newAmount: args.newAmount,
      reason: args.reason,
      idempotencyKey: idemKey,
    });

    if (!res.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "payment.correct",
        entityType: "payment",
        entityId: res.adjustmentPayment.id,
        summary: `Corrected payment for ${customer.name}: ₹${res.oldAmount} -> ₹${res.newAmount} (adjustment ${res.deltaAmount >= 0 ? `+₹${res.deltaAmount}` : `-₹${Math.abs(res.deltaAmount)}`}). Remaining due: ₹${res.customerOutstanding}.`,
      });
    }

    return {
      tool: "payment.correct",
      status: "success",
      summary: `Corrected payment for ${customer.name} from ₹${res.oldAmount} to ₹${res.newAmount}. Customer outstanding: ₹${res.customerOutstanding}, Advance: ₹${res.advanceBalance}.`,
      data: { ...res, customerId: customer.id, customerName: customer.name },
    };
  } catch (err) {
    if (err instanceof DhandlyError) {
      return { tool: "payment.correct", status: "error", summary: err.message };
    }
    throw err;
  }
}

export async function execExpenseCreate(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "expense.create", ["owner", "manager", "staff"]);
  if (roleDeny) return roleDeny;
  const args = ExpenseCreateSchema.parse(rawArgs);
  await ensureActiveLease(ctx);
  const expenseIdemKey = deriveMessageScopedKey(ctx, "expense.create", args.idempotencyKey);
  if (!expenseIdemKey) {
    return {
      tool: "expense.create",
      status: "error",
      summary: "A persistent messageId or explicit idempotencyKey is required for atomic expense recording.",
    };
  }
  const expense = await createExpense(ctx.shop.id, {
    ...args,
    idempotencyKey: expenseIdemKey,
  });
  if (!expense.idempotentReplay) {
    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "expense.create",
      entityType: "expense",
      entityId: expense.id,
      summary: `Recorded expense ₹${expense.amount} (${expense.category}): ${expense.description}`,
    });
  }
  return {
    tool: "expense.create",
    status: "success",
    summary: `Recorded expense of ₹${expense.amount} for ${expense.description}.`,
    data: { expense, idempotentReplay: Boolean(expense.idempotentReplay) },
  };
}

export async function execInventoryGet(ctx: ToolExecutionContext): Promise<ExecutedAction> {
  const products = await listProducts(ctx.shop.id);
  const lowStock = products.filter((p) => p.stock_qty <= p.low_stock_threshold);
  return {
    tool: "inventory.get",
    status: "success",
    summary: `${products.length} products in inventory (${lowStock.length} low-stock alerts).`,
    data: { products, lowStock },
  };
}

export async function execReportDues(ctx: ToolExecutionContext): Promise<ExecutedAction> {
  const summary = await getDashboardSummary(ctx.shop.id);
  return {
    tool: "report.dues",
    status: "success",
    summary: `${summary.customersWithDues.length} customer(s) owe a total of ₹${summary.kpis.totalOutstanding}.`,
    data: {
      totalOutstanding: summary.kpis.totalOutstanding,
      customersWithDues: summary.customersWithDues,
    },
  };
}

export async function execReportSales(ctx: ToolExecutionContext): Promise<ExecutedAction> {
  const summary = await getDashboardSummary(ctx.shop.id);
  return {
    tool: "report.sales",
    status: "success",
    summary: `Today's sales: ₹${summary.kpis.todaysSales} across ${summary.kpis.todaysOrderCount} order(s). Payments received today: ₹${summary.kpis.todaysPaymentsReceived}.`,
    data: { kpis: summary.kpis },
  };
}

export async function execReportDailyDeliveries(ctx: ToolExecutionContext): Promise<ExecutedAction> {
  const summary = await getDashboardSummary(ctx.shop.id);
  return {
    tool: "report.daily_deliveries",
    status: "success",
    summary: `${summary.todaysDeliveries.length} pending delivery/deliveries for today.`,
    data: { deliveries: summary.todaysDeliveries },
  };
}

export async function execReportDailyCollections(ctx: ToolExecutionContext): Promise<ExecutedAction> {
  const summary = await getDashboardSummary(ctx.shop.id);
  const collectionsTotal = Number(
    summary.todaysCollections.reduce((sum, item) => sum + item.outstandingBalance, 0).toFixed(2)
  );
  return {
    tool: "report.daily_collections",
    status: "success",
    summary: `${summary.todaysCollections.length} customer(s) on today's collection list totaling ₹${collectionsTotal}.`,
    data: {
      collections: summary.todaysCollections,
      totalCollectable: collectionsTotal,
      totalOutstanding: collectionsTotal,
    },
  };
}

export async function execReminderDraft(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const args = ReminderDraftSchema.parse(rawArgs);
  const { match: customer } = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  if (!customer) {
    return {
      tool: "reminder.draft",
      status: "error",
      summary: `Customer "${args.customerNameOrId}" not found.`,
    };
  }
  const due = customer.outstanding_balance;
  const draftMessage =
    due > 0
      ? `Namaste ${customer.name} ji, a gentle reminder from ${ctx.shop.name} regarding your pending khata balance of ₹${due}. Please let us know when we can expect the payment or if you'd like to place your next order. Thank you!`
      : `Namaste ${customer.name} ji, thank you for clearing your account with ${ctx.shop.name}. Your current balance is ₹0.`;

  const reminder = await createReminder(ctx.shop.id, {
    customerId: customer.id,
    amountDue: due,
    draftMessage,
  });

  return {
    tool: "reminder.draft",
    status: "success",
    summary: `Drafted payment reminder for ${customer.name} (₹${due} due).`,
    data: { reminder },
  };
}

export const CustomerLedgerQuerySchema = z.object({
  customerNameOrId: z.string().min(1),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
});

export async function execCustomerAdvanceGet(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const args = CustomerSearchSchema.parse(rawArgs);
  const resolved = await resolveCustomer(ctx.shop.id, args.query);
  if (resolved.ambiguous.length > 1) {
    return {
      tool: "customer.advance",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.query}": ${resolved.ambiguous.map((c) => c.name).join(", ")}. Please specify which customer.`,
      data: { candidates: resolved.ambiguous },
    };
  }
  if (!resolved.match) {
    return { tool: "customer.advance", status: "error", summary: `Customer "${args.query}" not found.` };
  }
  const all = await listCustomersWithAdvances(ctx.shop.id);
  const c = all.find((item) => item.id === resolved.match!.id && item.shop_id === ctx.shop.id);
  if (!c) {
    return { tool: "customer.advance", status: "error", summary: `Customer "${args.query}" not found.` };
  }
  return {
    tool: "customer.advance",
    status: "success",
    summary: `${c.name} has ₹${c.advance_balance ?? 0} advance credit and ₹${c.outstanding_balance} outstanding due.`,
    data: { customer: c },
  };
}

export async function execCustomerLedgerGet(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const args = CustomerLedgerQuerySchema.parse(rawArgs);
  const resolved = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  if (resolved.ambiguous.length > 1) {
    return {
      tool: "customer.ledger",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.customerNameOrId}": ${resolved.ambiguous.map((c) => c.name).join(", ")}. Please specify which customer.`,
      data: { candidates: resolved.ambiguous },
    };
  }
  if (!resolved.match) {
    return { tool: "customer.ledger", status: "error", summary: `Customer "${args.customerNameOrId}" not found.` };
  }
  const all = await listCustomersWithAdvances(ctx.shop.id);
  const c = all.find((item) => item.id === resolved.match!.id && item.shop_id === ctx.shop.id);
  if (!c) {
    return { tool: "customer.ledger", status: "error", summary: `Customer "${args.customerNameOrId}" not found.` };
  }
  const entries = await listCustomerLedger(ctx.shop.id, c.id, {
    fromDate: args.fromDate,
    toDate: args.toDate,
  });
  const orders = await listOrders(ctx.shop.id, c.id);
  return {
    tool: "customer.ledger",
    status: "success",
    summary: `${c.name}'s ledger has ${entries.length} entries and ${orders.length} order(s). Current due: ₹${c.outstanding_balance}, Advance: ₹${c.advance_balance ?? 0}.`,
    data: {
      customer: c,
      customerId: c.id,
      customerName: c.name,
      entries,
      orders: orders.map((o) => ({
        id: o.id,
        order_number: o.order_number,
        status: o.status,
        total_amount: o.total_amount,
        created_at: o.created_at,
        items: (o.items || []).map((it) => ({
          product_name: it.product_name,
          quantity: it.quantity,
          unit_price: it.unit_price,
          line_total: it.line_total,
        })),
      })),
    },
  };
}

export async function execSupplierDuesGet(ctx: ToolExecutionContext): Promise<ExecutedAction> {
  const suppliers = await listSuppliers(ctx.shop.id);
  const withDues = suppliers.filter((s) => (s.outstanding_balance ?? 0) > 0);
  const totalDue = withDues.reduce((s, x) => s + (x.outstanding_balance ?? 0), 0);
  return {
    tool: "supplier.dues",
    status: "success",
    summary: `${withDues.length} supplier(s) have pending payments totaling ₹${totalDue.toFixed(2)}.`,
    data: { suppliers: withDues, totalDue },
  };
}

export async function execInvoicePdfLink(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const args = z
    .object({ invoiceNumberOrCustomer: z.string().optional().default("") })
    .parse(rawArgs ?? {});
  const [invoicesRaw, orders, customers] = await Promise.all([
    listInvoices(ctx.shop.id),
    listOrders(ctx.shop.id),
    listCustomers(ctx.shop.id),
  ]);
  const invoices = [...invoicesRaw].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const rawQuery = args.invoiceNumberOrCustomer.trim();
  const q = rawQuery.toLowerCase();
  const isContextualRef =
    !q ||
    /^(this|this order|this invoice|current|current order|last|last order|latest|latest order|recent|recent order|same)$/i.test(
      q
    );

  let match = undefined as (typeof invoices)[number] | undefined;

  if (!isContextualRef) {
    const orderMatch = orders.find(
      (o) => o.order_number.toLowerCase() === q || o.id.toLowerCase() === q
    );
    match =
      invoices.find((i) => i.invoice_number.toLowerCase() === q || i.id.toLowerCase() === q) ||
      (orderMatch ? invoices.find((i) => i.order_id === orderMatch.id) : undefined) ||
      invoices.find((i) => (i.customer_name || "").toLowerCase().includes(q));
  }

  if (!match && isContextualRef) {
    const prior = [...(ctx.priorMessages || [])].reverse();
    for (const msg of prior) {
      const actions = Array.isArray(msg.action_results) ? msg.action_results : [];
      for (const act of [...actions].reverse()) {
        if (act.status !== "success") continue;
        const d = (act.data || {}) as Record<string, unknown>;
        if (typeof d.invoiceId === "string") {
          match = invoices.find((i) => i.id === d.invoiceId);
          if (match) break;
        }
        if (typeof d.invoiceNumber === "string") {
          match = invoices.find((i) => i.invoice_number === d.invoiceNumber);
          if (match) break;
        }
        if (typeof d.orderId === "string") {
          match = invoices.find((i) => i.order_id === d.orderId);
          if (match) break;
        }
        if (typeof d.customerId === "string") {
          match = invoices.find((i) => i.customer_id === d.customerId && i.status !== "cancelled");
          if (match) break;
        }
      }
      if (match) break;

      const invToken = msg.content.match(/\bINV-\d{8}-[a-z0-9]+\b/i)?.[0];
      if (invToken) {
        match = invoices.find((i) => i.invoice_number.toLowerCase() === invToken.toLowerCase());
        if (match) break;
      }
      const ordToken = msg.content.match(/\bORD-\d{8}-[a-z0-9]+\b/i)?.[0];
      if (ordToken) {
        const ord = orders.find((o) => o.order_number.toLowerCase() === ordToken.toLowerCase());
        if (ord) {
          match = invoices.find((i) => i.order_id === ord.id);
          if (match) break;
        }
      }
    }

    if (!match) {
      match = invoices.find((i) => i.status !== "cancelled") || invoices[0];
    }
  }

  if (!match) {
    return {
      tool: "invoice.pdf",
      status: "error",
      summary: rawQuery
        ? `No invoice found matching "${rawQuery}".`
        : "No invoice found yet for this shop.",
    };
  }
  const customer = customers.find((c) => c.id === match!.customer_id);
  return {
    tool: "invoice.pdf",
    status: "success",
    summary: `PDF ready for ${match.invoice_number} (${match.customer_name || "Customer"}, ₹${match.total_amount}): /api/invoices/${match.id}/pdf`,
    data: {
      invoiceId: match.id,
      invoiceNumber: match.invoice_number,
      orderId: match.order_id,
      customerId: match.customer_id,
      customerName: match.customer_name || customer?.name || "Customer",
      customerPhone: customer?.phone || "",
      totalAmount: match.total_amount,
      status: match.status,
      shopName: ctx.shop.name,
      pdfUrl: `/api/invoices/${match.id}/pdf`,
    },
  };
}

export async function execOrderCorrect(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "order.correct", ["owner", "manager"]);
  if (roleDeny) return roleDeny;
  const args = OrderCorrectSchema.parse(rawArgs);
  const { match: customer, ambiguous } = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  if (ambiguous.length > 1) {
    return {
      tool: "order.correct",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.customerNameOrId}": ${ambiguous.map((c) => c.name).join(", ")}. Which customer's order should be corrected?`,
      data: { candidates: ambiguous },
    };
  }
  if (!customer) {
    return {
      tool: "order.correct",
      status: "error",
      summary: `Customer "${args.customerNameOrId}" not found.`,
    };
  }

  const prodRes = await resolveProduct(ctx.shop.id, args.productNameOrId);
  if (prodRes.ambiguous.length > 1) {
    return {
      tool: "order.correct",
      status: "needs_clarification",
      summary: `Multiple products match "${args.productNameOrId}": ${prodRes.ambiguous.map((p) => p.name).join(", ")}.`,
    };
  }
  if (!prodRes.match) {
    return {
      tool: "order.correct",
      status: "error",
      summary: `Product "${args.productNameOrId}" not found in your catalogue.`,
    };
  }

  const allCustomers = await listCustomers(ctx.shop.id);
  const orders = await listOrders(ctx.shop.id, customer.id);
  const activeOrders = orders.filter((o) => o.status !== "cancelled");
  let targetOrder = args.orderNumberOrId
    ? activeOrders.find(
        (o) => o.id === args.orderNumberOrId || o.order_number.toLowerCase() === args.orderNumberOrId!.toLowerCase()
      )
    : undefined;

  if (!targetOrder) {
    const matchingOrders = activeOrders.filter((o) =>
      (o.items || []).some((it) => it.product_id === prodRes.match!.id)
    );
    if (matchingOrders.length > 1) {
      return {
        tool: "order.correct",
        status: "needs_clarification",
        summary: `${customer.name} has ${matchingOrders.length} orders containing ${prodRes.match.name} (${matchingOrders.map((o) => `${o.order_number} ₹${o.total_amount}`).join(", ")}). Which order number should I correct?`,
        data: { orders: matchingOrders.map((o) => ({ id: o.id, orderNumber: o.order_number, totalAmount: o.total_amount })) },
      };
    }
    targetOrder = matchingOrders[0];
  }

  const corrAuth = validateOrderCorrectionAuthorization({
    userMessage: ctx.userMessage,
    customer,
    allCustomers,
    productName: prodRes.match.name,
    newQuantity: args.newQuantity,
    priorMessages: ctx.priorMessages,
    allowProductFromSingleItemOrder: Boolean(targetOrder && (targetOrder.items || []).length === 1),
  });
  if (!corrAuth.ok) {
    return {
      tool: "order.correct",
      status: "needs_clarification",
      summary: corrAuth.reason || "Order correction requires explicit customer, product, quantity, and correction intent.",
    };
  }

  if (!targetOrder) {
    return {
      tool: "order.correct",
      status: "error",
      summary: `No active order found for ${customer.name} containing ${prodRes.match.name}.`,
    };
  }

  if (args.newQuantity === 0 && targetOrder && (targetOrder.items || []).length <= 1) {
    return {
      tool: "order.correct",
      status: "needs_clarification",
      summary: `${targetOrder.order_number} only contains ${prodRes.match.name}. To remove the only item, please confirm cancelling ${targetOrder.order_number} instead.`,
    };
  }

  if (ctx.requireConfirmation) {
    const oldItem = (targetOrder.items || []).find((it) => it.product_id === prodRes.match!.id);
    const oldQty = oldItem?.quantity ?? 0;
    return {
      tool: "order.correct",
      status: "needs_confirmation",
      summary: `Proposed order correction on ${targetOrder.order_number} for ${customer.name}: Change ${prodRes.match.name} quantity from ${oldQty} to ${args.newQuantity} ${prodRes.match.unit}. Confirm to update order, stock, and ledger?`,
      data: {
        actionName: "order.correct",
        customerId: customer.id,
        customerName: customer.name,
        orderId: targetOrder.id,
        orderNumber: targetOrder.order_number,
        productName: prodRes.match.name,
        previousQuantity: oldQty,
        newQuantity: args.newQuantity,
        validatedArgs: {
          customerNameOrId: customer.id,
          orderNumberOrId: targetOrder.id,
          productNameOrId: prodRes.match.id,
          newQuantity: args.newQuantity,
          reason: args.reason,
        },
      },
    };
  }

  try {
    await ensureActiveLease(ctx);
    const corrIdemKey = deriveMessageScopedKey(ctx, "order.correct", args.idempotencyKey);
    if (!corrIdemKey) {
      return {
        tool: "order.correct",
        status: "error",
        summary: "A persistent messageId or explicit idempotencyKey is required for atomic order correction.",
      };
    }
    const result = await correctOrderItemQuantity({
      shopId: ctx.shop.id,
      orderId: targetOrder.id,
      productId: prodRes.match.id,
      newQuantity: args.newQuantity,
      reason: args.reason,
      idempotencyKey: corrIdemKey,
    });

    if (!result.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "order.correct",
        entityType: "order",
        entityId: result.orderId,
        summary: result.removed
          ? `Removed ${result.productName} (${result.oldQuantity}) from ${result.orderNumber}. New total ₹${result.newTotal}, customer outstanding ₹${result.customerOutstanding}.`
          : `Corrected ${result.orderNumber} (${result.productName}: ${result.oldQuantity} -> ${result.newQuantity}). New total ₹${result.newTotal}, customer outstanding ₹${result.customerOutstanding}.`,
      });
    }

    return {
      tool: "order.correct",
      status: "success",
      summary: result.removed
        ? `Removed ${result.productName} (${result.oldQuantity}) from ${result.orderNumber} for ${customer.name}. Total updated from ₹${result.oldTotal} to ₹${result.newTotal}. Stock restored by +${result.stockDelta}. Customer outstanding: ₹${result.customerOutstanding}.`
        : `Corrected ${result.orderNumber} for ${customer.name}: ${result.productName} ${result.oldQuantity} → ${result.newQuantity}. Total updated from ₹${result.oldTotal} to ₹${result.newTotal}. Stock adjusted by ${result.stockDelta >= 0 ? `+${result.stockDelta}` : result.stockDelta}. Customer outstanding: ₹${result.customerOutstanding}.`,
      data: result as unknown as Record<string, unknown>,
    };
  } catch (err) {
    if (err instanceof DhandlyError) {
      return { tool: "order.correct", status: "error", summary: err.message };
    }
    throw err;
  }
}

export async function execReturnCreate(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "return.create", ["owner", "manager"]);
  if (roleDeny) return roleDeny;
  const args = ReturnCreateSchema.parse(rawArgs);
  const { match: customer, ambiguous } = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  if (ambiguous.length > 1) {
    return {
      tool: "return.create",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.customerNameOrId}": ${ambiguous.map((c) => c.name).join(", ")}. Which customer is returning the item?`,
      data: { candidates: ambiguous },
    };
  }
  if (!customer) {
    return {
      tool: "return.create",
      status: "error",
      summary: `Customer "${args.customerNameOrId}" not found.`,
    };
  }

  const prodRes = await resolveProduct(ctx.shop.id, args.productNameOrId);
  if (prodRes.ambiguous.length > 1) {
    return {
      tool: "return.create",
      status: "needs_clarification",
      summary: `Multiple products match "${args.productNameOrId}": ${prodRes.ambiguous.map((p) => p.name).join(", ")}.`,
    };
  }
  if (!prodRes.match) {
    return {
      tool: "return.create",
      status: "error",
      summary: `Product "${args.productNameOrId}" not found in your catalogue.`,
    };
  }

  const allCustomers = await listCustomers(ctx.shop.id);
  const retAuth = validateReturnAuthorization({
    userMessage: ctx.userMessage,
    customer,
    allCustomers,
    productName: prodRes.match.name,
    quantity: args.quantity,
    priorMessages: ctx.priorMessages,
  });
  if (!retAuth.ok) {
    return {
      tool: "return.create",
      status: "needs_clarification",
      summary: retAuth.reason || "Product return requires explicit customer, product, quantity, and return intent.",
    };
  }

  const invoices = (await listInvoices(ctx.shop.id)).filter(
    (inv) => inv.customer_id === customer.id && inv.status !== "cancelled" && inv.status !== "void"
  );

  let targetInv = args.invoiceNumberOrId
    ? invoices.find(
        (i) => i.id === args.invoiceNumberOrId || i.invoice_number.toLowerCase() === args.invoiceNumberOrId!.toLowerCase()
      )
    : undefined;

  if (!targetInv) {
    const candidateDetails: Array<{ invoice: (typeof invoices)[number]; item: Awaited<ReturnType<typeof getInvoiceDetail>>["items"][number] }> = [];
    for (const inv of invoices) {
      const d = await getInvoiceDetail(ctx.shop.id, inv.id);
      const matchedItem = d.items.find((it) => it.product_id === prodRes.match!.id);
      if (matchedItem) candidateDetails.push({ invoice: inv, item: matchedItem });
    }
    if (candidateDetails.length > 1) {
      return {
        tool: "return.create",
        status: "needs_clarification",
        summary: `${customer.name} has ${candidateDetails.length} active invoices containing ${prodRes.match.name} (${candidateDetails.map((c) => `${c.invoice.invoice_number} ₹${c.invoice.total_amount}`).join(", ")}). Which invoice number is this return for?`,
        data: { invoices: candidateDetails.map((c) => ({ id: c.invoice.id, invoiceNumber: c.invoice.invoice_number, totalAmount: c.invoice.total_amount })) },
      };
    }
    targetInv = candidateDetails[0]?.invoice;
  }

  if (!targetInv) {
    return {
      tool: "return.create",
      status: "error",
      summary: `No active invoice found for ${customer.name} to process a return against.`,
    };
  }

  try {
    const detail = await getInvoiceDetail(ctx.shop.id, targetInv.id);
    const invItem = detail.items.find((it) => it.product_id === prodRes.match!.id);
    if (!invItem) {
      return {
        tool: "return.create",
        status: "error",
        summary: `Product "${prodRes.match.name}" was not found on invoice ${targetInv.invoice_number}.`,
      };
    }

    const settlementType =
      args.refundMode === "cash_refund" ? "cash" : "advance";

    if (ctx.requireConfirmation) {
      const estRefund = Number((args.quantity * invItem.unit_price).toFixed(2));
      return {
        tool: "return.create",
        status: "needs_confirmation",
        summary: `Proposed return for ${customer.name} on ${targetInv.invoice_number}: ${args.quantity} ${prodRes.match.unit} ${prodRes.match.name} (est. ₹${estRefund}, mode: ${settlementType}). Confirm to process return?`,
        data: {
          actionName: "return.create",
          customerId: customer.id,
          customerName: customer.name,
          invoiceId: targetInv.id,
          invoiceNumber: targetInv.invoice_number,
          productName: prodRes.match.name,
          quantity: args.quantity,
          estimatedRefund: estRefund,
          refundMode: args.refundMode,
          validatedArgs: {
            customerNameOrId: customer.id,
            invoiceNumberOrId: targetInv.id,
            productNameOrId: prodRes.match.id,
            quantity: args.quantity,
            refundMode: args.refundMode,
            reason: args.reason,
          },
        },
      };
    }

    await ensureActiveLease(ctx);
    const stableIdempotencyKey = deriveMessageScopedKey(ctx, "return.create", args.idempotencyKey);
    if (!stableIdempotencyKey) {
      return {
        tool: "return.create",
        status: "error",
        summary: "A persistent messageId or explicit idempotencyKey is required for atomic product returns.",
      };
    }
    const retRes = await createProductReturn({
      shopId: ctx.shop.id,
      invoiceId: targetInv.id,
      settlementType,
      restoreStock: true,
      reason: args.reason || "Customer product return via chat",
      items: [{ productId: prodRes.match.id, quantity: args.quantity }],
      idempotencyKey: stableIdempotencyKey,
    });

    return {
      tool: "return.create",
      status: "success",
      summary: `Recorded return for ${customer.name} against ${targetInv.invoice_number}: ${args.quantity} ${prodRes.match.unit} ${prodRes.match.name} (₹${retRes.returnRecord.total_amount} ${args.refundMode}).`,
      data: retRes as unknown as Record<string, unknown>,
    };
  } catch (err) {
    if (err instanceof DhandlyError) {
      return { tool: "return.create", status: "error", summary: err.message };
    }
    throw err;
  }
}

export const InvoiceCancelSchema = z.object({
  customerNameOrId: z.string().optional(),
  invoiceNumberOrId: z.string().optional(),
  orderNumberOrId: z.string().optional(),
  reason: z.string().trim().min(1).default("Cancelled by owner"),
  idempotencyKey: z.string().optional(),
});

export async function execInvoiceCancel(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "invoice.cancel", ["owner", "manager"]);
  if (roleDeny) return roleDeny;
  const args = InvoiceCancelSchema.parse(rawArgs);
  const allCustomers = await listCustomers(ctx.shop.id);
  let customer: (typeof allCustomers)[number] | null = null;

  if (args.customerNameOrId?.trim()) {
    const resolved = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
    if (resolved.ambiguous.length > 1) {
      return {
        tool: "invoice.cancel",
        status: "needs_clarification",
        summary: `Multiple customers match "${args.customerNameOrId}": ${resolved.ambiguous.map((c) => c.name).join(", ")}. Which customer's invoice should be cancelled?`,
        data: { candidates: resolved.ambiguous },
      };
    }
    if (!resolved.match) {
      return {
        tool: "invoice.cancel",
        status: "error",
        summary: `Customer "${args.customerNameOrId}" was not found in your shop.`,
      };
    }
    customer = resolved.match;
  }

  const allInvoices = await listInvoices(ctx.shop.id);
  const allOrders = await listOrders(ctx.shop.id);
  let targetInv: (typeof allInvoices)[number] | undefined;
  let matchedOrderNumber: string | undefined;

  if (args.invoiceNumberOrId?.trim()) {
    const ref = args.invoiceNumberOrId.trim().toLowerCase();
    targetInv = allInvoices.find(
      (i) => i.id.toLowerCase() === ref || i.invoice_number.toLowerCase() === ref
    );
    if (!targetInv) {
      return {
        tool: "invoice.cancel",
        status: "error",
        summary: `Invoice "${args.invoiceNumberOrId}" was not found in your shop.`,
      };
    }
    if (customer && targetInv.customer_id !== customer.id) {
      return {
        tool: "invoice.cancel",
        status: "error",
        summary: `Invoice ${targetInv.invoice_number} does not belong to ${customer.name}.`,
      };
    }
    if (!customer) {
      customer = allCustomers.find((c) => c.id === targetInv!.customer_id) || null;
    }
  } else if (args.orderNumberOrId?.trim()) {
    const ref = args.orderNumberOrId.trim().toLowerCase();
    const ord = allOrders.find(
      (o) => o.id.toLowerCase() === ref || o.order_number.toLowerCase() === ref
    );
    if (!ord) {
      return {
        tool: "invoice.cancel",
        status: "error",
        summary: `Order "${args.orderNumberOrId}" was not found in your shop.`,
      };
    }
    if (customer && ord.customer_id !== customer.id) {
      return {
        tool: "invoice.cancel",
        status: "error",
        summary: `Order ${ord.order_number} does not belong to ${customer.name}.`,
      };
    }
    matchedOrderNumber = ord.order_number;
    targetInv = allInvoices.find((i) => i.order_id === ord.id);
    if (!targetInv) {
      return {
        tool: "invoice.cancel",
        status: "error",
        summary: `No invoice found linked to order ${ord.order_number}.`,
      };
    }
    if (!customer) {
      customer = allCustomers.find((c) => c.id === ord.customer_id) || null;
    }
  } else if (customer) {
    const custInvoices = allInvoices.filter((i) => i.customer_id === customer!.id);
    const active = custInvoices.filter((i) => i.status !== "cancelled" && i.status !== "void");
    if (active.length === 0) {
      if (custInvoices.length > 0) {
        return {
          tool: "invoice.cancel",
          status: "error",
          summary: `All invoices for ${customer.name} are already cancelled.`,
        };
      }
      return {
        tool: "invoice.cancel",
        status: "error",
        summary: `No active invoice found for ${customer.name} to cancel.`,
      };
    }
    if (active.length > 1) {
      return {
        tool: "invoice.cancel",
        status: "needs_clarification",
        summary: `${customer.name} has ${active.length} active invoices (${active.slice(0, 5).map((i) => `${i.invoice_number} ₹${i.total_amount}`).join(", ")}). Which invoice number would you like to cancel?`,
        data: { candidates: active.slice(0, 5) },
      };
    }
    targetInv = active[0];
  } else {
    return {
      tool: "invoice.cancel",
      status: "needs_clarification",
      summary: "Please specify the invoice number, order number, or customer name to cancel.",
    };
  }

  const authCheck = validateCancelAuthorization({
    userMessage: ctx.userMessage,
    customer,
    allCustomers,
    invoiceNumber: targetInv.invoice_number,
    orderNumber: matchedOrderNumber,
    priorMessages: ctx.priorMessages,
  });
  if (!authCheck.ok) {
    return {
      tool: "invoice.cancel",
      status: "needs_clarification",
      summary: authCheck.reason || "Cancellation requires explicit invoice or customer confirmation.",
    };
  }

  if (ctx.requireConfirmation) {
    return {
      tool: "invoice.cancel",
      status: "needs_confirmation",
      summary: `Proposed cancellation: Cancel invoice ${targetInv.invoice_number} (₹${targetInv.total_amount}) for ${customer?.name || "customer"}, restoring stock and reversing ledger debit. Confirm to cancel?`,
      data: {
        actionName: "invoice.cancel",
        customerId: customer?.id,
        customerName: customer?.name,
        invoiceId: targetInv.id,
        invoiceNumber: targetInv.invoice_number,
        totalAmount: targetInv.total_amount,
        validatedArgs: {
          customerNameOrId: customer?.id,
          invoiceNumberOrId: targetInv.id,
          orderNumberOrId: args.orderNumberOrId,
          reason: args.reason,
        },
      },
    };
  }

  try {
    await ensureActiveLease(ctx);
    const cancelIdemKey = deriveMessageScopedKey(ctx, "invoice.cancel", args.idempotencyKey);
    if (!cancelIdemKey) {
      return {
        tool: "invoice.cancel",
        status: "error",
        summary: "A persistent messageId or explicit idempotencyKey is required for atomic cancellation.",
      };
    }

    const cancelled = await cancelInvoice(
      ctx.shop.id,
      targetInv.id,
      args.reason,
      ctx.userId,
      cancelIdemKey
    );

    if (!cancelled.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "invoice.cancel",
        entityType: "invoice",
        entityId: cancelled.id,
        summary: `Cancelled invoice ${cancelled.invoice_number}: ${args.reason}`,
      });
    }

    return {
      tool: "invoice.cancel",
      status: "success",
      summary: `Cancelled invoice ${cancelled.invoice_number} (₹${cancelled.total_amount}). Stock and customer ledger have been reversed.`,
      data: { customerId: cancelled.customer_id, invoice: cancelled, idempotentReplay: Boolean(cancelled.idempotentReplay) },
    };
  } catch (err) {
    if (err instanceof DhandlyError) {
      return { tool: "invoice.cancel", status: "error", summary: err.message };
    }
    throw err;
  }
}

export const OrderAddItemSchema = z.object({
  customerNameOrId: z.string().optional(),
  orderNumberOrId: z.string().optional(),
  invoiceNumberOrId: z.string().optional(),
  productNameOrId: z.string().min(1),
  quantity: z.number().positive(),
  reason: z.string().trim().optional(),
  idempotencyKey: z.string().optional(),
});

export async function execOrderAddItem(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const roleDeny = checkToolRole(ctx, "order.add_item", ["owner", "manager"]);
  if (roleDeny) return roleDeny;
  const args = OrderAddItemSchema.parse(rawArgs);
  const prodRes = await resolveProduct(ctx.shop.id, args.productNameOrId);
  if (prodRes.ambiguous.length > 1) {
    return {
      tool: "order.add_item",
      status: "needs_clarification",
      summary: `Multiple products match "${args.productNameOrId}": ${prodRes.ambiguous.map((p) => p.name).join(", ")}. Which product should be added?`,
      data: { candidates: prodRes.ambiguous },
    };
  }
  if (!prodRes.match) {
    return {
      tool: "order.add_item",
      status: "error",
      summary: `Product "${args.productNameOrId}" was not found in your catalogue.`,
    };
  }

  const allCustomers = await listCustomers(ctx.shop.id);
  let customer: (typeof allCustomers)[number] | null = null;
  if (args.customerNameOrId?.trim()) {
    const custRes = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
    if (custRes.ambiguous.length > 1) {
      return {
        tool: "order.add_item",
        status: "needs_clarification",
        summary: `Multiple customers match "${args.customerNameOrId}": ${custRes.ambiguous.map((c) => c.name).join(", ")}. Which customer's order should be updated?`,
        data: { candidates: custRes.ambiguous },
      };
    }
    if (!custRes.match) {
      return {
        tool: "order.add_item",
        status: "error",
        summary: `Customer "${args.customerNameOrId}" was not found in your shop.`,
      };
    }
    customer = custRes.match;
  }

  const allInvoices = await listInvoices(ctx.shop.id);
  const allOrders = await listOrders(ctx.shop.id);
  let targetOrder: (typeof allOrders)[number] | undefined;
  let targetInv: (typeof allInvoices)[number] | undefined;

  if (args.invoiceNumberOrId?.trim()) {
    const ref = args.invoiceNumberOrId.trim().toLowerCase();
    targetInv = allInvoices.find(
      (i) => i.id.toLowerCase() === ref || i.invoice_number.toLowerCase() === ref
    );
    if (!targetInv) {
      return {
        tool: "order.add_item",
        status: "error",
        summary: `Invoice "${args.invoiceNumberOrId}" was not found in your shop.`,
      };
    }
    if (customer && targetInv.customer_id !== customer.id) {
      return {
        tool: "order.add_item",
        status: "error",
        summary: `Invoice ${targetInv.invoice_number} does not belong to ${customer.name}.`,
      };
    }
    if (!customer) {
      customer = allCustomers.find((c) => c.id === targetInv!.customer_id) || null;
    }
    if (targetInv.order_id) {
      targetOrder = allOrders.find((o) => o.id === targetInv!.order_id);
    }
  } else if (args.orderNumberOrId?.trim()) {
    const ref = args.orderNumberOrId.trim().toLowerCase();
    targetOrder = allOrders.find(
      (o) => o.id.toLowerCase() === ref || o.order_number.toLowerCase() === ref
    );
    if (!targetOrder) {
      return {
        tool: "order.add_item",
        status: "error",
        summary: `Order "${args.orderNumberOrId}" was not found in your shop.`,
      };
    }
    if (customer && targetOrder.customer_id !== customer.id) {
      return {
        tool: "order.add_item",
        status: "error",
        summary: `Order ${targetOrder.order_number} does not belong to ${customer.name}.`,
      };
    }
    if (!customer) {
      customer = allCustomers.find((c) => c.id === targetOrder!.customer_id) || null;
    }
    targetInv = allInvoices.find((i) => i.order_id === targetOrder!.id);
  } else if (customer) {
    const activeOrders = allOrders.filter(
      (o) => o.customer_id === customer!.id && o.status !== "cancelled"
    );
    const activeInvoices = allInvoices.filter(
      (i) => i.customer_id === customer!.id && i.status !== "cancelled" && i.status !== "void"
    );
    if (activeOrders.length > 1 || activeInvoices.length > 1) {
      const listStr =
        activeInvoices.length > 1
          ? activeInvoices.slice(0, 5).map((i) => `${i.invoice_number} ₹${i.total_amount}`).join(", ")
          : activeOrders.slice(0, 5).map((o) => `${o.order_number} ₹${o.total_amount}`).join(", ");
      return {
        tool: "order.add_item",
        status: "needs_clarification",
        summary: `${customer.name} has multiple active orders/invoices (${listStr}). Please specify which order or invoice number to add to.`,
        data: { candidates: activeInvoices.length > 1 ? activeInvoices.slice(0, 5) : activeOrders.slice(0, 5) },
      };
    }
    if (activeOrders.length === 1) {
      targetOrder = activeOrders[0];
      targetInv = allInvoices.find((i) => i.order_id === targetOrder!.id);
    } else if (activeInvoices.length === 1) {
      targetInv = activeInvoices[0];
    } else {
      return {
        tool: "order.add_item",
        status: "error",
        summary: `No active order or invoice found for ${customer.name}.`,
      };
    }
  } else {
    return {
      tool: "order.add_item",
      status: "needs_clarification",
      summary: "Please specify the customer name, order number, or invoice number to add items to.",
    };
  }

  const authCheck = validateOrderAddItemAuthorization({
    userMessage: ctx.userMessage,
    customer,
    allCustomers,
    invoiceNumber: targetInv?.invoice_number,
    orderNumber: targetOrder?.order_number,
    productName: prodRes.match.name,
    quantity: args.quantity,
    priorMessages: ctx.priorMessages,
  });
  if (!authCheck.ok) {
    return {
      tool: "order.add_item",
      status: "needs_clarification",
      summary: authCheck.reason || "Adding items requires explicit customer/invoice, product, and quantity confirmation.",
    };
  }

  if (ctx.requireConfirmation) {
    if (prodRes.match.stock_qty < args.quantity) {
      return {
        tool: "order.add_item",
        status: "error",
        summary: `Insufficient stock for ${prodRes.match.name}: available ${prodRes.match.stock_qty} ${prodRes.match.unit}, requested ${args.quantity}.`,
      };
    }
    const estAdd = Number((args.quantity * prodRes.match.price).toFixed(2));
    return {
      tool: "order.add_item",
      status: "needs_confirmation",
      summary: `Proposed addition to ${targetInv?.invoice_number || targetOrder?.order_number} for ${customer?.name || "customer"}: Add ${args.quantity} ${prodRes.match.unit} ${prodRes.match.name} (₹${estAdd}). Confirm to update order?`,
      data: {
        actionName: "order.add_item",
        customerId: customer?.id,
        customerName: customer?.name,
        invoiceNumber: targetInv?.invoice_number,
        orderNumber: targetOrder?.order_number,
        productName: prodRes.match.name,
        quantity: args.quantity,
        estimatedAmount: estAdd,
        validatedArgs: {
          customerNameOrId: customer?.id,
          orderNumberOrId: targetOrder?.id,
          invoiceNumberOrId: targetInv?.id,
          productNameOrId: prodRes.match.id,
          quantity: args.quantity,
          reason: args.reason,
        },
      },
    };
  }

  try {
    await ensureActiveLease(ctx);
    const addIdemKey = deriveMessageScopedKey(ctx, "order.add_item", args.idempotencyKey);
    if (!addIdemKey) {
      return {
        tool: "order.add_item",
        status: "error",
        summary: "A persistent messageId or explicit idempotencyKey is required for atomic order updates.",
      };
    }

    const res = await addOrderItem({
      shopId: ctx.shop.id,
      orderId: targetOrder?.id,
      invoiceId: targetInv?.id,
      productId: prodRes.match.id,
      quantity: args.quantity,
      reason: args.reason,
      idempotencyKey: addIdemKey,
    });

    if (!res.idempotentReplay) {
      await logActivity(ctx.shop.id, {
        actorUserId: ctx.userId,
        actionType: "order.add_item",
        entityType: res.orderId ? "order" : "invoice",
        entityId: (res.orderId || res.invoiceId)!,
        summary: `Added ${res.addedQuantity} ${prodRes.match.unit} ${res.productName} to ${res.invoiceNumber || res.orderNumber}. New total ₹${res.newTotal}, customer outstanding ₹${res.customerOutstanding}.`,
      });
    }

    return {
      tool: "order.add_item",
      status: "success",
      summary: `Added ${res.addedQuantity} ${prodRes.match.unit} ${res.productName} to ${res.invoiceNumber || res.orderNumber}. Total updated from ₹${res.oldTotal} to ₹${res.newTotal}. Customer outstanding: ₹${res.customerOutstanding}.`,
      data: res as unknown as Record<string, unknown>,
    };
  } catch (err) {
    if (err instanceof DhandlyError) {
      return { tool: "order.add_item", status: "error", summary: err.message };
    }
    throw err;
  }
}
