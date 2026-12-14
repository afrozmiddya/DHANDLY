# DHANDLY — WhatsApp Inbound Integration Security Audit

## 1. Security Controls Implemented

- **GET Verification (`verifyWebhookChallenge`):** Validates `hub.mode === "subscribe"` and compares `hub.verify_token` against `WHATSAPP_VERIFY_TOKEN` using `crypto.timingSafeEqual`.
- **POST Signature Verification (`verifyMetaSignature`):** Reads the raw request body (`await req.text()`) before JSON parsing and verifies `X-Hub-Signature-256` using HMAC-SHA256 (`WHATSAPP_APP_SECRET`) + `crypto.timingSafeEqual`.
- **Payload Size & Schema Guards:** Rejects payloads exceeding `256 KB` (`HTTP 413`), malformed JSON (`HTTP 400`), and invalid Meta structures (`HTTP 400`) via Zod (`MetaWebhookSchema`).
- **Multi-Shop Isolation:** Resolves `shop_id` strictly from `whatsapp_connections.phone_number_id` in the database; ignores any `shop_id` in incoming payloads. All tables (`whatsapp_connections`, `whatsapp_messages`, `whatsapp_order_drafts`) enforce `shop_id` and Supabase RLS (`public.is_shop_member(shop_id)`), plus composite same-shop foreign keys.
- **Idempotency:** Enforces unique `wamid` on `whatsapp_messages` so Meta retries never create duplicate inbox entries or drafts.
- **Draft-Only AI Extraction:** AI extraction never calls `order.create` or modifies stock/invoices/ledgers. Orders are created only when an authenticated shop owner explicitly clicks **Confirm & Create Order** (`POST /api/whatsapp/inbox` with `action: "confirm"`).
- **Zero Outbound Calls:** No `graph.facebook.com` outbound messaging client or token exists in the codebase.
