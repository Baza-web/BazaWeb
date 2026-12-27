import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

function validSignature(rawBody: string, timestamp: string | null, signature: string | null) {
  const secret = process.env.SELL_ANYTHING_SHARED_SECRET;
  if (!secret || !timestamp || !signature || !/^\d{10,13}$/.test(timestamp)) return false;
  const seconds = timestamp.length === 13 ? Math.floor(Number(timestamp) / 1000) : Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300) return false;
  const expected = createHmac("sha256", secret).update(timestamp + "." + rawBody).digest("hex");
  const supplied = signature.replace(/^sha256=/, "");
  if (!/^[a-f0-9]{64}$/i.test(supplied)) return false;
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(supplied, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Authenticated connectivity probe. This endpoint does not create accounting entries or expose tenant data. */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (!validSignature(rawBody, request.headers.get("x-baza-timestamp"), request.headers.get("x-baza-signature"))) {
    return NextResponse.json({ connected: false, error: "Invalid or expired integration signature." }, { status: 401 });
  }
  let payload: { event?: string; source?: string; requestId?: string };
  try { payload = JSON.parse(rawBody); } catch { return NextResponse.json({ connected: false, error: "Invalid JSON payload." }, { status: 400 }); }
  if (payload.event !== "integration.health_check" || payload.source !== "sell-anything") {
    return NextResponse.json({ connected: false, error: "Unsupported health-check payload." }, { status: 400 });
  }
  return NextResponse.json({ connected: true, service: "Baza ERP", integration: "Sell Anything", receivedAt: new Date().toISOString(), requestId: payload.requestId ?? null });
}
