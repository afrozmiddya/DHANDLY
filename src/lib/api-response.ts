import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { DhandlyError } from "@/lib/db/repository";

export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024; // 1 MB

export async function parseJsonBodyWithLimit<T = unknown>(
  req: NextRequest,
  maxBytes: number = DEFAULT_MAX_BODY_BYTES
): Promise<T> {
  const contentLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new PayloadTooLargeError(`Request body exceeds ${maxBytes} bytes limit.`);
  }
  const raw = await req.text();
  if (Buffer.byteLength(raw, "utf8") > maxBytes) {
    throw new PayloadTooLargeError(`Request body exceeds ${maxBytes} bytes limit.`);
  }
  return JSON.parse(raw) as T;
}

export class PayloadTooLargeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PayloadTooLargeError";
  }
}

export function handleApiError(err: unknown) {
  if (err instanceof PayloadTooLargeError) {
    return NextResponse.json({ error: err.message, code: "PAYLOAD_TOO_LARGE" }, { status: 413 });
  }
  if (err instanceof SyntaxError) {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", details: err.flatten().fieldErrors },
      { status: 400 }
    );
  }
  if (err instanceof DhandlyError) {
    const statusMap: Record<DhandlyError["code"], number> = {
      UNAUTHORIZED: 401,
      FORBIDDEN: 403,
      NOT_FOUND: 404,
      VALIDATION: 400,
      INSUFFICIENT_STOCK: 409,
      CONFLICT: 409,
      CONFIG_ERROR: 503,
      SERVICE_UNAVAILABLE: 503,
    };
    return NextResponse.json({ error: err.message, code: err.code }, { status: statusMap[err.code] });
  }
  const message = err instanceof Error ? err.message : "Internal server error";
  return NextResponse.json({ error: message }, { status: 500 });
}
