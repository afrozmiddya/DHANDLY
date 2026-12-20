import { requestsCancelledRepeat, rejectsDraft } from "./repeat-intent";
import type { Customer } from "@/lib/types";

export interface AuthorizationCheckResult {
  ok: boolean;
  reason?: string;
}

const INDIC_DIGIT_MAP: Record<string, string> = {
  "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4",
  "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9",
  "०": "0", "१": "1", "२": "2", "३": "3", "४": "4",
  "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
};

export function normalizeIndicDigits(text: string): string {
  return text.replace(/[০-৯०-९]/g, (ch) => INDIC_DIGIT_MAP[ch] ?? ch);
}

const INDIC_CHAR_MAP: Record<string, string> = {
  // Bengali vowels & matras
  "অ": "o", "আ": "a", "ই": "i", "ঈ": "i", "উ": "u", "ঊ": "u", "ঋ": "ri",
  "এ": "e", "ঐ": "oi", "ও": "o", "ঔ": "ou",
  "া": "a", "ি": "i", "ী": "i", "ু": "u", "ূ": "u", "ৃ": "ri",
  "ে": "e", "ৈ": "oi", "ো": "o", "ৌ": "ou",
  "ং": "n", "ঃ": "h", "ঁ": "n", "্": "", "ৎ": "t",
  // Bengali consonants
  "ক": "k", "খ": "kh", "গ": "g", "ঘ": "gh", "ঙ": "ng",
  "চ": "ch", "ছ": "ch", "জ": "j", "ঝ": "jh", "ঞ": "n",
  "ট": "t", "ঠ": "th", "ড": "d", "ঢ": "dh", "ণ": "n",
  "ত": "t", "থ": "th", "দ": "d", "ধ": "dh", "ন": "n",
  "প": "p", "ফ": "f", "ব": "b", "ভ": "bh", "ম": "m",
  "য": "j", "র": "r", "ল": "l", "শ": "sh", "ষ": "sh", "স": "s", "হ": "h",
  "ড়": "r", "ঢ়": "rh", "য়": "y",
  // Devanagari vowels & matras
  "अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ऋ": "ri",
  "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
  "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
  "ं": "n", "ः": "h", "ँ": "n", "्": "", "़": "",
  // Devanagari consonants
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
  "च": "ch", "छ": "ch", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
  "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "f", "ब": "b", "भ": "bh", "म": "m",
  "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "क़": "k", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f",
};

const RETAIL_SYNONYM_MAP: Array<[RegExp, string]> = [
  [/চাল|चावल/g, " rice "],
  [/চিনি|चीनी/g, " sugar "],
  [/আটা|आटा/g, " atta "],
  [/ময়দা|मैदा/g, " maida "],
  [/সরিষার\s*তেল|सरसों\s*(?:का\s*)?तेल/g, " mustard oil "],
  [/তেল|तेल/g, " oil "],
  [/দুধ|दूध/g, " milk "],
  [/চা|चाय/g, " tea "],
  [/ডাল|दाल/g, " dal "],
  [/লবণ|নুন|नमक/g, " salt "],
  [/কেজি|কিলো|किलो/g, " kg "],
  [/গ্রাম|ग्राम/g, " g "],
  [/লিটার|लीटर/g, " litre "],
  [/প্যাক|প্যাকেট|पैकेट/g, " pack "],
];

export function transliterateIndicToLatin(text: string): string {
  let out = normalizeIndicDigits(text).normalize("NFC");
  for (const [pattern, replacement] of RETAIL_SYNONYM_MAP) {
    out = out.replace(pattern, replacement);
  }
  let latin = "";
  for (const ch of out) {
    latin += INDIC_CHAR_MAP[ch] ?? ch;
  }
  return latin;
}

function phoneticCanonical(token: string): string {
  return token
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/ph/g, "f")
    .replace(/bh/g, "v")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/sh/g, "s")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/ch/g, "c")
    .replace(/([a-z])\1+/g, "$1")
    .replace(/oo/g, "u")
    .replace(/ee/g, "i")
    .replace(/ou/g, "o")
    .replace(/aa/g, "a");
}

function buildSearchableTextVariants(text: string): {
  lower: string;
  translitLower: string;
  phoneticTokens: string[];
} {
  const normalized = normalizeIndicDigits(text);
  const lower = normalized.toLowerCase();
  const translitLower = transliterateIndicToLatin(normalized).toLowerCase();
  const phoneticTokens = translitLower
    .split(/[^a-z0-9]+/)
    .map((t) => phoneticCanonical(t))
    .filter((t) => t.length >= 2);
  return { lower, translitLower, phoneticTokens };
}

function containsTokenUnicode(haystack: string, token: string): boolean {
  if (!token) return false;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, "iu").test(haystack);
}

function normalizeTokens(text: string): string[] {
  return transliterateIndicToLatin(text)
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((t) => t.length >= 2);
}

export interface PriorContextMessage {
  id?: string;
  role: string;
  content: string;
  action_results?: unknown;
}

function extractCustomerIdsFromActionResults(actionResults: unknown): string[] {
  if (!Array.isArray(actionResults)) return [];
  const ids: string[] = [];
  for (const act of actionResults) {
    if (!act || typeof act !== "object") continue;
    const data = (act as { data?: Record<string, unknown> }).data;
    if (!data || typeof data !== "object") continue;
    const directId =
      (typeof data.customerId === "string" && data.customerId) ||
      (data.customer && typeof (data.customer as { id?: unknown }).id === "string"
        ? (data.customer as { id: string }).id
        : undefined);
    if (directId) ids.push(directId);
    if (Array.isArray(data.customers) && data.customers.length === 1) {
      const only = data.customers[0] as { id?: unknown };
      if (typeof only?.id === "string") ids.push(only.id);
    }
  }
  return ids;
}

const ANAPHORIC_CUSTOMER_CUE_REGEX =
  /\b(he|him|his|she|her|hers|they|them|their|the\s+customer|this\s+customer|that\s+customer|same\s+customer)\b/i;

const NON_CUSTOMER_TARGET_PHRASES = new Set([
  "him",
  "her",
  "his",
  "hers",
  "they",
  "them",
  "their",
  "this",
  "that",
  "the",
  "a",
  "an",
  "me",
  "us",
  "you",
  "today",
  "yesterday",
  "tomorrow",
  "now",
  "cash",
  "upi",
  "card",
  "bank",
  "bank transfer",
  "transfer",
  "cheque",
  "check",
  "online",
  "order",
  "invoice",
  "bill",
  "payment",
  "account",
  "khata",
  "ledger",
  "customer",
  "client",
  "party",
  "this customer",
  "the customer",
  "that customer",
  "same customer",
  "last order",
  "the order",
  "my order",
  "existing order",
]);

function hasUnknownTargetCustomerName(
  userMessage: string,
  allCustomers: Array<Pick<Customer, "id" | "name" | "phone">>
): boolean {
  const prepMatches = [
    ...userMessage.matchAll(
      /\b(?:from|for|to)\s+([a-z][a-z\s.'-]{1,35}?)(?=\s*(?:[,.;!?]|$|\b(?:and|on|via|by|in|at|with|of|instead|about|please|rs|inr|rupees)\b|\d))/gi
    ),
  ];

  for (const m of prepMatches) {
    const candidate = (m[1] || "").trim().replace(/[.'-]+$/g, "").trim();
    if (!candidate || candidate.length < 2) continue;
    const lower = candidate.toLowerCase();
    if (NON_CUSTOMER_TARGET_PHRASES.has(lower)) continue;

    // Strip leading articles/honorifics/pronouns
    const cleanedTokens = normalizeTokens(candidate).filter(
      (t) => t.length >= 2 && !NON_CUSTOMER_TARGET_PHRASES.has(t)
    );
    if (cleanedTokens.length === 0) continue;

    const matchesKnown = allCustomers.some((c) => {
      const custLower = c.name.trim().toLowerCase();
      if (custLower === lower || custLower.includes(lower) || lower.includes(custLower)) {
        return true;
      }
      const custTokens = normalizeTokens(c.name);
      return cleanedTokens.some((ct) => custTokens.includes(ct));
    });

    if (!matchesKnown) {
      // Only treat as an unknown customer name if capitalized OR preceded by `from <Name>`
      const startsCapital = /^[A-Z]/.test(candidate);
      const isFromCustomerClause = /\bfrom\s+/i.test(m[0]);
      if (startsCapital || isFromCustomerClause) {
        return true;
      }
    }
  }

  return false;
}

export function findSingleCustomerInPriorContext(
  priorMessages: PriorContextMessage[] | undefined,
  allCustomers: Array<Pick<Customer, "id" | "name" | "phone">>,
  currentUserMessage?: string
): Pick<Customer, "id" | "name" | "phone"> | null {
  if (!priorMessages || priorMessages.length === 0 || allCustomers.length === 0) return null;

  if (currentUserMessage && hasUnknownTargetCustomerName(currentUserMessage, allCustomers)) {
    return null;
  }

  // Gather distinct customers referenced across recent 6 messages (3 turns) & immediate 4 messages (2 turns)
  const recent6 = priorMessages.slice(-6);
  const recent4 = priorMessages.slice(-4);
  const distinctIn6 = new Set<string>();
  const distinctIn4 = new Set<string>();
  let mostRecentCustomer: Pick<Customer, "id" | "name" | "phone"> | null = null;

  for (let i = recent6.length - 1; i >= 0; i -= 1) {
    const msg = recent6[i];
    const inRecent4 = i >= recent6.length - recent4.length;
    const actionIds = [...new Set(extractCustomerIdsFromActionResults(msg.action_results))];
    const text = (msg.content || "").trim();
    const lower = text.toLowerCase();
    const matchedByText = text
      ? allCustomers.filter((c) => {
          const fullLower = c.name.trim().toLowerCase();
          if (fullLower.length < 2) return false;
          const escaped = fullLower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
        })
      : [];

    for (const id of actionIds) {
      distinctIn6.add(id);
      if (inRecent4) distinctIn4.add(id);
    }
    for (const c of matchedByText) {
      distinctIn6.add(c.id);
      if (inRecent4) distinctIn4.add(c.id);
    }

    if (!mostRecentCustomer) {
      if (actionIds.length > 1 || matchedByText.length > 1) {
        return null;
      }
      if (actionIds.length === 1) {
        const found = allCustomers.find((c) => c.id === actionIds[0]);
        if (found) mostRecentCustomer = found;
      } else if (matchedByText.length === 1) {
        mostRecentCustomer = matchedByText[0];
      }
    }
  }

  if (!mostRecentCustomer) return null;

  const hasAnaphora = currentUserMessage ? ANAPHORIC_CUSTOMER_CUE_REGEX.test(currentUserMessage) : false;

  if (hasAnaphora) {
    // With explicit pronoun/anaphora, reject if the last 2 turns mixed or switched between customers
    if (distinctIn4.size > 1) return null;
  } else {
    // Without an anaphoric cue, allow fallback only in a strictly single-customer recent window
    if (distinctIn6.size !== 1) return null;
  }

  return mostRecentCustomer;
}

/**
 * Verifies that the customer is explicitly and unambiguously identified in the
 * original user message, or unambiguously resolved as a follow-up subject from
 * recent conversation history when no conflicting customer is named.
 */
export function verifyCustomerIdentityInMessage(
  userMessage: string,
  customer: Pick<Customer, "id" | "name" | "phone">,
  allCustomers: Array<Pick<Customer, "id" | "name" | "phone">> = [],
  priorMessages?: PriorContextMessage[]
): AuthorizationCheckResult {
  const variants = buildSearchableTextVariants(userMessage);
  const lower = variants.lower;

  // 1. Explicit phone number match (>= 4 digits)
  if (customer.phone && customer.phone.trim().length >= 4) {
    const phoneDigits = customer.phone.replace(/\D/g, "");
    const msgDigits = normalizeIndicDigits(userMessage).replace(/\D/g, "");
    if (phoneDigits.length >= 4 && msgDigits.includes(phoneDigits)) {
      return { ok: true };
    }
  }

  // 2. Full customer name match (word-boundary, or phonetic Indic transliteration)
  const fullNameLower = customer.name.trim().toLowerCase();
  const fullNamePhonetic = phoneticCanonical(fullNameLower);
  const fullMatched =
    (fullNameLower.length >= 2 &&
      (containsTokenUnicode(lower, fullNameLower) ||
        containsTokenUnicode(variants.translitLower, fullNameLower))) ||
    (fullNamePhonetic.length >= 3 && variants.phoneticTokens.includes(fullNamePhonetic));

  if (fullMatched) {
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
  const matchedTokens = custTokens.filter((token) => {
    const canon = phoneticCanonical(token);
    return (
      containsTokenUnicode(lower, token) ||
      containsTokenUnicode(variants.translitLower, token) ||
      (canon.length >= 3 && variants.phoneticTokens.includes(canon))
    );
  });

  if (matchedTokens.length > 0) {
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

  // 4. Follow-up resolution from conversation context (pronouns / omitted customer)
  // Ensure the current message does not name any OTHER existing customer.
  const anyOtherNamed = allCustomers.some((other) => {
    if (other.id === customer.id) return false;
    const otherFull = other.name.trim().toLowerCase();
    if (otherFull.length >= 2) {
      const esc = otherFull.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`\\b${esc}\\b`, "i").test(lower)) return true;
    }
    const otherTokens = normalizeTokens(other.name).filter((t) => t.length >= 3);
    return otherTokens.some((t) => new RegExp(`\\b${t}\\b`, "i").test(lower));
  });

  if (!anyOtherNamed && priorMessages && priorMessages.length > 0) {
    const contextCustomer = findSingleCustomerInPriorContext(priorMessages, allCustomers, userMessage);
    if (contextCustomer && contextCustomer.id === customer.id) {
      return { ok: true };
    }
  }

  return {
    ok: false,
    reason: `Customer "${customer.name}" was not explicitly named in your message. Please specify the customer's name or phone number.`,
  };
}

/**
 * Extracts candidate monetary amounts from the user message after stripping
 * dates, invoice/order numbers, phone numbers, and unit quantities so they
 * cannot be mistaken for payment amounts.
 */
function hasExplicitPaymentAmount(userMessage: string, amount: number): boolean {
  const cleaned = normalizeIndicDigits(userMessage)
    // Strip ISO & slash dates
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, " ")
    // Strip invoice / order / return / purchase reference numbers
    .replace(/\b(?:INV|ORD|RET|PUR)-[A-Z0-9-]+\b/gi, " ")
    // Strip 7+ digit phone numbers
    .replace(/\b\d{7,}\b/g, " ")
    // Strip quantities with units (e.g. "5 kg", "10L", "2 cartons", Bengali/Hindi units)
    .replace(
      /(?<!\p{L})\d+(?:\.\d+)?\s*(?:kg|g|gm|gms|litre|litres|liter|liters|l|ml|unit|units|pcs|pc|box|boxes|carton|cartons|pack|packs|dozen|কেজি|কিলো|গ্রাম|লিটার|প্যাক|বস্তা|পিস|किलो|ग्राम|लीटर|पैकेट|पीस)(?!\p{L})/giu,
      " "
    )
    // Strip thousands separators inside numbers without losing comma clause boundaries
    .replace(/(?<=\d),(?=\d)/g, "");

  // Split into clauses (including `,`, `and`, Bengali/Hindi `।`, `আর`, `এবং`, `और`)
  const clauses = cleaned.split(/[,;.\n।]+|\b(?:and|but|while|although|however)\b|আর|এবং|কিন্তু|और|लेकिन/i);
  const receivedAmounts: number[] = [];

  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (!clause) continue;
    // Skip clauses describing dues, invoices, or refunds rather than received payments
    if (/\b(owes|owed|due|outstanding|pending|remaining|invoice|bill|total|refund|refunded|returned)\b|বাকি|পাওনা|মোট|বকেয়া|बकाया|बाकी|कुल/i.test(clause)) {
      continue;
    }
    const afterVerb = [
      ...clause.matchAll(
        /\b(?:paid|pay|payment(?:\s+of)?|received|collected|gave|sent|deposited|settled|record|recorded|log|logged|enter|entered)\b(?:\s+(?:a|an|another|me|us|via\s+\w+|by\s+\w+|in\s+\w+|of))*\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)/gi
      ),
    ];
    for (const m of afterVerb) {
      receivedAmounts.push(Number(m[1]));
    }
    const beforeVerb = [
      ...clause.matchAll(
        /(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)\s*(?:was\s+|is\s+)?(?:paid|received|collected|deposited|settled|payment)\b/gi
      ),
    ];
    for (const m of beforeVerb) {
      receivedAmounts.push(Number(m[1]));
    }
    const numBeforePaid = [
      ...clause.matchAll(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(?:₹|rs\.?|inr|টাকা|रुपये|रु\.?)?\s*(?:cash\s+|upi\s+|card\s+|bank\s+|নগদ\s+|नकद\s+)?(?:payment|paid|received|collected|দিয়েছে|দিয়েছেন|দিল|দিলাম|জমা|পরিশোধ|শোধ|दिया|दिए|दी|भुगतान|जमा|चुकाया)/giu),
    ];
    for (const m of numBeforePaid) {
      receivedAmounts.push(Number(m[1]));
    }
  }

  return receivedAmounts.some((n) => Math.abs(n - amount) < 0.01);
}

function hasExplicitNumberInMessage(userMessage: string, target: number): boolean {
  const cleaned = normalizeIndicDigits(userMessage)
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b(?:INV|ORD|RET|PUR)-[A-Z0-9-]+\b/gi, " ")
    .replace(/\b\d{7,}\b/g, " ")
    .replace(/,/g, "");
  const matches = cleaned.match(/\d+(?:\.\d+)?/g);
  if (!matches) return false;
  return matches.some((m) => Math.abs(Number(m) - target) < 0.001);
}

function productMentionedInMessage(userMessage: string, productName: string): boolean {
  const variants = buildSearchableTextVariants(userMessage);
  const tokens = normalizeTokens(productName).filter((t) => t.length >= 3);
  return tokens.some((t) => {
    const canon = phoneticCanonical(t);
    return (
      containsTokenUnicode(variants.lower, t) ||
      containsTokenUnicode(variants.translitLower, t) ||
      (canon.length >= 3 && variants.phoneticTokens.includes(canon))
    );
  });
}

export function validatePaymentAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "id" | "name" | "phone">;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
  amount: number;
  priorMessages?: PriorContextMessage[];
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize recording a payment.",
    };
  }

  if (
    msg.endsWith("?") ||
    /^(?:did|does|do|has|have|had|was|were|is|are|will|would|could|should|can)\b/i.test(msg)
  ) {
    return {
      ok: false,
      reason:
        "This looks like a question rather than an instruction to record a payment. Please confirm the exact customer and received payment amount.",
    };
  }

  if (/\b(maybe|may\s+pay|will\s+pay|might\s+pay|tomorrow|perhaps|i think|probably|not sure|might have|guess|suppose)\b/i.test(msg)) {
    return {
      ok: false,
      reason:
        "Payment instruction is uncertain or future-dated. Please confirm the exact customer, amount, and that the payment was already received.",
    };
  }

  if (
    /\b((?:i|we)\s+paid\s+(?!me\b|us\b)|paid him|paid her|paid to|not the other way|made a mistake|wrong payment|reverse|reversal|refund|refunded|didn'?t pay|did not pay|hasn'?t paid|has not paid)\b/i.test(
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
    params.allCustomers || [],
    params.priorMessages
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
  items?: Array<{ productName: string; quantity: number }>;
  priorMessages?: PriorContextMessage[];
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize creating an order.",
    };
  }

  if (
    /\b(maybe|perhaps|i think|probably|not sure|might|should we|could we|would you|what if|can i|suggest)\b|\?$/i.test(
      msg
    )
  ) {
    return {
      ok: false,
      reason:
        "Order instruction looks speculative or like a question. Please confirm the customer, products, and quantities to place an order.",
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

  const hasOrderIntent =
    /\b(order|ordered|orders|buy|bought|purchase|purchased|wants|wanted|take|took|send|book|booked|create\b.*\border|add\b.*\border|bill|dao|din|niche|lagbe|chai|chahiye|dena|diya|liya)\b/i.test(
      msg
    ) ||
    /(?:অর্ডার|দিন|দাও|দেন|দেবেন|নিয়েছে|নিয়েছেন|নেবে|নেবেন|চাই|লাগবে|পাঠান|পাঠাও|কিনেছে|কিনল|বিল|লিখুন|হিসাব|ऑर्डर|दो|दीजिए|दें|लिया|लिए|लेंगे|चाहिए|भेजो|भेजें|खरीदा|लिखो|लिखें)/u.test(
      msg
    );
  if (!hasOrderIntent) {
    return {
      ok: false,
      reason: "Explicit order placement intent was not stated in your message. Please confirm you want to create an order.",
    };
  }

  const custCheck = verifyCustomerIdentityInMessage(
    msg,
    params.customer,
    params.allCustomers || [],
    params.priorMessages
  );
  if (!custCheck.ok) return custCheck;

  if (!params.items || params.items.length === 0) {
    return { ok: false, reason: "At least one product and quantity must be specified." };
  }

  for (const item of params.items) {
    if (!productMentionedInMessage(msg, item.productName)) {
      return {
        ok: false,
        reason: `Product "${item.productName}" was not explicitly stated in your order message.`,
      };
    }
    if (!hasExplicitNumberInMessage(msg, item.quantity)) {
      return {
        ok: false,
        reason: `Quantity (${item.quantity}) for "${item.productName}" was not explicitly stated in your order message.`,
      };
    }
  }

  return { ok: true };
}

export function validateOrderCorrectionAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "id" | "name" | "phone">;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
  productName: string;
  newQuantity: number;
  priorMessages?: PriorContextMessage[];
  allowProductFromSingleItemOrder?: boolean;
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize an order correction.",
    };
  }

  const hasCorrectionIntent =
    /\b(correct|correction|mistake|instead|change|changed|update|updated|fix|edit|wrong|only ordered|only wanted|actually|remove|removed|delete|deleted|drop|dropped)\b/i.test(
      msg
    ) ||
    /(?:সঠিক|সংশোধন|ভুল|বদলান|পরিবর্তন|ঠিক করুন|বাদ দিন|কমিয়ে|বাড়িয়ে|सुधार|सही|गलती|बदलें|बदलो|हटाएं|हटाओ)/u.test(
      msg
    );
  if (!hasCorrectionIntent) {
    return {
      ok: false,
      reason: "Explicit order correction intent was not stated in your message. Please confirm you want to modify an existing order.",
    };
  }

  const custCheck = verifyCustomerIdentityInMessage(
    msg,
    params.customer,
    params.allCustomers || [],
    params.priorMessages
  );
  if (!custCheck.ok) return custCheck;

  if (!params.allowProductFromSingleItemOrder && !productMentionedInMessage(msg, params.productName)) {
    return {
      ok: false,
      reason: `Product "${params.productName}" was not explicitly mentioned in your correction request.`,
    };
  }

  if (params.newQuantity === 0) {
    const hasZeroOrRemoval =
      hasExplicitNumberInMessage(msg, 0) ||
      /\b(remove|removed|delete|deleted|drop|dropped|zero|none)\b/i.test(msg);
    if (!hasZeroOrRemoval) {
      return {
        ok: false,
        reason: `Item removal or zero quantity for "${params.productName}" was not explicitly stated in your message.`,
      };
    }
  } else if (!hasExplicitNumberInMessage(msg, params.newQuantity)) {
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
  priorMessages?: PriorContextMessage[];
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize a product return.",
    };
  }

  const hasReturnIntent =
    /\b(return|returned|returning|send back|sent back|refund)\b/i.test(msg) ||
    /(?:রিটার্ন|ফেরত|ফিরিয়ে|রিস্টার্ট|रिफंड|रिटर्न|वापस|लौटाया)/u.test(msg);
  if (!hasReturnIntent) {
    return {
      ok: false,
      reason: "Explicit product return intent was not stated in your message. Please confirm the return.",
    };
  }

  const custCheck = verifyCustomerIdentityInMessage(
    msg,
    params.customer,
    params.allCustomers || [],
    params.priorMessages
  );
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

export function validateCustomerUpdateAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "id" | "name" | "phone">;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
  patch: Record<string, unknown>;
  priorMessages?: PriorContextMessage[];
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Customer update requires an explicit instruction in the current message.",
    };
  }

  if (
    /^(?:should i|can you check|is |was |what is|maybe|perhaps|i think|do you think)\b/i.test(msg)
  ) {
    return {
      ok: false,
      reason: "Message looks like a question or uncertainty. Please confirm the exact customer update.",
    };
  }

  const custCheck = verifyCustomerIdentityInMessage(
    msg,
    params.customer,
    params.allCustomers || [],
    params.priorMessages
  );
  if (!custCheck.ok) return custCheck;

  const updateEntries = Object.entries(params.patch).filter(
    ([, val]) => val !== undefined && (typeof val !== "string" || val.trim().length > 0)
  );
  if (updateEntries.length === 0) {
    return {
      ok: false,
      reason: "No valid customer fields were provided to update.",
    };
  }

  const hasUpdateIntent =
    /\b(update|change|rename|edit|set|correct|fix|save|add|modify|phone|number|mobile|address|email|gstin|business|note|notes|lives?|not\s+\w+)\b/i.test(
      msg
    ) ||
    /(?:আপডেট|পরিবর্তন|নাম|ফোন|নম্বর|ঠিকানা|ইমেইল|নোট|सेव|अपडेट|बदलें|फ़ोन|नंबर|पता)/u.test(msg);
  if (!hasUpdateIntent) {
    return {
      ok: false,
      reason: "Please explicitly state what customer details should be updated.",
    };
  }

  return { ok: true };
}

export function validateCancelAuthorization(params: {
  userMessage?: string;
  customer?: Pick<Customer, "id" | "name" | "phone"> | null;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
  invoiceNumber?: string;
  orderNumber?: string;
  priorMessages?: PriorContextMessage[];
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Invoice cancellation requires an explicit instruction in the current message.",
    };
  }

  if (
    /^(?:should i|can i|would it|what if|suppose|maybe|perhaps|i think|do you think)\b/i.test(msg) ||
    msg.endsWith("?") || rejectsDraft(msg)
  ) {
    return {
      ok: false,
      reason: "Message looks like a question or hypothetical statement. Please explicitly confirm if you want to cancel the invoice.",
    };
  }

  if (requestsCancelledRepeat(msg) ||
      /\b(?:do not|don't|never|mat)\b|मत\s|नहीं|করো না|করবেন না|কোরো না|করিস না|করবে না|শুধু বল|सिर्फ बत/iu.test(msg)) {
    return { ok: false, reason: "Please clarify whether you want to cancel this invoice." };
  }
  const hasCancelIntent =
    /\b(cancel|void|delete)\b/i.test(msg) ||
    /(?:বাতিল|ক্যানসেল|ক্যান্সেল|মুছে|रद्द|क[ैे]ं?सि?ल)/u.test(msg);
  if (!hasCancelIntent) {
    return {
      ok: false,
      reason: "Explicit cancellation intent was not found in your current message.",
    };
  }

  const lower = msg.toLowerCase();
  const invMentioned =
    Boolean(params.invoiceNumber) && lower.includes(params.invoiceNumber!.trim().toLowerCase());
  const ordMentioned =
    Boolean(params.orderNumber) && lower.includes(params.orderNumber!.trim().toLowerCase());

  if (invMentioned || ordMentioned) {
    return { ok: true };
  }

  if (params.customer) {
    return verifyCustomerIdentityInMessage(
      msg,
      params.customer,
      params.allCustomers || [],
      params.priorMessages
    );
  }

  return {
    ok: false,
    reason: "Please specify the invoice number, order number, or customer name to cancel.",
  };
}

export function validateOrderAddItemAuthorization(params: {
  userMessage?: string;
  customer?: Pick<Customer, "id" | "name" | "phone"> | null;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
  invoiceNumber?: string;
  orderNumber?: string;
  productName: string;
  quantity: number;
  priorMessages?: PriorContextMessage[];
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Adding items to an order requires an explicit instruction in the current message.",
    };
  }

  if (
    /^(?:should i|can i|would it|what if|suppose|maybe|perhaps|i think|do you think)\b/i.test(msg) ||
    msg.endsWith("?")
  ) {
    return {
      ok: false,
      reason: "Message looks like a question or hypothetical statement. Please explicitly confirm adding the item.",
    };
  }

  const hasAddIntent =
    /\b(add|include|also|more|extra|plus|put|append)\b/i.test(msg) ||
    /(?:যোগ|আরও|সাথে|এবং|দিয়ে|जोड़ें|जोड़ो|और|साथ में)/u.test(msg);
  if (!hasAddIntent) {
    return {
      ok: false,
      reason: "Explicit add-item intent was not found in your current message.",
    };
  }

  if (!productMentionedInMessage(msg, params.productName)) {
    return {
      ok: false,
      reason: `Product "${params.productName}" was not explicitly mentioned in your current message.`,
    };
  }

  if (!hasExplicitNumberInMessage(msg, params.quantity)) {
    return {
      ok: false,
      reason: `Quantity (${params.quantity}) was not explicitly stated in your current message.`,
    };
  }

  const lower = msg.toLowerCase();
  const invMentioned =
    Boolean(params.invoiceNumber) && lower.includes(params.invoiceNumber!.trim().toLowerCase());
  const ordMentioned =
    Boolean(params.orderNumber) && lower.includes(params.orderNumber!.trim().toLowerCase());

  if (invMentioned || ordMentioned) {
    return { ok: true };
  }

  if (params.customer) {
    return verifyCustomerIdentityInMessage(
      msg,
      params.customer,
      params.allCustomers || [],
      params.priorMessages
    );
  }

  return {
    ok: false,
    reason: "Please specify the customer name, invoice number, or order number to add items to.",
  };
}

export function validatePaymentCorrectionAuthorization(params: {
  userMessage?: string;
  customer: Pick<Customer, "id" | "name" | "phone">;
  allCustomers?: Array<Pick<Customer, "id" | "name" | "phone">>;
  newAmount: number;
  priorMessages?: PriorContextMessage[];
}): AuthorizationCheckResult {
  const msg = params.userMessage?.trim();
  if (!msg) {
    return {
      ok: false,
      reason: "Original user instruction is required to authorize a payment correction.",
    };
  }

  const hasIntent =
    /\b(correct|correction|mistake|instead|change|changed|update|updated|fix|edit|wrong|reverse|reversal|actually)\b/i.test(
      msg
    ) ||
    /(?:সঠিক|সংশোধন|ভুল|বদলান|ঠিক করুন|আসলে|सुधार|सही|गलती|बदलें|असल में)/u.test(msg);
  if (!hasIntent) {
    return {
      ok: false,
      reason: "Explicit payment correction intent was not stated in your message.",
    };
  }

  const custCheck = verifyCustomerIdentityInMessage(
    msg,
    params.customer,
    params.allCustomers || [],
    params.priorMessages
  );
  if (!custCheck.ok) return custCheck;

  if (!hasExplicitNumberInMessage(msg, params.newAmount)) {
    return {
      ok: false,
      reason: `Corrected payment amount ₹${params.newAmount} was not explicitly stated in your message.`,
    };
  }

  return { ok: true };
}
