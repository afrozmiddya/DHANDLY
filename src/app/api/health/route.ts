import { NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/env";

export async function GET() {
  const status = getIntegrationStatus();
  return NextResponse.json({
    product: "DHANDLY",
    status: "ok",
    integrations: status,
    timestamp: new Date().toISOString(),
  });
}
