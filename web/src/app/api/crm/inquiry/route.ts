import { NextRequest, NextResponse } from "next/server";

const ORDERS_URL = (process.env.ORDERS_URL || "http://localhost:8000").replace(/\/$/, "");

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Invalid JSON request body." }, { status: 400 });
  }

  // Strictly allowlist public lead-capture fields only
  const payload = {
    name: typeof body.name === "string" ? body.name : "",
    contact_name: typeof body.contact_name === "string" ? body.contact_name : "",
    partner_name: typeof body.partner_name === "string" ? body.partner_name : undefined,
    email_from: typeof body.email_from === "string" ? body.email_from : "",
    phone: typeof body.phone === "string" ? body.phone : undefined,
    country_code: typeof body.country_code === "string" ? body.country_code : undefined,
    description: typeof body.description === "string" ? body.description : undefined,
    expected_revenue:
      typeof body.expected_revenue === "number" || typeof body.expected_revenue === "string"
        ? Number(body.expected_revenue) || 0
        : undefined,
    utm_source: typeof body.utm_source === "string" ? body.utm_source : "storefront",
    utm_medium: typeof body.utm_medium === "string" ? body.utm_medium : "quote_modal",
    utm_campaign: typeof body.utm_campaign === "string" ? body.utm_campaign : undefined,
    company_website_hp: typeof body.company_website_hp === "string" ? body.company_website_hp : "",
    source: "web",
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const clientIp = req.headers.get("x-real-ip")?.trim();
    const res = await fetch(`${ORDERS_URL}/api/public/crm/leads`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(clientIp ? { "X-Forwarded-For": clientIp } : {}),
      },
      body: JSON.stringify(payload),
    });

    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = { error: "upstream_error", message: "Unexpected response from CRM service." };
    }
    return NextResponse.json(parsed, { status: res.status });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      { error: "upstream_unavailable", message: isAbort ? "Request timed out." : "CRM service unavailable." },
      { status: isAbort ? 504 : 502 }
    );
  } finally {
    clearTimeout(timeout);
  }
}
