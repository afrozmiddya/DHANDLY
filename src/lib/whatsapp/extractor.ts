import { z } from "zod";
import { getEnv, getIntegrationStatus } from "@/lib/env";
import type { Product, WhatsAppDraftItem } from "@/lib/types";

export const ExtractedItemSchema = z.object({
  productName: z.string().min(1),
  quantity: z.number().finite().positive().nullable().default(null),
  unit: z.string().nullable().default(null),
  uncertain: z.boolean().default(false),
});

export const ExtractedOrderSchema = z.object({
  isOrderIntent: z.boolean().default(false),
  customerName: z.string().nullable().default(null),
  deliveryDate: z.string().nullable().default(null),
  notes: z.string().nullable().default(null),
  items: z.array(ExtractedItemSchema).default([]),
  uncertainFields: z.array(z.string()).default([]),
});

export type ExtractedOrderRaw = z.infer<typeof ExtractedOrderSchema>;

export interface OrderExtractionResult {
  isOrderIntent: boolean;
  customerName: string | null;
  deliveryDate: string | null;
  notes: string | null;
  items: WhatsAppDraftItem[];
  uncertainFields: string[];
  needsAttention: boolean;
}

export type AiExtractorFn = (params: {
  textBody: string;
  catalogueNames: string[];
}) => Promise<ExtractedOrderRaw>;

async function defaultGeminiExtractor(params: {
  textBody: string;
  catalogueNames: string[];
}): Promise<ExtractedOrderRaw> {
  const status = getIntegrationStatus();
  const env = getEnv();

  if (!status.aiConfigured || status.aiProvider !== "google") {
    return {
      isOrderIntent: false,
      customerName: null,
      deliveryDate: null,
      notes: "AI provider not configured; manual review required.",
      items: [],
      uncertainFields: ["ai_unavailable"],
    };
  }

  const model = env.aiModel || "gemini-3.5-flash-lite";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.geminiApiKey}`;

  const prompt = [
    "You are an order-extraction parser for a retail/wholesale shop WhatsApp inbox.",
    "Extract ONLY what is explicitly stated in the incoming message. NEVER invent products, prices, or quantities.",
    "If a quantity or unit is missing or ambiguous, set quantity to null and mark uncertain=true.",
    "Return ONLY valid JSON matching this schema:",
    "{",
    '  "isOrderIntent": boolean,',
    '  "customerName": string | null,',
    '  "deliveryDate": string | null (YYYY-MM-DD if stated, else null),',
    '  "notes": string | null,',
    '  "items": [{ "productName": string, "quantity": number | null, "unit": string | null, "uncertain": boolean }],',
    '  "uncertainFields": string[]',
    "}",
    `Shop product catalogue (for reference): ${params.catalogueNames.slice(0, 40).join(", ") || "None"}`,
    `Incoming message: ${params.textBody}`,
  ].join("\n");

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini extraction failed (${res.status})`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "{}";
  const parsed = JSON.parse(rawText);
  return ExtractedOrderSchema.parse(parsed);
}

export function matchCatalogueProducts(
  extracted: ExtractedOrderRaw,
  catalogue: Product[]
): OrderExtractionResult {
  const uncertainFields = new Set<string>(extracted.uncertainFields);
  const items: WhatsAppDraftItem[] = extracted.items.map((raw) => {
    const q = raw.productName.trim().toLowerCase();
    const exact = catalogue.filter((p) => p.is_active && p.name.toLowerCase() === q);
    const partial =
      exact.length > 0
        ? exact
        : catalogue.filter((p) => p.is_active && p.name.toLowerCase().includes(q));

    let matchStatus: WhatsAppDraftItem["match_status"] = "unmatched";
    let matchedProductId: string | null = null;
    let matchedProductName: string | null = null;

    if (partial.length === 1) {
      matchStatus = "matched";
      matchedProductId = partial[0].id;
      matchedProductName = partial[0].name;
    } else if (partial.length > 1) {
      matchStatus = "ambiguous";
      uncertainFields.add(`product:${raw.productName}`);
    } else {
      matchStatus = "unmatched";
      uncertainFields.add(`product:${raw.productName}`);
    }

    const qtyMissing = raw.quantity === null || raw.quantity <= 0;
    if (qtyMissing) {
      uncertainFields.add(`quantity:${raw.productName}`);
    }

    const isUncertain = raw.uncertain || matchStatus !== "matched" || qtyMissing;
    return {
      extracted_name: raw.productName,
      quantity: raw.quantity,
      unit: raw.unit || (partial.length === 1 ? partial[0].unit : null),
      matched_product_id: matchedProductId,
      matched_product_name: matchedProductName,
      match_status: matchStatus,
      uncertain: isUncertain,
    };
  });

  const needsAttention =
    !extracted.isOrderIntent ||
    items.length === 0 ||
    uncertainFields.size > 0 ||
    items.some((i) => i.uncertain);

  return {
    isOrderIntent: extracted.isOrderIntent,
    customerName: extracted.customerName,
    deliveryDate: extracted.deliveryDate,
    notes: extracted.notes,
    items,
    uncertainFields: Array.from(uncertainFields),
    needsAttention,
  };
}

export async function extractWhatsAppOrderDraft(
  params: {
    textBody: string;
    catalogue: Product[];
  },
  extractorFn: AiExtractorFn = defaultGeminiExtractor
): Promise<OrderExtractionResult> {
  const raw = await extractorFn({
    textBody: params.textBody,
    catalogueNames: params.catalogue.map((p) => `${p.name} (${p.unit})`),
  });
  return matchCatalogueProducts(raw, params.catalogue);
}
