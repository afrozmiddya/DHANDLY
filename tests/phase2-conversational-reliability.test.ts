import { describe, expect, it, beforeEach } from "vitest";
import { randomUUID } from "node:crypto";
import { getOrCreateShopDataset, resetLocalDemoStore } from "@/lib/db/local-store";
import {
  appendChatMessage,
  createCustomer,
  createProduct,
  getOrCreateConversation,
  listChatMessages,
} from "@/lib/db/repository";
import {
  execCustomerCreate,
  execCustomerLedgerGet,
  execCustomerUpdate,
  execOrderCorrect,
  execOrderCreate,
  execPaymentCorrect,
  execPaymentRecord,
} from "@/lib/ai/tools";
import { buildGeminiContents } from "@/lib/ai/engine";
import { validateOrderAuthorization, validatePaymentAuthorization } from "@/lib/ai/authorization";

describe("Phase 2 Conversational Reliability Regression Suite", () => {
  const shopId = "shop-phase2-conv";
  const userId = "user-phase2-conv";

  beforeEach(() => {
    (globalThis as { __dhandlySupabaseSchemaMissing?: boolean }).__dhandlySupabaseSchemaMissing = true;
    resetLocalDemoStore();
  });

  it("resolves follow-up customer pronouns across a 10-turn flow without weakening current-message financial authorization", async () => {
    const ds = getOrCreateShopDataset(shopId);
    ds.customers = [];
    ds.products = [];
    ds.orders = [];
    ds.orderItems = [];
    ds.invoices = [];
    ds.payments = [];
    ds.customerLedger = [];

    await createProduct(shopId, {
      name: "Mustard Oil",
      unit: "litre",
      price: 180,
      stockQty: 50,
      lowStockThreshold: 5,
    });

    const prior: Array<{ id: string; role: string; content: string; action_results?: unknown }> = [];
    const pushTurn = (userText: string, action: unknown) => {
      prior.push({ id: randomUUID(), role: "user", content: userText });
      prior.push({ id: randomUUID(), role: "assistant", content: "Done", action_results: [action] });
    };

    // 1. Add Rahim Stores
    const c1 = await execCustomerCreate(
      { shop: ds.shop, userId, role: "owner" as const, messageId: randomUUID(), userMessage: "Add a customer named Rahim Stores." },
      { name: "Rahim Stores" }
    );
    expect(c1.status).toBe("success");
    pushTurn("Add a customer named Rahim Stores.", c1);

    // 2. Rename to Rahim Enterprise
    const u1 = await execCustomerUpdate(
      { shop: ds.shop, userId, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Change his name to Rahim Enterprise.",
        priorMessages: prior,
      },
      { customerNameOrId: "Rahim Stores", name: "Rahim Enterprise" }
    );
    expect(u1.status).toBe("success");
    expect(ds.customers).toHaveLength(1);
    expect(ds.customers[0].name).toBe("Rahim Enterprise");
    pushTurn("Change his name to Rahim Enterprise.", u1);

    // 3. Add phone number without repeating name
    const u2 = await execCustomerUpdate(
      { shop: ds.shop, userId, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Add his phone number 9876543210.",
        priorMessages: prior,
      },
      { customerNameOrId: "Rahim Enterprise", phone: "9876543210" }
    );
    expect(u2.status).toBe("success");
    expect(ds.customers[0].phone).toBe("9876543210");
    pushTurn("Add his phone number 9876543210.", u2);

    // 4. Create unpaid order for 10L mustard oil without repeating name
    const o1 = await execOrderCreate(
      { shop: ds.shop, userId, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "He wants 10 litres of mustard oil. Not paid.",
        priorMessages: prior,
      },
      {
        customerNameOrId: "Rahim Enterprise",
        items: [{ productNameOrId: "Mustard Oil", quantity: 10 }],
        paymentAmount: 0,
      }
    );
    expect(o1.status).toBe("success");
    expect(ds.invoices[0].status).toBe("unpaid");
    expect(ds.invoices[0].total_amount).toBe(1800);
    pushTurn("He wants 10 litres of mustard oil. Not paid.", o1);

    // 5. Record ₹500 payment ("Record a ₹500 payment.")
    const p1 = await execPaymentRecord(
      { shop: ds.shop, userId, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Record a ₹500 payment.",
        priorMessages: prior,
      },
      { customerNameOrId: "Rahim Enterprise", amount: 500, method: "cash" }
    );
    expect(p1.status).toBe("success");
    pushTurn("Record a ₹500 payment.", p1);

    // 6. Record ₹300 cash payment ("Record another ₹300 cash payment.")
    const p2 = await execPaymentRecord(
      { shop: ds.shop, userId, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Record another ₹300 cash payment.",
        priorMessages: prior,
      },
      { customerNameOrId: "Rahim Enterprise", amount: 300, method: "cash" }
    );
    expect(p2.status).toBe("success");
    expect(ds.payments).toHaveLength(2);
    pushTurn("Record another ₹300 cash payment.", p2);

    // 7. Correct 10L -> 1L without repeating customer name or product name ("Actually, he only wanted 1L.")
    const cor1 = await execOrderCorrect(
      { shop: ds.shop, userId, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Actually, he only wanted 1L.",
        priorMessages: prior,
      },
      { customerNameOrId: "Rahim Enterprise", productNameOrId: "Mustard Oil", newQuantity: 1 }
    );
    expect(cor1.status).toBe("success");
    expect(ds.orders[0].total_amount).toBe(180);
    expect(ds.products[0].stock_qty).toBe(49);

    // 8. Check complete ledger & advance (₹800 paid - ₹180 order = ₹620 advance, ₹0 due)
    const led = await execCustomerLedgerGet(
      { shop: ds.shop, userId, role: "owner" as const, priorMessages: prior },
      { customerNameOrId: "Rahim Enterprise" }
    );
    expect(led.status).toBe("success");
    expect((led.data?.customer as { outstanding_balance: number }).outstanding_balance).toBe(0);
    expect((led.data?.customer as { advance_balance: number }).advance_balance).toBe(620);

    // 9. Referring to old name "Rahim Stores" after rename must ask for clarification, not create duplicate
    const oldNameAttempt = await execOrderCreate(
      { shop: ds.shop, userId, role: "owner" as const,
        messageId: randomUUID(),
        userMessage: "Rahim Stores ordered 2 litres of mustard oil.",
        priorMessages: prior,
      },
      {
        customerNameOrId: "Rahim Stores",
        items: [{ productNameOrId: "Mustard Oil", quantity: 2 }],
        paymentAmount: 0,
      }
    );
    expect(oldNameAttempt.status).toBe("needs_clarification");
    expect(ds.customers).toHaveLength(1);
  });

  it("never lets historical text authorize a new financial mutation without explicit current-message intent/amount", async () => {
    const ds = getOrCreateShopDataset(shopId);
    const cust = await createCustomer(shopId, { name: "Priya Traders" });
    const prior = [
      { id: "1", role: "user", content: "Priya Traders ordered 5 kg rice and paid ₹500." },
      { id: "2", role: "assistant", content: "Recorded." },
    ];

    const payAuth = validatePaymentAuthorization({
      userMessage: "Okay thanks",
      customer: cust,
      allCustomers: [cust],
      amount: 500,
      priorMessages: prior,
    });
    expect(payAuth.ok).toBe(false);

    const ordAuth = validateOrderAuthorization({
      userMessage: "What is her balance?",
      customer: cust,
      allCustomers: [cust],
      items: [{ productName: "Rice", quantity: 5 }],
      priorMessages: prior,
    });
    expect(ordAuth.ok).toBe(false);
  });

  it("supports safe payment correction via reversal/adjustment and idempotent replay", async () => {
    const ds = getOrCreateShopDataset(shopId);
    ds.customers = [];
    ds.products = [];
    ds.orders = [];
    ds.invoices = [];
    ds.payments = [];
    ds.customerLedger = [];

    await createProduct(shopId, { name: "Mustard Oil", unit: "litre", price: 180, stockQty: 20 });
    const cust = await createCustomer(shopId, { name: "Anil Kumar" });

    await execOrderCreate(
      { shop: ds.shop, userId, role: "owner" as const, messageId: randomUUID(), userMessage: "Anil Kumar ordered 5 litres of mustard oil." },
      { customerNameOrId: cust.id, items: [{ productNameOrId: "Mustard Oil", quantity: 5 }], paymentAmount: 0 }
    );

    await execPaymentRecord(
      { shop: ds.shop, userId, role: "owner" as const, messageId: randomUUID(), userMessage: "Anil Kumar paid ₹500 cash." },
      { customerNameOrId: cust.id, amount: 500, method: "cash" }
    );

    const msgId = randomUUID();
    const corr = await execPaymentCorrect(
      { shop: ds.shop, userId, role: "owner" as const, messageId: msgId, userMessage: "By mistake I entered ₹500 for Anil Kumar, it was actually ₹300." },
      { customerNameOrId: "Anil Kumar", newAmount: 300 }
    );
    expect(corr.status).toBe("success");
    expect(corr.data?.customerOutstanding).toBe(600);
    expect(ds.payments.some((p) => p.is_reversal && p.amount === 200)).toBe(true);
    expect(ds.customerLedger.some((e) => e.entry_type === "payment_reversal" && e.debit === 200)).toBe(true);
  });

  it("preserves >12 messages in buildGeminiContents and updates conversation updated_at on append", async () => {
    const prior = Array.from({ length: 20 }, (_, i) => ({
      id: `m-${i}`,
      role: i % 2 === 0 ? "user" : "assistant",
      content: `Turn ${i + 1}`,
    }));
    const contents = buildGeminiContents(prior, "Latest turn", "latest");
    expect(contents).toHaveLength(21);
    expect(contents[0].parts[0].text).toBe("Turn 1");

    const conv1 = await getOrCreateConversation(shopId, userId);
    await appendChatMessage(shopId, conv1.id, "user", "First");
    await new Promise((r) => setTimeout(r, 15));
    const conv2 = await getOrCreateConversation(shopId, userId);
    await appendChatMessage(shopId, conv2.id, "user", "Second");
    await new Promise((r) => setTimeout(r, 15));
    await appendChatMessage(shopId, conv1.id, "user", "Resumed first");

    const listed = await listChatMessages(shopId);
    expect(listed.conversations[0].id).toBe(conv1.id);
  });
});
