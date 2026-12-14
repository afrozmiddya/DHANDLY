import { z } from "zod";
import {
  createCustomer,
  createExpense,
  createOrderTransaction,
  createProduct,
  createReminder,
  DhandlyError,
  listCustomers,
  listInvoices,
  listOrders,
  listProducts,
  logActivity,
  recordPayment,
  updateProduct,
} from "@/lib/db/repository";
import {
  listCustomerLedger,
  listCustomersWithAdvances,
  listSuppliers,
} from "@/lib/db/erp-repository";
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
  onMemorySaved?: () => void;
  onMemoryCorrected?: () => void;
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

export const ExpenseCreateSchema = z.object({
  category: z.string().default("general"),
  description: z.string().min(1),
  amount: z.number().positive(),
  paymentMethod: z.string().default("cash"),
});

export const ReminderDraftSchema = z.object({
  customerNameOrId: z.string().min(1),
  tone: z.enum(["polite", "firm", "friendly"]).default("polite"),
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
  const args = ProductUpdateSchema.parse(rawArgs);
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

  const updated = await updateProduct(ctx.shop.id, resolved.match.id, {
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
  const args = OrderCreateSchema.parse(rawArgs);

  const resolvedCust = await resolveCustomer(ctx.shop.id, args.customerNameOrId);
  let customer = resolvedCust.match;
  const ambiguous = resolvedCust.ambiguous;
  if (ambiguous.length > 1) {
    return {
      tool: "order.create",
      status: "needs_clarification",
      summary: `Multiple customers match "${args.customerNameOrId}": ${ambiguous.map((c) => c.name).join(", ")}. Which customer is this order for?`,
      data: { candidates: ambiguous },
    };
  }
  if (!customer) {
    if (!args.createCustomerIfMissing) {
      return {
        tool: "order.create",
        status: "needs_clarification",
        summary: `Customer "${args.customerNameOrId}" does not exist yet. Should I create a new customer profile?`,
      };
    }
    const created = await createCustomer(ctx.shop.id, { name: args.customerNameOrId });
    customer = { ...created, total_billed: 0, total_paid: 0, outstanding_balance: 0 };
  }

  const resolvedItems: Array<{ productId: string; quantity: number; name: string }> = [];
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
    });
  }

  try {
    const txResult = await createOrderTransaction({
      shopId: ctx.shop.id,
      customerId: customer.id,
      items: resolvedItems.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      paymentAmount: args.paymentAmount,
      paymentMethod: args.paymentMethod,
      deliveryDate: args.deliveryDate,
      notes: args.notes,
      source: "chat",
      idempotencyKey: args.idempotencyKey,
    });

    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "order.create",
      entityType: "order",
      entityId: txResult.orderId,
      summary: `Order ${txResult.orderNumber} for ${customer.name}: ₹${txResult.totalAmount} (paid ₹${txResult.paidAmount}, due ₹${txResult.customerOutstanding})`,
      metadata: txResult as unknown as Record<string, unknown>,
    });

    const itemListText = txResult.items
      .map((i) => `${i.quantity} ${i.unit} ${i.productName} (₹${i.lineTotal})`)
      .join(", ");

    const memSave = await saveCustomerMemory({
      shopId: ctx.shop.id,
      spaceId: ctx.shop.geniffy_space_id,
      customerId: customer.id,
      customerName: customer.name,
      entityType: "order",
      entityId: txResult.orderId,
      summary: `Order ${txResult.orderNumber} on ${new Date().toISOString().slice(0, 10)}: ${itemListText}. Total ₹${txResult.totalAmount}, Paid ₹${txResult.paidAmount}, Outstanding ₹${txResult.customerOutstanding}.`,
    });
    if (memSave.saved) ctx.onMemorySaved?.();

    return {
      tool: "order.create",
      status: "success",
      summary: `Order ${txResult.orderNumber} & Invoice ${txResult.invoiceNumber} created for ${customer.name}. Total ₹${txResult.totalAmount}, Paid ₹${txResult.paidAmount}. Customer outstanding: ₹${txResult.customerOutstanding}.`,
      data: { ...txResult, customerName: customer.name, geniffySaved: memSave.saved },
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
  const lastOrder = pastOrders.find((o) => o.status !== "cancelled" && o.items && o.items.length > 0);
  if (!lastOrder || !lastOrder.items) {
    return {
      tool: "order.repeat",
      status: "error",
      summary: `No previous order found for ${customer.name} to repeat.`,
      data: { memoryBriefing: memory.briefingText },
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
    if (!prod) continue;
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

  if (!args.confirmExecute) {
    return {
      tool: "order.repeat",
      status: "needs_confirmation",
      summary: `Reconstructed repeat order for ${customer.name} (based on ${lastOrder.order_number}): ${draftItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(", ")}. Total ₹${draftTotal}. Current outstanding: ₹${customer.outstanding_balance}.`,
      data: {
        customerId: customer.id,
        customerName: customer.name,
        previousOrderNumber: lastOrder.order_number,
        items: draftItems,
        draftTotal,
        currentOutstanding: customer.outstanding_balance,
        geniffyUsed: memory.used,
        geniffyBriefing: memory.briefingText,
      },
    };
  }

  const txResult = await createOrderTransaction({
    shopId: ctx.shop.id,
    customerId: customer.id,
    items: draftItems.map((i) => ({ productId: i.productId, quantity: i.quantity })),
    paymentAmount: args.paymentAmount,
    paymentMethod: args.paymentMethod,
    source: "repeat",
    notes: `Repeat of ${lastOrder.order_number}`,
    idempotencyKey: args.idempotencyKey,
  });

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

  const res = await recordPayment({
    shopId: ctx.shop.id,
    customerId: customer.id,
    amount: args.amount,
    method: args.method,
    notes: args.notes,
    idempotencyKey: args.idempotencyKey,
  });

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
  if (corr.correctedCount > 0) ctx.onMemoryCorrected?.();
  if (corr.savedNew) ctx.onMemorySaved?.();

  return {
    tool: "payment.record",
    status: "success",
    summary: `Recorded ₹${res.payment.amount} from ${customer.name}. Remaining outstanding balance: ₹${res.customerOutstanding}.`,
    data: {
      payment: res.payment,
      customerName: customer.name,
      customerOutstanding: res.customerOutstanding,
      geniffyCorrected: corr.correctedCount,
    },
  };
}

export async function execExpenseCreate(
  ctx: ToolExecutionContext,
  rawArgs: unknown
): Promise<ExecutedAction> {
  const args = ExpenseCreateSchema.parse(rawArgs);
  const expense = await createExpense(ctx.shop.id, args);
  await logActivity(ctx.shop.id, {
    actorUserId: ctx.userId,
    actionType: "expense.create",
    entityType: "expense",
    entityId: expense.id,
    summary: `Recorded expense ₹${expense.amount} (${expense.category}): ${expense.description}`,
  });
  return {
    tool: "expense.create",
    status: "success",
    summary: `Recorded expense of ₹${expense.amount} for ${expense.description}.`,
    data: { expense },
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
  return {
    tool: "report.daily_collections",
    status: "success",
    summary: `${summary.todaysCollections.length} customer(s) on today's collection list totaling ₹${summary.kpis.totalOutstanding}.`,
    data: { collections: summary.todaysCollections, totalOutstanding: summary.kpis.totalOutstanding },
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
  const all = await listCustomersWithAdvances(ctx.shop.id, args.query);
  if (all.length === 0) {
    return { tool: "customer.advance", status: "error", summary: `Customer "${args.query}" not found.` };
  }
  const c = all[0];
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
  const all = await listCustomersWithAdvances(ctx.shop.id, args.customerNameOrId);
  if (all.length === 0) {
    return { tool: "customer.ledger", status: "error", summary: `Customer "${args.customerNameOrId}" not found.` };
  }
  const c = all[0];
  const entries = await listCustomerLedger(ctx.shop.id, c.id, {
    fromDate: args.fromDate,
    toDate: args.toDate,
  });
  return {
    tool: "customer.ledger",
    status: "success",
    summary: `${c.name}'s ledger has ${entries.length} entries. Current due: ₹${c.outstanding_balance}, Advance: ₹${c.advance_balance ?? 0}.`,
    data: { customer: c, entries: entries.slice(-15) },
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
  const args = z.object({ invoiceNumberOrCustomer: z.string().min(1) }).parse(rawArgs);
  const invoices = await listInvoices(ctx.shop.id);
  const q = args.invoiceNumberOrCustomer.trim().toLowerCase();
  const match =
    invoices.find((i) => i.invoice_number.toLowerCase() === q) ||
    invoices.find((i) => (i.customer_name || "").toLowerCase().includes(q));

  if (!match) {
    return {
      tool: "invoice.pdf",
      status: "error",
      summary: `No invoice found matching "${args.invoiceNumberOrCustomer}".`,
    };
  }
  return {
    tool: "invoice.pdf",
    status: "success",
    summary: `PDF ready for ${match.invoice_number} (${match.customer_name || "Customer"}, ₹${match.total_amount}): /api/invoices/${match.id}/pdf`,
    data: { invoiceId: match.id, invoiceNumber: match.invoice_number, pdfUrl: `/api/invoices/${match.id}/pdf` },
  };
}
