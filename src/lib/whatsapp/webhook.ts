import crypto from "node:crypto";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { listProducts } from "@/lib/db/repository";
import { extractWhatsAppOrderDraft, type AiExtractorFn } from "@/lib/whatsapp/extractor";
import {
  matchCustomerByPhone,
  resolveShopByPhoneNumberId,
  saveInboundWhatsAppRecord,
} from "@/lib/whatsapp/repository";

export const MAX_WEBHOOK_BYTES = 256 * 1024; // 256 KB

const MetaMessageSchema = z.object({
  from: z.string().min(1),
  id: z.string().min(1),
  timestamp: z.string().min(1),
  type: z.string().min(1),
  text: z.object({ body: z.string() }).optional(),
});

const MetaChangeValueSchema = z.object({
  messaging_product: z.string().optional(),
  metadata: z
    .object({
      display_phone_number: z.string().optional(),
      phone_number_id: z.string().min(1),
    })
    .optional(),
  contacts: z
    .array(
      z.object({
        wa_id: z.string().optional(),
        profile: z.object({ name: z.string().optional() }).optional(),
      })
    )
    .optional(),
  messages: z.array(MetaMessageSchema).optional(),
  statuses: z.array(z.unknown()).optional(),
});

export const MetaWebhookSchema = z.object({
  object: z.string(),
  entry: z
    .array(
      z.object({
        id: z.string().optional(),
        changes: z.array(
          z.object({
            field: z.string().optional(),
            value: MetaChangeValueSchema,
          })
        ),
      })
    )
    .default([]),
});

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyWebhookChallenge(
  params: URLSearchParams,
  expectedToken = getEnv().whatsappVerifyToken
): { ok: boolean; status: number; body: string } {
  const mode = params.get("hub.mode") || "";
  const token = params.get("hub.verify_token") || "";
  const challenge = params.get("hub.challenge") || "";

  if (!expectedToken) {
    return { ok: false, status: 503, body: "Webhook verify token not configured" };
  }
  if (mode === "subscribe" && challenge && timingSafeEqualStr(token, expectedToken)) {
    return { ok: true, status: 200, body: challenge };
  }
  return { ok: false, status: 403, body: "Forbidden" };
}

export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret = getEnv().whatsappAppSecret
): boolean {
  if (!appSecret || !signatureHeader) return false;
  if (!signatureHeader.startsWith("sha256=")) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return timingSafeEqualStr(signatureHeader, expected);
}

export interface WebhookProcessResult {
  status: number;
  body: {
    ok: boolean;
    processed?: number;
    duplicates?: number;
    ignored?: number;
    error?: string;
  };
}

export async function processWhatsAppWebhook(
  rawBody: string,
  signatureHeader: string | null,
  opts?: {
    appSecret?: string;
    extractorFn?: AiExtractorFn;
  }
): Promise<WebhookProcessResult> {
  if (Buffer.byteLength(rawBody, "utf8") > MAX_WEBHOOK_BYTES) {
    return { status: 413, body: { ok: false, error: "Payload too large" } };
  }

  const secret = opts?.appSecret ?? getEnv().whatsappAppSecret;
  if (!secret) {
    return { status: 503, body: { ok: false, error: "WhatsApp App Secret not configured" } };
  }

  if (!verifyMetaSignature(rawBody, signatureHeader, secret)) {
    return { status: 401, body: { ok: false, error: "Invalid signature" } };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { ok: false, error: "Malformed JSON" } };
  }

  const parsed = MetaWebhookSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return { status: 400, body: { ok: false, error: "Invalid webhook payload structure" } };
  }

  if (parsed.data.object !== "whatsapp_business_account") {
    return { status: 200, body: { ok: true, processed: 0, ignored: 1 } };
  }

  let processed = 0;
  let duplicates = 0;
  let ignored = 0;

  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      const value = change.value;

      // Ignore delivery/read/status events for order capture
      if (!value.messages || value.messages.length === 0) {
        if (value.statuses && value.statuses.length > 0) {
          ignored += value.statuses.length;
        }
        continue;
      }

      const phoneNumberId = value.metadata?.phone_number_id;
      if (!phoneNumberId) {
        ignored += value.messages.length;
        continue;
      }

      // Resolve shop strictly from registered phone_number_id (never trust payload shop_id)
      const shopId = await resolveShopByPhoneNumberId(phoneNumberId);
      if (!shopId) {
        ignored += value.messages.length;
        continue;
      }

      const contactNameMap = new Map<string, string>();
      for (const c of value.contacts || []) {
        if (c.wa_id && c.profile?.name) {
          contactNameMap.set(c.wa_id, c.profile.name);
        }
      }

      const catalogue = await listProducts(shopId);

      for (const msg of value.messages) {
        const tsSeconds = Number(msg.timestamp);
        const isoTs = Number.isFinite(tsSeconds)
          ? new Date(tsSeconds * 1000).toISOString()
          : new Date().toISOString();

        const senderName = contactNameMap.get(msg.from) || null;
        const matchedCustomer = await matchCustomerByPhone(shopId, msg.from);

        if (msg.type !== "text" || !msg.text?.body?.trim()) {
          const saved = await saveInboundWhatsAppRecord({
            shopId,
            phoneNumberId,
            wamid: msg.id,
            senderPhone: msg.from,
            senderName,
            messageType: msg.type,
            textBody: null,
            messageTimestamp: isoTs,
            matchedCustomerId: matchedCustomer?.id ?? null,
            processingStatus: "needs_attention",
            processingError: `Unsupported message type: ${msg.type}`,
            draft: null,
          });
          if (saved.duplicate) duplicates += 1;
          else processed += 1;
          continue;
        }

        const textBody = msg.text.body.trim();
        try {
          const extraction = await extractWhatsAppOrderDraft(
            { textBody, catalogue },
            opts?.extractorFn
          );

          const saved = await saveInboundWhatsAppRecord({
            shopId,
            phoneNumberId,
            wamid: msg.id,
            senderPhone: msg.from,
            senderName,
            messageType: "text",
            textBody,
            messageTimestamp: isoTs,
            matchedCustomerId: matchedCustomer?.id ?? null,
            processingStatus: extraction.needsAttention ? "needs_attention" : "extracted",
            draft: {
              extractedCustomerName: extraction.customerName || senderName,
              extractedCustomerPhone: msg.from,
              deliveryDate: extraction.deliveryDate,
              notes: extraction.notes,
              items: extraction.items,
              uncertainFields: extraction.uncertainFields,
            },
          });

          if (saved.duplicate) duplicates += 1;
          else processed += 1;
        } catch (err) {
          const saved = await saveInboundWhatsAppRecord({
            shopId,
            phoneNumberId,
            wamid: msg.id,
            senderPhone: msg.from,
            senderName,
            messageType: "text",
            textBody,
            messageTimestamp: isoTs,
            matchedCustomerId: matchedCustomer?.id ?? null,
            processingStatus: "error",
            processingError: err instanceof Error ? err.message : "Extraction error",
            draft: null,
          });
          if (saved.duplicate) duplicates += 1;
          else processed += 1;
        }
      }
    }
  }

  return { status: 200, body: { ok: true, processed, duplicates, ignored } };
}
