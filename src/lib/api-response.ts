import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DhandlyError } from "@/lib/db/repository";

export function handleApiError(err: unknown) {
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
