import { randomUUID } from "node:crypto";
import { getIntegrationStatus } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { getOrCreateShopDataset } from "@/lib/db/local-store";
import { computePayloadHash, DhandlyError } from "@/lib/db/repository";

export const CONFIRMATION_TTL_MS = 15 * 60 * 1000;

export const CONFIRMATION_GATED_ACTIONS = new Set([
  "product.update",
  "order.create",
  "order.repeat",
  "order.correct",
  "order.add_item",
  "payment.record",
  "payment.correct",
  "invoice.cancel",
  "return.create",
]);

export type PendingConfirmationStatus =
  | "pending"
  | "processing"
  | "confirmed"
  | "cancelled"
  | "expired"
  | "failed";

export interface PendingConfirmationRecord {
  token: string;
  shopId: string;
  userId: string;
  conversationId: string;
  actionName: string;
  description: string;
  validatedArgs: Record<string, unknown>;
  originalUserMessage?: string;
  payloadHash: string;
  preview: Record<string, unknown>;
  status: PendingConfirmationStatus;
  createdAt: string;
  expiresAt: string;
}

function confirmStorageKey(token: string): string {
  return `ai-confirm:${token}`;
}

function shouldUseLocalConfirmationStore(): boolean {
  const status = getIntegrationStatus();
  const schemaMissing = Boolean(
    (globalThis as { __dhandlySupabaseSchemaMissing?: boolean }).__dhandlySupabaseSchemaMissing
  );
  if (status.supabaseAdminConfigured && !schemaMissing) return false;
  if (status.localDemoEnabled || process.env.NODE_ENV === "test") return true;
  throw new DhandlyError("Supabase is not configured for confirmation storage.", "CONFIG_ERROR");
}

function getAdmin() {
  const client = createSupabaseAdminClient();
  if (!client) {
    throw new DhandlyError("Supabase admin client unavailable", "CONFIG_ERROR");
  }
  return client;
}

export async function createPendingConfirmation(params: {
  shopId: string;
  userId: string;
  conversationId: string;
  actionName: string;
  description: string;
  validatedArgs: Record<string, unknown>;
  originalUserMessage?: string;
  preview?: Record<string, unknown>;
  ttlMs?: number;
}): Promise<PendingConfirmationRecord> {
  const token = randomUUID();
  const now = Date.now();
  const ttl = Math.max(1000, params.ttlMs ?? CONFIRMATION_TTL_MS);
  const record: PendingConfirmationRecord = {
    token,
    shopId: params.shopId,
    userId: params.userId,
    conversationId: params.conversationId,
    actionName: params.actionName,
    description: params.description,
    validatedArgs: params.validatedArgs,
    originalUserMessage: params.originalUserMessage,
    payloadHash: computePayloadHash({
      actionName: params.actionName,
      validatedArgs: params.validatedArgs,
    }),
    preview: params.preview || {},
    status: "pending",
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttl).toISOString(),
  };

  const key = confirmStorageKey(token);

  if (shouldUseLocalConfirmationStore()) {
    const ds = getOrCreateShopDataset(params.shopId);
    ds.idempotencyKeys.set(key, record as unknown as Record<string, unknown>);
    return record;
  }

  const db = getAdmin();
  const { error } = await db.from("idempotency_keys").insert({
    shop_id: params.shopId,
    key,
    operation: "ai_confirmation",
    response: record as unknown as Record<string, unknown>,
  });
  if (error) {
    throw new DhandlyError(`Failed to persist confirmation token: ${error.message}`, "CONFLICT");
  }
  return record;
}

export async function getPendingConfirmation(
  shopId: string,
  token: string
): Promise<PendingConfirmationRecord | null> {
  const key = confirmStorageKey(token);
  if (shouldUseLocalConfirmationStore()) {
    const ds = getOrCreateShopDataset(shopId);
    const raw = ds.idempotencyKeys.get(key);
    return raw ? (raw as unknown as PendingConfirmationRecord) : null;
  }

  const db = getAdmin();
  const { data } = await db
    .from("idempotency_keys")
    .select("response")
    .eq("shop_id", shopId)
    .eq("key", key)
    .eq("operation", "ai_confirmation")
    .maybeSingle();

  return (data?.response as PendingConfirmationRecord | undefined) || null;
}

export async function claimPendingConfirmation(params: {
  shopId: string;
  userId: string;
  conversationId?: string;
  token: string;
  expectedActionName?: string;
}): Promise<PendingConfirmationRecord> {
  const cleanToken = params.token.trim();
  if (!cleanToken) {
    throw new DhandlyError("Confirmation token is required.", "VALIDATION");
  }

  const key = confirmStorageKey(cleanToken);

  if (shouldUseLocalConfirmationStore()) {
    const ds = getOrCreateShopDataset(params.shopId);
    const record = ds.idempotencyKeys.get(key) as unknown as PendingConfirmationRecord | undefined;
    if (!record) {
      throw new DhandlyError("Invalid confirmation token.", "FORBIDDEN");
    }
    if (record.shopId !== params.shopId || record.userId !== params.userId) {
      throw new DhandlyError("Confirmation token is not valid for this user or shop.", "FORBIDDEN");
    }
    if (params.conversationId && record.conversationId !== params.conversationId) {
      throw new DhandlyError("Confirmation token does not belong to this conversation.", "FORBIDDEN");
    }
    if (params.expectedActionName && record.actionName !== params.expectedActionName) {
      throw new DhandlyError("Confirmation token action mismatch.", "FORBIDDEN");
    }
    const expectedHash = computePayloadHash({
      actionName: record.actionName,
      validatedArgs: record.validatedArgs,
    });
    if (record.payloadHash !== expectedHash) {
      throw new DhandlyError("Confirmation payload integrity check failed.", "FORBIDDEN");
    }
    if (record.status === "cancelled") {
      throw new DhandlyError("This pending action was already cancelled.", "CONFLICT");
    }
    if (record.status === "confirmed" || record.status === "processing") {
      throw new DhandlyError("This confirmation token has already been used.", "CONFLICT");
    }
    if (record.status === "expired" || Date.now() > Date.parse(record.expiresAt)) {
      record.status = "expired";
      ds.idempotencyKeys.set(key, record as unknown as Record<string, unknown>);
      throw new DhandlyError("Confirmation token has expired. Please request the action again.", "VALIDATION");
    }
    if (record.status !== "pending") {
      throw new DhandlyError("Confirmation token is no longer pending.", "CONFLICT");
    }
    record.status = "processing";
    ds.idempotencyKeys.set(key, record as unknown as Record<string, unknown>);
    return { ...record };
  }

  const db = getAdmin();
  const existing = await getPendingConfirmation(params.shopId, cleanToken);
  if (!existing) {
    throw new DhandlyError("Invalid confirmation token.", "FORBIDDEN");
  }
  if (existing.shopId !== params.shopId || existing.userId !== params.userId) {
    throw new DhandlyError("Confirmation token is not valid for this user or shop.", "FORBIDDEN");
  }
  if (params.conversationId && existing.conversationId !== params.conversationId) {
    throw new DhandlyError("Confirmation token does not belong to this conversation.", "FORBIDDEN");
  }
  if (params.expectedActionName && existing.actionName !== params.expectedActionName) {
    throw new DhandlyError("Confirmation token action mismatch.", "FORBIDDEN");
  }
  const expectedHash = computePayloadHash({
    actionName: existing.actionName,
    validatedArgs: existing.validatedArgs,
  });
  if (existing.payloadHash !== expectedHash) {
    throw new DhandlyError("Confirmation payload integrity check failed.", "FORBIDDEN");
  }
  if (existing.status === "cancelled") {
    throw new DhandlyError("This pending action was already cancelled.", "CONFLICT");
  }
  if (existing.status === "confirmed" || existing.status === "processing") {
    throw new DhandlyError("This confirmation token has already been used.", "CONFLICT");
  }
  if (existing.status === "expired" || Date.now() > Date.parse(existing.expiresAt)) {
    await db
      .from("idempotency_keys")
      .update({ response: { ...existing, status: "expired" } })
      .eq("shop_id", params.shopId)
      .eq("key", key)
      .eq("response->>status", "pending");
    throw new DhandlyError("Confirmation token has expired. Please request the action again.", "VALIDATION");
  }

  const { data: claimed, error: claimError } = await db
    .from("idempotency_keys")
    .update({ response: { ...existing, status: "processing" } })
    .eq("shop_id", params.shopId)
    .eq("key", key)
    .eq("response->>status", "pending")
    .select("response")
    .maybeSingle();

  if (claimError || !claimed?.response) {
    throw new DhandlyError("This confirmation token has already been used.", "CONFLICT");
  }

  return claimed.response as PendingConfirmationRecord;
}

export async function finalizePendingConfirmation(params: {
  shopId: string;
  token: string;
  status: "confirmed" | "cancelled" | "failed" | "expired";
}): Promise<void> {
  const key = confirmStorageKey(params.token.trim());
  if (shouldUseLocalConfirmationStore()) {
    const ds = getOrCreateShopDataset(params.shopId);
    const existing = ds.idempotencyKeys.get(key) as unknown as PendingConfirmationRecord | undefined;
    if (existing) {
      existing.status = params.status;
      ds.idempotencyKeys.set(key, existing as unknown as Record<string, unknown>);
    }
    return;
  }

  const db = getAdmin();
  const existing = await getPendingConfirmation(params.shopId, params.token.trim());
  if (!existing) return;
  await db
    .from("idempotency_keys")
    .update({ response: { ...existing, status: params.status } })
    .eq("shop_id", params.shopId)
    .eq("key", key);
}
