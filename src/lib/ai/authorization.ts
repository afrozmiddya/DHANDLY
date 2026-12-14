import type { Customer } from "@/lib/types";

export interface AuthorizationCheckResult {
  ok: boolean;
  reason?: string;
}

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((t) => t.length >= 2);
}

/**
 * Verifies that the customer is explicitly and unambiguously identified in the
 * original user message. Never accepts a single common token shared by multiple
 * customers, and never relies on LLM-selected UUIDs alone.
 */
export function verifyCustomerIdentityInMessage(
  userMessage: string,
  customer: Pick<Customer, "id" | "name" | "phone">,
  allCustomers: Array<Pick<Customer, "id" | "name" | "phone">> = []
): AuthorizationCheckResult {
  const lower = userMessage.toLowerCase();

  // 1. Explicit phone number match (>= 4 digits)
  if (customer.phone && customer.phone.trim().length >= 4) {
    const phoneDigits = customer.phone.replace(/\D/g, "");
    const msgDigits = userMessage.replace(/\D/g, "");
    if (phoneDigits.length >= 4 && msgDigits.includes(phoneDigits)) {
      return { ok: true };
    }
  }

  // 2. Full customer name match (word-boundary)
  const fullNameLower = customer.name.trim().toLowerCase();
  const escapedFull = fullNameLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (fullNameLower.length >= 2 && new RegExp(`\\b${escapedFull}\\b`, "i").test(lower)) {
    const sameFullName = allCustomers.filter(
      (c) => c.name.trim().toLowerCase() === fullNameLower
    );
    if (sameFullName.length > 1) {
      return {
        ok: false,
        reason: `Multiple customers share the exact name "${customer.name}". Please specify their phone number or ID.`,
      };
    }
    return { ok: true };
  }

  // 3. Partial token match — only allowed if a meaningful token uniquely identifies this customer
  const custTokens = normalizeTokens(customer.name).filter((t) => t.length >= 3);
  const matchedTokens = custTokens.filter((token) =>
    new RegExp(`\\b${token}\\b`, "i").test(lower)
  );

  if (matchedTokens.length === 0) {
    return {
      ok: false,
      reason: `Customer "${customer.name}" was not explicitly named in your message. Please specify the customer's name or phone number.`,
    };
  }

  // Reject if any other customer in the shop shares all/any of the matched tokens
  const othersWithSameToken = allCustomers.filter((other) => {
    if (other.id === customer.id) return false;
    const otherTokens = normalizeTokens(other.name);
    return matchedTokens.some((mt) => otherTokens.includes(mt));
  });

  if (othersWithSameToken.length > 0) {
    return {
      ok: false,
      reason: `The name "${matchedTokens.join(" ")}" matches multiple customers (${[
        customer.name,
        ...othersWithSameToken.map((c) => c.name),
      ].join(", ")}). Please specify the full name or phone number.`,
    };
  }

  return { ok: true };
}

/**
 * Extracts candidate monetary amounts from the user message after stripping
 * dates, invoice/order numbers, phone numbers, and unit quantities so they
 * cannot be mistaken for payment amounts.
 */
function hasExplicitPaymentAmount(userMessage: string, amount: number): boolean {
  const cleaned = userMessage
    // Strip ISO & slash dates
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, " ")
    // Strip invoice / order / return / purchase reference numbers
    .replace(/\b(?:INV|ORD|RET|PUR)-[A-Z0-9-]+\b/gi, " ")
    // Strip 7+ digit phone numbers
    .replace(/\b\d{7,}\b/g, " ")
    // Strip quantities with units (e.g. "5 kg", "10L", "2 cartons")
    .replace(
      /\b\d+(?:\.\d+)?\s*(?:kg|g|gm|gms|litre|litres|liter|liters|l|ml|unit|units|pcs|pc|box|boxes|carton|cartons|pack|packs|dozen)\b/gi,
      " "
    )
    .replace(/,/g, "");

  const hasPaymentContext =
    /(?:₹|\brs\.?\b|\binr\b|\bpaid\b|\bpay\b|\bpayment\b|\breceived\b|\bcollected\b|\bgave\b|\bsent\b|\bdeposited\b|\bsettled\b)/i.test(
      cleaned
    );
  if (!hasPaymentContext) return false;

  const matches = cleaned.match(/\d+(?:\.\d+)?/g);
  if (!matches) return false;
  return matches.some((m) => Math.abs(Number(m) - amount) < 0.01);
}

function hasExplicitNumberInMessage(userMessage: string, target: number): boolean {
  const cleaned = userMessage
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b(?:INV|ORD|RET|PUR)-[A-Z0-9-]+\b/gi, " ")
    .replace(/\b\d{7,}\b/g, " ")
    .replace(/,/g, "");
  const matches = cleaned.match(/\d+(?:\.\d+)?/g);
  if (!matches) return false;
  return matches.some((m) => Math.abs(Number(m) - target) < 0.001);
}

function productMentionedInMessage(userMessage: string, productName: string): boolean {
  const lower = userMessage.toLowerCase();
  const tokens = normalizeTokens(productName).filter((t) => t.length >= 3);
  return tokens.some((t) => new RegExp(`\\b${t}\\b`, "i").test(lower));
}

export function validatePaymentAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "id" | "name" | "phone">;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
  amount: number;
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize recording a payment.",
    };
  }

  if (/\b(maybe|perhaps|i think|probably|not sure|might have|guess|suppose)\b/i.test(msg)) {
    return {
      ok: false,
      reason:
        "Payment instruction is uncertain. Please confirm the exact customer, amount, and that the payment was definitely received.",
    };
  }

  if (
    /\b((?:i|we)\s+paid\s+(?!me\b|us\b)|paid him|paid her|paid to|not the other way|made a mistake|wrong payment|reverse|reversal|refund|didn'?t pay|did not pay|hasn'?t paid|has not paid)\b/i.test(
      msg
    )
  ) {
    return {
      ok: false,
      reason:
        "This sounds like an outgoing payment, unpaid statement, mistake, or reversal rather than a confirmed received payment. Please clarify the customer, direction, and exact amount.",
    };
  }

  const custCheck = verifyCustomerIdentityInMessage(
    msg,
    params.customer,
    params.allCustomers || []
  );
  if (!custCheck.ok) return custCheck;

  if (!hasExplicitPaymentAmount(msg, params.amount)) {
    return {
      ok: false,
      reason: `Payment amount ₹${params.amount} was not explicitly stated as a received payment in your message. Please specify the exact amount received.`,
    };
  }

  return { ok: true };
}

export function validateOrderAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "id" | "name" | "phone">;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize creating an order.",
    };
  }

  if (
    /\b(by mistake|instead of|cancel\b.*\border|void\b.*\binvoice|change\b.*\border|correct\b.*\border|update\b.*\border|returned?)\b/i.test(
      msg
    )
  ) {
    return {
      ok: false,
      reason:
        "This request appears to modify, correct, return, or cancel an existing order rather than place a new order. Please clarify which order to update.",
    };
  }

  return verifyCustomerIdentityInMessage(msg, params.customer, params.allCustomers || []);
}

export function validateOrderCorrectionAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "id" | "name" | "phone">;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
  productName: string;
  newQuantity: number;
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize an order correction.",
    };
  }

  const hasCorrectionIntent =
    /\b(correct|correction|mistake|instead|change|changed|update|updated|fix|edit|wrong|only ordered|actually)\b/i.test(
      msg
    );
  if (!hasCorrectionIntent) {
    return {
      ok: false,
      reason: "Explicit order correction intent was not stated in your message. Please confirm you want to modify an existing order.",
    };
  }

  const custCheck = verifyCustomerIdentityInMessage(msg, params.customer, params.allCustomers || []);
  if (!custCheck.ok) return custCheck;

  if (!productMentionedInMessage(msg, params.productName)) {
    return {
      ok: false,
      reason: `Product "${params.productName}" was not explicitly mentioned in your correction request.`,
    };
  }

  if (!hasExplicitNumberInMessage(msg, params.newQuantity)) {
    return {
      ok: false,
      reason: `Corrected quantity (${params.newQuantity}) was not explicitly stated in your message.`,
    };
  }

  return { ok: true };
}

export function validateReturnAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "id" | "name" | "phone">;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
  productName: string;
  quantity: number;
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize a product return.",
    };
  }

  const hasReturnIntent =
    /\b(return|returned|returning|send back|sent back|refund)\b/i.test(msg);
  if (!hasReturnIntent) {
    return {
      ok: false,
      reason: "Explicit product return intent was not stated in your message. Please confirm the return.",
    };
  }

  const custCheck = verifyCustomerIdentityInMessage(msg, params.customer, params.allCustomers || []);
  if (!custCheck.ok) return custCheck;

  if (!productMentionedInMessage(msg, params.productName)) {
    return {
      ok: false,
      reason: `Product "${params.productName}" was not explicitly mentioned in your return request.`,
    };
  }

  if (!hasExplicitNumberInMessage(msg, params.quantity)) {
    return {
      ok: false,
      reason: `Return quantity (${params.quantity}) was not explicitly stated in your message.`,
    };
  }

  return { ok: true };
}

export function validateProductUpdateAuthorization(params: {
  userMessage?: string;
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize a product/stock update.",
    };
  }

  if (/\b(ordered|returned?|refund|by mistake|instead of)\b/i.test(msg)) {
    return {
      ok: false,
      reason:
        "Cannot use a standalone stock adjustment to handle a customer order correction or product return. Use order correction or return creation so invoice, ledger, and stock remain synchronized.",
    };
  }

  return { ok: true };
}
