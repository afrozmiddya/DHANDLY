import { describe, expect, it } from "vitest";
import { getIntegrationStatus } from "@/lib/env";
import { DhandlyError } from "@/lib/db/repository";
import { handleApiError } from "@/lib/api-response";
import { classifyGeminiFailure, redactProviderSecrets } from "@/lib/ai/engine";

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

  it("classifies 401/403, 429/quota, 503, 404, and timeouts cleanly and redacts secrets", () => {
    expect(classifyGeminiFailure({ status: 401 }).code).toBe("CONFIG_ERROR");
    expect(classifyGeminiFailure({ status: 403 }).code).toBe("CONFIG_ERROR");
    expect(classifyGeminiFailure({ status: 404 }).code).toBe("CONFIG_ERROR");
    expect(classifyGeminiFailure({ status: 429 }).code).toBe("SERVICE_UNAVAILABLE");
    expect(classifyGeminiFailure({ status: 503 }).code).toBe("SERVICE_UNAVAILABLE");
    const timeoutErr = new Error("The operation was aborted due to timeout");
    timeoutErr.name = "TimeoutError";
    expect(classifyGeminiFailure({ err: timeoutErr }).code).toBe("SERVICE_UNAVAILABLE");

    const redacted = redactProviderSecrets(
      "https://generativelanguage.googleapis.com/v1beta/models/x?key=AIzaSyAbcdefghijklmnopqrstuvwxyz123"
    );
    expect(redacted).not.toContain("AIzaSyAbcdefghijklmnopqrstuvwxyz123");
    expect(redacted).toContain("[REDACTED]");
  });
});
