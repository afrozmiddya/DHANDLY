# DHANDLY — WhatsApp Inbound Order Inbox Setup Guide (₹0 Budget)

This guide explains how to connect Meta's official **WhatsApp Cloud API** to DHANDLY in **strictly inbound-only mode** using Meta's free developer test phone number.

---

## 1. Required Environment Variables

Add these two variables to `.env.local` (for local testing) and Vercel Project Settings (for production). **Never commit secrets to Git.**

- `WHATSAPP_VERIFY_TOKEN`: A random string you choose for Meta webhook verification.
- `WHATSAPP_APP_SECRET`: Your Meta App Secret (found in **Meta App Dashboard → App Settings → Basic**).

*(No WhatsApp outbound access token is required because DHANDLY never sends outbound WhatsApp messages.)*

---

## 2. Meta Developer Setup Steps

1. **Create or Select a Meta Developer App:**
   - Go to https://developers.facebook.com/apps and create a **Business** type app.
2. **Add the WhatsApp Product:**
   - Inside your app dashboard, click **Add Product → WhatsApp → Set up**.
3. **Obtain the Developer Test Phone Number & `phone_number_id`:**
   - Open **WhatsApp → API Setup**.
   - Note the **Phone number ID** (`metadata.phone_number_id`) shown under the test number.
4. **Add an Authorized Test Recipient:**
   - Under **To**, click **Manage phone number list** and add your personal WhatsApp number (verify via OTP).
5. **Apply Database Migration `0004`:**
   - Run `supabase/migrations/0004_whatsapp_inbound_inbox.sql` in your Supabase SQL Editor.
6. **Connect the `phone_number_id` in DHANDLY:**
   - Sign in to DHANDLY (`/app`), open **WhatsApp Inbox**, paste your Meta `phone_number_id`, and click **Connect WhatsApp Number**.
7. **Configure the Webhook Callback URL in Meta:**
   - In Meta App Dashboard → **WhatsApp → Configuration → Webhook → Edit**:
     - **Callback URL:** `https://dhandly.vercel.app/api/webhooks/whatsapp`
     - **Verify token:** The exact value of your `WHATSAPP_VERIFY_TOKEN`.
8. **Subscribe to the `messages` Webhook Field:**
   - Click **Webhook fields → Manage** and subscribe to **`messages`**.
9. **Send a Test Message:**
   - From your authorized test recipient phone, send a WhatsApp message to Meta's test number (e.g., *"5 kg Basmati Rice"*).
10. **Verify in DHANDLY:**
    - Open **WhatsApp Inbox** in `/app`, inspect the received message and pending AI-extracted order draft, adjust if needed, and click **Confirm & Create Order**.
