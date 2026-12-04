import { NextRequest, NextResponse } from "next/server";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

export async function POST(req: NextRequest) {
  try {
    // Preserve exact raw payload bytes before any JSON parsing for HMAC-SHA256 verification
    const rawBody = await req.arrayBuffer();
    const upstream = await fetch(`${ORDERS_URL}/api/webhooks/cutluy`, {
      method: "POST",
      headers: {
        "Content-Type": req.headers.get("content-type") || "application/json",
        "X-CutLuy-Event": req.headers.get("x-cutluy-event") || "",
        "X-CutLuy-Signature": req.headers.get("x-cutluy-signature") || "",
      },
      body: rawBody,
      cache: "no-store",
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return NextResponse.json(
      { error: "webhook_proxy_error", message: err instanceof Error ? err.message : "Failed" },
      { status: 502 }
    );
  }
}
