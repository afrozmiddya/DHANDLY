import { NextRequest, NextResponse } from "next/server";
import { processWhatsAppWebhook, verifyWebhookChallenge } from "@/lib/whatsapp/webhook";

export async function GET(req: NextRequest) {
  const res = verifyWebhookChallenge(req.nextUrl.searchParams);
  return new NextResponse(res.body, {
    status: res.status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");
  const result = await processWhatsAppWebhook(rawBody, signature);
  return NextResponse.json(result.body, { status: result.status });
}
