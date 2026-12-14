import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_SHOP_ID, DEMO_USER_ID, getOrCreateShopDataset, resetLocalDemoStore } from "@/lib/db/local-store";
import { listInvoices, listOrders, listProducts } from "@/lib/db/repository";
import {
  confirmWhatsAppDraft,
  listWhatsAppInbox,
  resetLocalWaStore,
  upsertWhatsAppConnection,
} from "@/lib/whatsapp/repository";
import {
  MAX_WEBHOOK_BYTES,
  processWhatsAppWebhook,
  verifyMetaSignature,
  verifyWebhookChallenge,
} from "@/lib/whatsapp/webhook";

const TEST_SECRET = "meta-test-app-secret";
const TEST_VERIFY_TOKEN = "dhandly-verify-token-test";
const PHONE_ID_SHOP_A = "100200300400500";
const PHONE_ID_SHOP_B = "999888777666555";

function signPayload(raw: string, secret = TEST_SECRET): string {
  return "sha256=" + crypto.createHmac("sha256", secret).update(raw, "utf8").digest("hex");
}

function buildTextWebhook(params: {
  phoneNumberId: string;
  wamid: string;
  from: string;
  name?: string;
  text: string;
}) {
  return JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba-1",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: {
                display_phone_number: "+15550001111",
                phone_number_id: params.phoneNumberId,
              },
              contacts: [{ wa_id: params.from, profile: { name: params.name || "Sender" } }],
              messages: [
                {
                  from: params.from,
                  id: params.wamid,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: "text",
                  text: { body: params.text },
                },
              ],
            },
          },
        ],
      },
    ],
  });
}

describe("WhatsApp Inbound Order Inbox — Security, Isolation & Draft Workflow", () => {
  beforeEach(async () => {
    resetLocalDemoStore();
    resetLocalWaStore();
    await upsertWhatsAppConnection(DEMO_SHOP_ID, {
      phoneNumberId: PHONE_ID_SHOP_A,
      displayPhoneNumber: "+1 555 000 1111",
    });
  });

  it("verifies valid GET webhook challenge and rejects invalid verify token", () => {
    const okParams = new URLSearchParams({
      "hub.mode": "subscribe",
      "hub.verify_token": TEST_VERIFY_TOKEN,
      "hub.challenge": "123456789",
    });
    const ok = verifyWebhookChallenge(okParams, TEST_VERIFY_TOKEN);
    expect(ok.ok).toBe(true);
    expect(ok.status).toBe(200);
    expect(ok.body).toBe("123456789");

    const badParams = new URLSearchParams({
      "hub.mode": "subscribe",
      "hub.verify_token": "wrong-token",
      "hub.challenge": "123456789",
    });
    const bad = verifyWebhookChallenge(badParams, TEST_VERIFY_TOKEN);
    expect(bad.ok).toBe(false);
    expect(bad.status).toBe(403);
  });

  it("validates HMAC-SHA256 signature and rejects invalid signatures", () => {
    const raw = buildTextWebhook({
      phoneNumberId: PHONE_ID_SHOP_A,
      wamid: "wamid.sig1",
      from: "919830011223",
      text: "5 kg rice",
    });
    const validSig = signPayload(raw);
    expect(verifyMetaSignature(raw, validSig, TEST_SECRET)).toBe(true);
    expect(verifyMetaSignature(raw, "sha256=deadbeef", TEST_SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, null, TEST_SECRET)).toBe(false);
  });

  it("rejects invalid signature, malformed JSON, and oversized payloads", async () => {
    const badSig = await processWhatsAppWebhook("{}", "sha256=invalid", { appSecret: TEST_SECRET });
    expect(badSig.status).toBe(401);

    const malformed = "{not json";
    const badJson = await processWhatsAppWebhook(malformed, signPayload(malformed), { appSecret: TEST_SECRET });
    expect(badJson.status).toBe(400);

    const oversized = "x".repeat(MAX_WEBHOOK_BYTES + 10);
    const bigRes = await processWhatsAppWebhook(oversized, signPayload(oversized), { appSecret: TEST_SECRET });
    expect(bigRes.status).toBe(413);
  });

  it("ignores status events and unknown phone_number_id safely", async () => {
    const statusRaw = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              value: {
                metadata: { phone_number_id: PHONE_ID_SHOP_A },
                statuses: [{ id: "wamid.st1", status: "delivered" }],
              },
            },
          ],
        },
      ],
    });
    const statusRes = await processWhatsAppWebhook(statusRaw, signPayload(statusRaw), { appSecret: TEST_SECRET });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.ignored).toBe(1);
    expect(statusRes.body.processed).toBe(0);

    const unknownRaw = buildTextWebhook({
      phoneNumberId: "unknown-id-999",
      wamid: "wamid.unk1",
      from: "919830011223",
      text: "5 kg rice",
    });
    const unknownRes = await processWhatsAppWebhook(unknownRaw, signPayload(unknownRaw), {
      appSecret: TEST_SECRET,
    });
    expect(unknownRes.status).toBe(200);
    expect(unknownRes.body.processed).toBe(0);
    expect(await listWhatsAppInbox(DEMO_SHOP_ID)).toHaveLength(0);
  });

  it("deduplicates repeated wamid deliveries and never executes orders or outbound calls before manual confirmation", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const ordersBefore = (await listOrders(DEMO_SHOP_ID)).length;
    const invoicesBefore = (await listInvoices(DEMO_SHOP_ID)).length;
    const riceBefore = (await listProducts(DEMO_SHOP_ID)).find((p) => p.name === "Basmati Rice")?.stock_qty;

    const raw = buildTextWebhook({
      phoneNumberId: PHONE_ID_SHOP_A,
      wamid: "wamid.dup001",
      from: "919830011223", // Matches Priya Sen (+91 98300 11223)
      name: "Priya Sen",
      text: "Please send 5 kg Basmati Rice",
    });

    const extractor = async () => ({
      isOrderIntent: true,
      customerName: "Priya Sen",
      deliveryDate: null,
      notes: null,
      items: [{ productName: "Basmati Rice", quantity: 5, unit: "kg", uncertain: false }],
      uncertainFields: [],
    });

    const first = await processWhatsAppWebhook(raw, signPayload(raw), {
      appSecret: TEST_SECRET,
      extractorFn: extractor,
    });
    expect(first.status).toBe(200);
    expect(first.body.processed).toBe(1);

    // Duplicate delivery with same wamid
    const second = await processWhatsAppWebhook(raw, signPayload(raw), {
      appSecret: TEST_SECRET,
      extractorFn: extractor,
    });
    expect(second.body.duplicates).toBe(1);
    expect(second.body.processed).toBe(0);

    const inbox = await listWhatsAppInbox(DEMO_SHOP_ID);
    expect(inbox).toHaveLength(1);
    expect(inbox[0].matched_customer_name).toBe("Priya Sen");
    expect(inbox[0].draft?.status).toBe("pending");
    expect(inbox[0].processing_status).toBe("extracted");

    // Verify ZERO automatic order, invoice, stock, or outbound WhatsApp calls
    expect((await listOrders(DEMO_SHOP_ID)).length).toBe(ordersBefore);
    expect((await listInvoices(DEMO_SHOP_ID)).length).toBe(invoicesBefore);
    expect((await listProducts(DEMO_SHOP_ID)).find((p) => p.name === "Basmati Rice")?.stock_qty).toBe(riceBefore);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Now manually confirm the draft
    const confirmed = await confirmWhatsAppDraft(DEMO_SHOP_ID, inbox[0].id, DEMO_USER_ID);
    expect(confirmed.totalAmount).toBe(400);
    expect((await listOrders(DEMO_SHOP_ID)).length).toBe(ordersBefore + 1);
    expect((await listProducts(DEMO_SHOP_ID)).find((p) => p.name === "Basmati Rice")?.stock_qty).toBe(
      (riceBefore || 0) - 5
    );

    fetchSpy.mockRestore();
  });

  it("marks ambiguous/unmatched items as needs_attention and enforces cross-shop isolation", async () => {
    const shopBId = "22222222-2222-4222-8222-222222222222";
    getOrCreateShopDataset(shopBId, "Shop B");
    await upsertWhatsAppConnection(shopBId, { phoneNumberId: PHONE_ID_SHOP_B });

    const raw = buildTextWebhook({
      phoneNumberId: PHONE_ID_SHOP_A,
      wamid: "wamid.ambig1",
      from: "919999900000",
      text: "Send some dal and mystery box",
    });

    const res = await processWhatsAppWebhook(raw, signPayload(raw), {
      appSecret: TEST_SECRET,
      extractorFn: async () => ({
        isOrderIntent: true,
        customerName: null,
        deliveryDate: null,
        notes: null,
        items: [
          { productName: "Dal", quantity: null, unit: "kg", uncertain: true },
          { productName: "Mystery Box", quantity: 2, unit: "box", uncertain: false },
        ],
        uncertainFields: [],
      }),
    });

    expect(res.status).toBe(200);
    const inboxA = await listWhatsAppInbox(DEMO_SHOP_ID, "needs_attention");
    expect(inboxA).toHaveLength(1);
    expect(inboxA[0].processing_status).toBe("needs_attention");
    expect(inboxA[0].draft?.uncertain_fields.length).toBeGreaterThan(0);

    // Cross-shop isolation: Shop B sees 0 messages from Shop A and cannot confirm Shop A's draft
    expect(await listWhatsAppInbox(shopBId)).toHaveLength(0);
    await expect(
      confirmWhatsAppDraft(shopBId, inboxA[0].id, "other-user")
    ).rejects.toThrow("not found in shop");
  });
});
