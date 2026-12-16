import { describe, expect, it } from "vitest";
import { getIntegrationStatus } from "@/lib/env";
import { DhandlyError } from "@/lib/db/repository";
import { handleApiError } from "@/lib/api-response";

describe("AI Provider Configuration & Error Mapping", () => {
  it("does not silently fall back to Gemini when AI_PROVIDER=openai and OPENAI_API_KEY is missing", () => {
    const prevProvider = process.env.AI_PROVIDER;
    const prevOpenai = process.env.OPENAI_API_KEY;
    const prevGemini = process.env.GEMINI_API_KEY;
    try {
      process.env.AI_PROVIDER = "openai";
      process.env.OPENAI_API_KEY = "";
      process.env.GEMINI_API_KEY = "AIza-fake-gemini-key";
      const status = getIntegrationStatus();
      expect(status.aiProvider).toBe("none");
      expect(status.aiConfigured).toBe(false);
    } finally {
      process.env.AI_PROVIDER = prevProvider;
      process.env.OPENAI_API_KEY = prevOpenai;
      process.env.GEMINI_API_KEY = prevGemini;
    }
  });

  it("maps SERVICE_UNAVAILABLE DhandlyError to HTTP 503", async () => {
    const res = handleApiError(
      new DhandlyError("AI assistant is temporarily busy.", "SERVICE_UNAVAILABLE")
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain("temporarily busy");
  });
});
