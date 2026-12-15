import { Geniffy } from "geniffy";
import { getEnv, getIntegrationStatus } from "@/lib/env";
import {
  listGeniffyMemoryRefs,
  markGeniffyMemoryCorrected,
  saveGeniffyMemoryRef,
} from "@/lib/db/repository";

export interface GeniffySpaceLike {
  briefing: (opts?: { project?: string; cue?: string; budgetChars?: number }) => Promise<string>;
  context?: (
    question: string,
    opts?: { limit?: number; labels?: Record<string, string | string[]> }
  ) => Promise<string>;
  memories: {
    add: (input: {
      text: string;
      title?: string;
      externalId?: string;
      labels?: Record<string, string>;
    }) => Promise<{ id: string }>;
    list?: (opts?: { limit?: number; q?: string }) => Promise<{
      memories: Array<{ id: number; text: string; status: string }>;
    }>;
    correct: (id: number, text: string) => Promise<{ id: number; corrected: boolean }>;
  };
}

export interface GeniffyClientLike {
  space: (spaceId: string) => GeniffySpaceLike;
}

export interface ScopedMemoryResult {
  used: boolean;
  provider: "geniffy" | "unavailable";
  spaceId: string;
  customerId?: string;
  customerName?: string;
  briefingText: string;
  matchedMemories: string[];
  error?: string;
}

function defaultClientFactory(apiKey: string): GeniffyClientLike {
  return new Geniffy({ apiKey }) as unknown as GeniffyClientLike;
}

export function buildCustomerProjectLabel(customerId: string): string {
  return `customer_${customerId}`;
}

export function buildCustomerMemoryTag(customerId: string): string {
  return `[customer:${customerId}]`;
}

/**
 * Enforces strict server-side customer scoping on any text returned from a shared shop space.
 * Lines tagged with another customer's ID `[customer:<otherId>]` are stripped so one customer's
 * context can never leak into another customer's AI prompt.
 * When `targetCustomerId` is unset, ALL customer-tagged lines `[customer:...]` are stripped.
 */
export function filterScopedMemories(rawText: string, targetCustomerId?: string): string {
  if (!rawText) return "";

  const lines = rawText.split(/\r?\n/);
  const kept: string[] = [];

  for (const line of lines) {
    const match = line.match(/\[customer:([^\]]+)\]/i);
    if (match) {
      if (targetCustomerId && match[1] === targetCustomerId) {
        kept.push(line);
      }
      continue;
    }
    kept.push(line);
  }

  return kept.join("\n").trim();
}

export async function retrieveScopedMemory(
  params: {
    shopId: string;
    spaceId: string;
    customerId?: string;
    customerName?: string;
    query: string;
  },
  clientFactory: (apiKey: string) => GeniffyClientLike = defaultClientFactory
): Promise<ScopedMemoryResult> {
  const status = getIntegrationStatus();
  const env = getEnv();

  if (!status.geniffyConfigured) {
    return {
      used: false,
      provider: "unavailable",
      spaceId: params.spaceId,
      customerId: params.customerId,
      customerName: params.customerName,
      briefingText: "",
      matchedMemories: [],
      error: "GENIFFY_API_KEY is not configured.",
    };
  }

  try {
    const client = clientFactory(env.geniffyApiKey);
    const space = client.space(params.spaceId);

    const projectLabel = params.customerId
      ? buildCustomerProjectLabel(params.customerId)
      : undefined;
    const cueText = params.customerName ? `${params.customerName} ${params.query}` : params.query;

    let rawText = "";
    try {
      rawText = String(
        (await space.briefing({
          project: projectLabel,
          cue: cueText,
          budgetChars: 2400,
        })) || ""
      );
    } catch {
      rawText = "";
    }

    if (!rawText.trim() && space.context) {
      const ctxText = String(
        (await space.context(cueText, {
          limit: 6,
          labels: projectLabel ? { project: projectLabel } : undefined,
        })) || ""
      );
      if (!ctxText.includes("There is nothing stored about this yet")) {
        rawText = ctxText;
      }
    }

    const scopedText = filterScopedMemories(rawText, params.customerId);

    return {
      used: true,
      provider: "geniffy",
      spaceId: params.spaceId,
      customerId: params.customerId,
      customerName: params.customerName,
      briefingText: scopedText,
      matchedMemories: scopedText ? scopedText.split("\n").filter(Boolean) : [],
    };
  } catch (err) {
    return {
      used: false,
      provider: "unavailable",
      spaceId: params.spaceId,
      customerId: params.customerId,
      customerName: params.customerName,
      briefingText: "",
      matchedMemories: [],
      error: err instanceof Error ? err.message : "Geniffy briefing failed",
    };
  }
}

export async function saveCustomerMemory(
  params: {
    shopId: string;
    spaceId: string;
    customerId: string;
    customerName: string;
    entityType: "order" | "payment" | "promise" | "preference";
    entityId: string;
    summary: string;
  },
  clientFactory: (apiKey: string) => GeniffyClientLike = defaultClientFactory
): Promise<{ saved: boolean; memoryId?: string; error?: string }> {
  const status = getIntegrationStatus();
  const env = getEnv();

  if (!status.geniffyConfigured) {
    return { saved: false, error: "GENIFFY_API_KEY is not configured." };
  }

  try {
    const client = clientFactory(env.geniffyApiKey);
    const space = client.space(params.spaceId);

    const taggedContent = `${buildCustomerMemoryTag(params.customerId)} Customer: ${params.customerName} | ${params.summary}`;
    const source = await space.memories.add({
      text: taggedContent,
      title: `${params.customerName} — ${params.entityType}`,
      externalId: `${params.entityType}_${params.entityId}`,
      labels: {
        project: buildCustomerProjectLabel(params.customerId),
        shop_id: params.shopId,
        customer_id: params.customerId,
        entity_type: params.entityType,
      },
    });

    const sourceId = source?.id || `${params.entityType}_${params.entityId}`;

    await saveGeniffyMemoryRef({
      shopId: params.shopId,
      customerId: params.customerId,
      entityType: params.entityType,
      entityId: params.entityId,
      memoryId: String(sourceId),
      contentSummary: taggedContent,
    });

    return { saved: true, memoryId: String(sourceId) };
  } catch (err) {
    return {
      saved: false,
      error: err instanceof Error ? err.message : "Failed to save memory to Geniffy",
    };
  }
}

export async function correctCustomerPaymentMemory(
  params: {
    shopId: string;
    spaceId: string;
    customerId: string;
    customerName: string;
    updatedStatement: string;
  },
  clientFactory: (apiKey: string) => GeniffyClientLike = defaultClientFactory
): Promise<{ correctedCount: number; savedNew: boolean; error?: string }> {
  const status = getIntegrationStatus();
  const env = getEnv();

  if (!status.geniffyConfigured) {
    return { correctedCount: 0, savedNew: false, error: "GENIFFY_API_KEY is not configured." };
  }

  try {
    const client = clientFactory(env.geniffyApiKey);
    const space = client.space(params.spaceId);
    const taggedUpdate = `${buildCustomerMemoryTag(params.customerId)} Customer: ${params.customerName} | ${params.updatedStatement}`;

    let correctedCount = 0;

    // Locate customer-specific memories in Geniffy so we can call memories.correct(numericId, text)
    if (space.memories.list) {
      const page = await space.memories.list({ q: params.customerName, limit: 10 });
      const customerTag = buildCustomerMemoryTag(params.customerId);
      const matching = (page?.memories || []).filter(
        (m) =>
          m.status === "current" &&
          (m.text.includes(customerTag) || m.text.toLowerCase().includes(params.customerName.toLowerCase())) &&
          (m.text.toLowerCase().includes("outstanding") ||
            m.text.toLowerCase().includes("paid") ||
            m.text.toLowerCase().includes("due"))
      );

      for (const mem of matching.slice(0, 2)) {
        try {
          await space.memories.correct(mem.id, taggedUpdate);
          correctedCount += 1;
        } catch {
          // Continue gracefully if memory was already retired
        }
      }
    }

    const refs = await listGeniffyMemoryRefs(params.shopId, params.customerId);
    for (const ref of refs.slice(0, 2)) {
      await markGeniffyMemoryCorrected(params.shopId, ref.memory_id);
    }

    const addRes = await saveCustomerMemory(
      {
        shopId: params.shopId,
        spaceId: params.spaceId,
        customerId: params.customerId,
        customerName: params.customerName,
        entityType: "payment",
        entityId: `corr_${Date.now()}`,
        summary: params.updatedStatement,
      },
      clientFactory
    );

    return { correctedCount, savedNew: addRes.saved };
  } catch (err) {
    return {
      correctedCount: 0,
      savedNew: false,
      error: err instanceof Error ? err.message : "Failed to correct Geniffy memory",
    };
  }
}
