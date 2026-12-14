-- ==============================================================================
-- DHANDLY — WhatsApp Inbound-Only Order Inbox Migration
-- Zero-Budget Meta WhatsApp Cloud API (Inbound Webhook + Pending Order Drafts)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.whatsapp_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  phone_number_id text NOT NULL UNIQUE,
  display_phone_number text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wa_conn_shop ON public.whatsapp_connections(shop_id);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  phone_number_id text NOT NULL,
  wamid text NOT NULL UNIQUE,
  sender_phone text NOT NULL,
  sender_name text,
  message_type text NOT NULL DEFAULT 'text',
  text_body text,
  message_timestamp timestamptz NOT NULL,
  processing_status text NOT NULL DEFAULT 'new'
    CHECK (processing_status IN ('new', 'extracted', 'needs_attention', 'reviewed', 'confirmed', 'ignored', 'error')),
  processing_error text,
  matched_customer_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_wa_msg_customer_same_shop FOREIGN KEY (shop_id, matched_customer_id)
    REFERENCES public.customers(shop_id, id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_wa_messages_shop_id ON public.whatsapp_messages(shop_id, id);
CREATE INDEX IF NOT EXISTS idx_wa_msg_shop_status ON public.whatsapp_messages(shop_id, processing_status, message_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_wa_msg_shop_sender ON public.whatsapp_messages(shop_id, sender_phone);

CREATE TABLE IF NOT EXISTS public.whatsapp_order_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  message_id uuid NOT NULL UNIQUE,
  customer_id uuid,
  extracted_customer_name text,
  extracted_customer_phone text,
  delivery_date date,
  notes text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  uncertain_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'dismissed')),
  confirmed_order_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_wa_draft_msg_same_shop FOREIGN KEY (shop_id, message_id)
    REFERENCES public.whatsapp_messages(shop_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_wa_draft_cust_same_shop FOREIGN KEY (shop_id, customer_id)
    REFERENCES public.customers(shop_id, id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_wa_drafts_shop_status ON public.whatsapp_order_drafts(shop_id, status, created_at DESC);

ALTER TABLE public.whatsapp_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_order_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS wa_connections_isolation ON public.whatsapp_connections;
CREATE POLICY wa_connections_isolation ON public.whatsapp_connections
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS wa_messages_isolation ON public.whatsapp_messages;
CREATE POLICY wa_messages_isolation ON public.whatsapp_messages
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS wa_drafts_isolation ON public.whatsapp_order_drafts;
CREATE POLICY wa_drafts_isolation ON public.whatsapp_order_drafts
  FOR ALL USING (public.is_shop_member(shop_id)) WITH CHECK (public.is_shop_member(shop_id));
