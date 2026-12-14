# DHANDLY — WhatsApp Inbound Order Inbox Test Report

## 1. Automated Tests Executed (`tests/whatsapp-inbound.test.ts`)

| Test Case | Status | Verification Scope |
|---|---|---|
| Valid GET webhook verification & invalid token rejection | **PASS** | `verifyWebhookChallenge` returns 200 + challenge on match, 403 on mismatch |
| Valid & invalid HMAC-SHA256 signature | **PASS** | `verifyMetaSignature` + `processWhatsAppWebhook` returns 401 on invalid signature |
| Malformed JSON & oversized payload (>256 KB) | **PASS** | Returns 400 for malformed JSON, 413 for oversized payload |
| Status events ignored & unknown `phone_number_id` | **PASS** | Delivery/read statuses ignored; unknown `phone_number_id` stores 0 records |
| Duplicate `wamid` delivery & draft-only guarantee | **PASS** | Second delivery deduplicated; 0 orders/invoices/stock changes before manual confirm; 0 `fetch` outbound calls |
| Manual confirmation execution | **PASS** | `confirmWhatsAppDraft` creates order and deducts stock |
| Ambiguous/unmatched items & cross-shop isolation | **PASS** | Flags `needs_attention`; Shop B sees 0 messages from Shop A and cannot confirm Shop A's draft |

## 2. Live Meta Cloud API Status

- **Not Yet Tested Against Live Meta Webhook:** Requires `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, applying `0004_whatsapp_inbound_inbox.sql` to Supabase, and configuring the callback URL in the Meta Developer App Dashboard.
