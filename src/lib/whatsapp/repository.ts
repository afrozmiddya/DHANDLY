import { randomUUID } from "node:crypto";
import { getIntegrationStatus } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import {
  createOrderTransaction,
  DhandlyError,
  getShopById,
  listCustomers,
  logActivity,
} from "@/lib/db/repository";
import { saveCustomerMemory } from "@/lib/geniffy/memory";
import type {
  WhatsAppConnection,
  WhatsAppDraftItem,
  WhatsAppInboxMessage,
  WhatsAppOrderDraft,
} from "@/lib/types";

interface LocalWaStore {
  connections: WhatsAppConnection[];
  messages: WhatsAppInboxMessage[];
  drafts: WhatsAppOrderDraft[];
}

const globalForWa = globalThis as unknown as { __dhandlyWaStore?: LocalWaStore };

function getWaStore(): LocalWaStore {
  if (!globalForWa.__dhandlyWaStore) {
    globalForWa.__dhandlyWaStore = { connections: [], messages: [], drafts: [] };
  }
  return globalForWa.__dhandlyWaStore;
}

export function resetLocalWaStore() {
  globalForWa.__dhandlyWaStore = { connections: [], messages: [], drafts: [] };
}

function shouldUseLocal(): boolean {
  const status = getIntegrationStatus();
  const schemaMissing = (globalThis as { __dhandlySupabaseSchemaMissing?: boolean })
    .__dhandlySupabaseSchemaMissing;
  if (status.supabaseAdminConfigured && !schemaMissing) return false;
  if (status.localDemoEnabled || process.env.NODE_ENV === "test") return true;
  throw new DhandlyError("Supabase is not configured.", "CONFIG_ERROR");
}

function getAdmin() {
  const client = createSupabaseAdminClient();
  if (!client) throw new DhandlyError("Supabase admin client unavailable", "CONFIG_ERROR");
  return client;
}

function isMissingWaTable(msg?: string): boolean {
  if (!msg) return false;
  return msg.includes("schema cache") || msg.includes("does not exist") || msg.includes("relation");
}

export function normalizePhoneDigits(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export async function resolveShopByPhoneNumberId(phoneNumberId: string): Promise<string | null> {
  if (shouldUseLocal()) {
    const conn = getWaStore().connections.find(
      (c) => c.phone_number_id === phoneNumberId && c.is_active
    );
    return conn?.shop_id ?? null;
  }

  const db = getAdmin();
  const { data, error } = await db
    .from("whatsapp_connections")
    .select("shop_id")
    .eq("phone_number_id", phoneNumberId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) {
    if (isMissingWaTable(error.message)) return null;
    throw new Error(error.message);
  }
  return data?.shop_id ?? null;
}

export async function listWhatsAppConnections(shopId: string): Promise<WhatsAppConnection[]> {
  if (shouldUseLocal()) {
    return getWaStore().connections.filter((c) => c.shop_id === shopId);
  }
  const db = getAdmin();
  const { data, error } = await db
    .from("whatsapp_connections")
    .select("*")
    .eq("shop_id", shopId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingWaTable(error.message)) return [];
    throw new Error(error.message);
  }
  return data || [];
}

export async function upsertWhatsAppConnection(
  shopId: string,
  input: { phoneNumberId: string; displayPhoneNumber?: string; isActive?: boolean }
): Promise<WhatsAppConnection> {
  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const store = getWaStore();
    const conflict = store.connections.find(
      (c) => c.phone_number_id === input.phoneNumberId && c.shop_id !== shopId
    );
    if (conflict) {
      throw new DhandlyError("This WhatsApp Phone Number ID is already connected to another shop.", "CONFLICT");
    }
    const existing = store.connections.find(
      (c) => c.phone_number_id === input.phoneNumberId && c.shop_id === shopId
    );
    if (existing) {
      existing.display_phone_number = input.displayPhoneNumber ?? existing.display_phone_number;
      existing.is_active = input.isActive ?? true;
      existing.updated_at = now;
      return existing;
    }
    const conn: WhatsAppConnection = {
      id: randomUUID(),
      shop_id: shopId,
      phone_number_id: input.phoneNumberId.trim(),
      display_phone_number: input.displayPhoneNumber?.trim() || null,
      is_active: input.isActive ?? true,
      created_at: now,
      updated_at: now,
    };
    store.connections.push(conn);
    return conn;
  }

  const db = getAdmin();
  const { data: existingOther } = await db
    .from("whatsapp_connections")
    .select("shop_id")
    .eq("phone_number_id", input.phoneNumberId)
    .neq("shop_id", shopId)
    .maybeSingle();
  if (existingOther) {
    throw new DhandlyError("This WhatsApp Phone Number ID is already connected to another shop.", "CONFLICT");
  }

  const { data, error } = await db
    .from("whatsapp_connections")
    .upsert(
      {
        shop_id: shopId,
        phone_number_id: input.phoneNumberId.trim(),
        display_phone_number: input.displayPhoneNumber?.trim() || null,
        is_active: input.isActive ?? true,
        updated_at: now,
      },
      { onConflict: "phone_number_id" }
    )
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function matchCustomerByPhone(shopId: string, senderPhone: string) {
  const target = normalizePhoneDigits(senderPhone);
  if (!target) return null;
  const customers = await listCustomers(shopId);
  return customers.find((c) => normalizePhoneDigits(c.phone) === target) || null;
}

export async function saveInboundWhatsAppRecord(input: {
  shopId: string;
  phoneNumberId: string;
  wamid: string;
  senderPhone: string;
  senderName: string | null;
  messageType: string;
  textBody: string | null;
  messageTimestamp: string;
  matchedCustomerId: string | null;
  processingStatus: WhatsAppInboxMessage["processing_status"];
  processingError?: string | null;
  draft?: {
    extractedCustomerName: string | null;
    extractedCustomerPhone: string | null;
    deliveryDate: string | null;
    notes: string | null;
    items: WhatsAppDraftItem[];
    uncertainFields: string[];
  } | null;
}): Promise<{ duplicate: boolean; message?: WhatsAppInboxMessage }> {
  const now = new Date().toISOString();

  if (shouldUseLocal()) {
    const store = getWaStore();
    if (store.messages.some((m) => m.wamid === input.wamid)) {
      return { duplicate: true };
    }
    const msgId = randomUUID();
    const msg: WhatsAppInboxMessage = {
      id: msgId,
      shop_id: input.shopId,
      phone_number_id: input.phoneNumberId,
      wamid: input.wamid,
      sender_phone: input.senderPhone,
      sender_name: input.senderName,
      message_type: input.messageType,
      text_body: input.textBody,
      message_timestamp: input.messageTimestamp,
      processing_status: input.processingStatus,
      processing_error: input.processingError ?? null,
      matched_customer_id: input.matchedCustomerId,
      created_at: now,
      updated_at: now,
    };
    store.messages.unshift(msg);

    if (input.draft) {
      const draft: WhatsAppOrderDraft = {
        id: randomUUID(),
        shop_id: input.shopId,
        message_id: msgId,
        customer_id: input.matchedCustomerId,
        extracted_customer_name: input.draft.extractedCustomerName,
        extracted_customer_phone: input.draft.extractedCustomerPhone,
        delivery_date: input.draft.deliveryDate,
        notes: input.draft.notes,
        items: input.draft.items,
        uncertain_fields: input.draft.uncertainFields,
        status: "pending",
        confirmed_order_id: null,
        created_at: now,
        updated_at: now,
      };
      store.drafts.unshift(draft);
      msg.draft = draft;
    }
    return { duplicate: false, message: msg };
  }

  const db = getAdmin();
  const { data: existing } = await db
    .from("whatsapp_messages")
    .select("id")
    .eq("wamid", input.wamid)
    .maybeSingle();
  if (existing) return { duplicate: true };

  const { data: msgRow, error: mErr } = await db
    .from("whatsapp_messages")
    .insert({
      shop_id: input.shopId,
      phone_number_id: input.phoneNumberId,
      wamid: input.wamid,
      sender_phone: input.senderPhone,
      sender_name: input.senderName,
      message_type: input.messageType,
      text_body: input.textBody,
      message_timestamp: input.messageTimestamp,
      processing_status: input.processingStatus,
      processing_error: input.processingError ?? null,
      matched_customer_id: input.matchedCustomerId,
    })
    .select("*")
    .single();
  if (mErr) {
    if (mErr.code === "23505") return { duplicate: true };
    throw new Error(mErr.message);
  }

  let draftRow: WhatsAppOrderDraft | null = null;
  if (input.draft) {
    const { data: dRow, error: dErr } = await db
      .from("whatsapp_order_drafts")
      .insert({
        shop_id: input.shopId,
        message_id: msgRow.id,
        customer_id: input.matchedCustomerId,
        extracted_customer_name: input.draft.extractedCustomerName,
        extracted_customer_phone: input.draft.extractedCustomerPhone,
        delivery_date: input.draft.deliveryDate,
        notes: input.draft.notes,
        items: input.draft.items,
        uncertain_fields: input.draft.uncertainFields,
        status: "pending",
      })
      .select("*")
      .single();
    if (dErr) throw new Error(dErr.message);
    draftRow = dRow;
  }

  return { duplicate: false, message: { ...msgRow, draft: draftRow } };
}

export async function listWhatsAppInbox(
  shopId: string,
  filter: "all" | "new" | "drafts" | "reviewed" | "needs_attention" = "all"
): Promise<WhatsAppInboxMessage[]> {
  let messages: WhatsAppInboxMessage[] = [];
  const customers = await listCustomers(shopId);
  const custMap = new Map(customers.map((c) => [c.id, c.name]));

  if (shouldUseLocal()) {
    const store = getWaStore();
    const draftMap = new Map(store.drafts.filter((d) => d.shop_id === shopId).map((d) => [d.message_id, d]));
    messages = store.messages
      .filter((m) => m.shop_id === shopId)
      .map((m) => ({
        ...m,
        matched_customer_name: m.matched_customer_id ? custMap.get(m.matched_customer_id) || null : null,
        draft: draftMap.get(m.id) || null,
      }));
  } else {
    const db = getAdmin();
    const [{ data: msgRows, error: mErr }, { data: draftRows }] = await Promise.all([
      db.from("whatsapp_messages").select("*").eq("shop_id", shopId).order("message_timestamp", { ascending: false }).limit(100),
      db.from("whatsapp_order_drafts").select("*").eq("shop_id", shopId),
    ]);
    if (mErr) {
      if (isMissingWaTable(mErr.message)) return [];
      throw new Error(mErr.message);
    }
    const draftMap = new Map((draftRows || []).map((d) => [d.message_id, d]));
    messages = (msgRows || []).map((m) => ({
      ...m,
      matched_customer_name: m.matched_customer_id ? custMap.get(m.matched_customer_id) || null : null,
      draft: draftMap.get(m.id) || null,
    }));
  }

  return messages.filter((m) => {
    if (filter === "new") return m.processing_status === "new";
    if (filter === "drafts") return Boolean(m.draft && m.draft.status === "pending");
    if (filter === "reviewed") return m.processing_status === "reviewed" || m.processing_status === "confirmed";
    if (filter === "needs_attention") return m.processing_status === "needs_attention" || m.processing_status === "error";
    return true;
  });
}

export async function updateWhatsAppDraft(
  shopId: string,
  messageId: string,
  patch: {
    customerId?: string | null;
    items?: WhatsAppDraftItem[];
    deliveryDate?: string | null;
    notes?: string | null;
    status?: "pending" | "dismissed";
  }
): Promise<WhatsAppOrderDraft> {
  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const store = getWaStore();
    const msg = store.messages.find((m) => m.id === messageId && m.shop_id === shopId);
    const draft = store.drafts.find((d) => d.message_id === messageId && d.shop_id === shopId);
    if (!msg || !draft) throw new DhandlyError("WhatsApp draft not found in shop.", "NOT_FOUND");
    if (patch.customerId !== undefined) {
      draft.customer_id = patch.customerId;
      msg.matched_customer_id = patch.customerId;
    }
    if (patch.items !== undefined) draft.items = patch.items;
    if (patch.deliveryDate !== undefined) draft.delivery_date = patch.deliveryDate;
    if (patch.notes !== undefined) draft.notes = patch.notes;
    if (patch.status !== undefined) {
      draft.status = patch.status;
      if (patch.status === "dismissed") msg.processing_status = "reviewed";
    }
    draft.updated_at = now;
    msg.updated_at = now;
    return draft;
  }

  const db = getAdmin();
  const { data: draft, error } = await db
    .from("whatsapp_order_drafts")
    .update({
      ...(patch.customerId !== undefined ? { customer_id: patch.customerId } : {}),
      ...(patch.items !== undefined ? { items: patch.items } : {}),
      ...(patch.deliveryDate !== undefined ? { delivery_date: patch.deliveryDate } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      updated_at: now,
    })
    .eq("message_id", messageId)
    .eq("shop_id", shopId)
    .select("*")
    .maybeSingle();
  if (error || !draft) throw new DhandlyError("WhatsApp draft not found in shop.", "NOT_FOUND");

  if (patch.customerId !== undefined || patch.status === "dismissed") {
    await db
      .from("whatsapp_messages")
      .update({
        ...(patch.customerId !== undefined ? { matched_customer_id: patch.customerId } : {}),
        ...(patch.status === "dismissed" ? { processing_status: "reviewed" } : {}),
        updated_at: now,
      })
      .eq("id", messageId)
      .eq("shop_id", shopId);
  }
  return draft;
}

export async function confirmWhatsAppDraft(
  shopId: string,
  messageId: string,
  userId: string,
  override?: {
    customerId?: string;
    items?: Array<{ productId: string; quantity: number }>;
    deliveryDate?: string;
    notes?: string;
  }
) {
  const inbox = await listWhatsAppInbox(shopId, "all");
  const msg = inbox.find((m) => m.id === messageId);
  if (!msg || !msg.draft) throw new DhandlyError("WhatsApp draft not found in shop.", "NOT_FOUND");
  if (msg.draft.status === "confirmed") {
    throw new DhandlyError("This WhatsApp draft has already been confirmed.", "CONFLICT");
  }

  const customerId = override?.customerId || msg.draft.customer_id;
  if (!customerId) {
    throw new DhandlyError("Please select an existing customer before confirming.", "VALIDATION");
  }

  const resolvedItems =
    override?.items ||
    msg.draft.items
      .filter((i) => i.matched_product_id && i.quantity && i.quantity > 0)
      .map((i) => ({ productId: i.matched_product_id!, quantity: i.quantity! }));

  if (resolvedItems.length === 0) {
    throw new DhandlyError("Select at least one valid product and positive quantity.", "VALIDATION");
  }

  const orderResult = await createOrderTransaction({
    shopId,
    customerId,
    items: resolvedItems,
    deliveryDate: override?.deliveryDate || msg.draft.delivery_date || undefined,
    notes: override?.notes || msg.draft.notes || `WhatsApp inbound (${msg.wamid})`,
    source: "chat",
    idempotencyKey: `wa-confirm-${msg.wamid}`,
  });

  const now = new Date().toISOString();
  if (shouldUseLocal()) {
    const store = getWaStore();
    const localDraft = store.drafts.find((d) => d.id === msg.draft!.id);
    const localMsg = store.messages.find((m) => m.id === msg.id);
    if (localDraft) {
      localDraft.status = "confirmed";
      localDraft.confirmed_order_id = orderResult.orderId;
      localDraft.customer_id = customerId;
      localDraft.updated_at = now;
    }
    if (localMsg) {
      localMsg.processing_status = "confirmed";
      localMsg.matched_customer_id = customerId;
      localMsg.updated_at = now;
    }
  } else {
    const db = getAdmin();
    await db
      .from("whatsapp_order_drafts")
      .update({
        status: "confirmed",
        confirmed_order_id: orderResult.orderId,
        customer_id: customerId,
        updated_at: now,
      })
      .eq("id", msg.draft.id)
      .eq("shop_id", shopId);
    await db
      .from("whatsapp_messages")
      .update({ processing_status: "confirmed", matched_customer_id: customerId, updated_at: now })
      .eq("id", msg.id)
      .eq("shop_id", shopId);
  }

  await logActivity(shopId, {
    actorUserId: userId,
    actionType: "whatsapp.draft_confirmed",
    entityType: "order",
    entityId: orderResult.orderId,
    summary: `Confirmed WhatsApp order ${orderResult.orderNumber} (₹${orderResult.totalAmount})`,
  });

  const shop = await getShopById(shopId);
  const customers = await listCustomers(shopId);
  const cust = customers.find((c) => c.id === customerId);
  if (shop && cust) {
    await saveCustomerMemory({
      shopId,
      spaceId: shop.geniffy_space_id,
      customerId: cust.id,
      customerName: cust.name,
      entityType: "order",
      entityId: orderResult.orderId,
      summary: `WhatsApp Order ${orderResult.orderNumber}: ${orderResult.items.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(", ")}. Total ₹${orderResult.totalAmount}.`,
    });
  }

  return orderResult;
}
