import { NextRequest, NextResponse } from "next/server";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

export async function POST(req: NextRequest) {
  try {
    // Preserve exact raw payload bytes for Stripe-Signature verification
    const rawBody = await req.arrayBuffer();
    const upstream = await fetch(`${ORDERS_URL}/api/webhooks/stripe`, {
      method: "POST",
      headers: {
        "Content-Type": req.headers.get("content-type") || "application/json",
        "Stripe-Signature": req.headers.get("stripe-signature") || "",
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
