import type { Customer } from "@/lib/types";

export interface AuthorizationCheckResult {
  ok: boolean;
  reason?: string;
}

function customerMentionedInMessage(userMessage: string, customer: Pick<Customer, "name" | "phone">): boolean {
  const lower = userMessage.toLowerCase();
  if (customer.phone && customer.phone.trim().length >= 4 && lower.includes(customer.phone.trim().toLowerCase())) {
    return true;
  }
  const tokens = customer.name
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((t) => t.length >= 2);
  return tokens.some((token) => new RegExp(`\\b${token}\\b`, "i").test(lower));
}

function amountMentionedInMessage(userMessage: string, amount: number): boolean {
  const normalized = userMessage.replace(/,/g, "");
  const matches = normalized.match(/\d+(?:\.\d+)?/g);
  if (!matches) return false;
  return matches.some((m) => Math.abs(Number(m) - amount) < 0.01);
}

export function validatePaymentAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "name" | "phone">;
  amount: number;
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) return { ok: true };

  if (/\b(maybe|perhaps|i think|probably|not sure|might have|guess|suppose)\b/i.test(msg)) {
    return {
      ok: false,
      reason:
        "Payment instruction is uncertain. Please confirm the exact customer, amount, and that the payment was definitely received.",
    };
  }

  if (
    /\b(i paid him|i paid her|we paid|paid him|paid her|not the other way|made a mistake|wrong payment|reverse|refund)\b/i.test(
      msg
    )
  ) {
    return {
      ok: false,
      reason:
        "This sounds like an outgoing payment, mistake, or reversal rather than a confirmed customer payment. Please clarify the customer, payment direction, and exact amount.",
    };
  }

  if (!customerMentionedInMessage(msg, params.customer)) {
    return {
      ok: false,
      reason:
        "Customer identity is missing or ambiguous in your message. Please explicitly name the customer before I record a payment.",
    };
  }

  if (!amountMentionedInMessage(msg, params.amount)) {
    return {
      ok: false,
      reason:
        "Payment amount was not explicitly stated in your message. Please specify the exact amount received.",
    };
  }

  return { ok: true };
}

export function validateOrderAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "name" | "phone">;
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) return { ok: true };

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

  if (!customerMentionedInMessage(msg, params.customer)) {
    return {
      ok: false,
      reason:
        "Customer identity is missing or ambiguous in your message. Please explicitly name the customer for this order.",
    };
  }

  return { ok: true };
}

export function validateProductUpdateAuthorization(params: {
  userMessage?: string;
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) return { ok: true };

  if (/\b(ordered|returned?|refund|by mistake|instead of)\b/i.test(msg)) {
    return {
      ok: false,
      reason:
        "Cannot use a standalone stock adjustment to handle a customer order correction or product return. Use order correction or return creation so invoice, ledger, and stock remain synchronized.",
    };
  }

  return { ok: true };
}
