import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/context";
import { DhandlyError } from "@/lib/db/repository";
import { handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    await requireAdminContext();
    return NextResponse.json({ destination: "/admin" });
  } catch (error) {
    if (error instanceof DhandlyError && error.code === "FORBIDDEN") {
      return NextResponse.json({ destination: "/app" });
    }
    return handleApiError(error);
  }
}
