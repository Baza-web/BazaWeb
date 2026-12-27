import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_EVENTS = new Set([
  "promotion.payment_settled.v1",
  "promotion.refunded.v1",
  "marketplace.commission_earned.v1",
  "wallet.credit_purchased.v1",
]);
const MAX_BODY_BYTES = 64 * 1024;

function verifySignature(rawBody: string, timestamp: string | null, signature: string | null) {
  const secret = process.env.SELL_ANYTHING_SHARED_SECRET;
  if (!secret || !timestamp || !signature || !/^\d{10,13}$/.test(timestamp)) return false;
  const seconds = timestamp.length === 13 ? Math.floor(Number(timestamp) / 1000) : Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300) return false;
  const expected = createHmac("sha256", secret).update(timestamp + "." + rawBody).digest();
  const suppliedHex = signature.replace(/^sha256=/, "");
  if (!/^[a-f0-9]{64}$/i.test(suppliedHex)) return false;
  const supplied = Buffer.from(suppliedHex, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Phase 2M: durable receipt only. This endpoint never posts or queues a journal entry. */
export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ accepted: false, error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
  }
  if (!verifySignature(rawBody, request.headers.get("x-baza-timestamp"), request.headers.get("x-baza-signature"))) {
    return NextResponse.json({ accepted: false, error: "INVALID_OR_EXPIRED_SIGNATURE" }, { status: 401 });
  }

  let body: unknown;
  try { body = JSON.parse(rawBody); } catch {
    return NextResponse.json({ accepted: false, error: "INVALID_JSON" }, { status: 400 });
  }
  if (!isRecord(body)) return NextResponse.json({ accepted: false, error: "INVALID_ENVELOPE" }, { status: 400 });

  const eventId = typeof body.eventId === "string" ? body.eventId.trim() : "";
  const eventType = typeof body.eventType === "string" ? body.eventType : "";
  const occurredAt = typeof body.occurredAt === "string" ? new Date(body.occurredAt) : new Date(NaN);
  const currency = typeof body.currency === "string" ? body.currency : "";
  const amountMinor = body.amountMinor;
  const sourceReference = typeof body.sourceReference === "string" ? body.sourceReference.trim() : "";
  const businessMappingKey = typeof body.businessMappingKey === "string" ? body.businessMappingKey.trim() : "";
  const payload = body.payload;

  if (!/^[A-Za-z0-9_-]{12,100}$/.test(eventId) ||
      !ALLOWED_EVENTS.has(eventType) ||
      !Number.isFinite(occurredAt.getTime()) ||
      occurredAt.getTime() > Date.now() + 5 * 60 * 1000 ||
      currency !== "LKR" ||
      !Number.isSafeInteger(amountMinor) || Number(amountMinor) < 0 || Number(amountMinor) > 2_000_000_000 ||
      !sourceReference || sourceReference.length > 120 ||
      !businessMappingKey || businessMappingKey.length > 100 ||
      !isRecord(payload)) {
    return NextResponse.json({ accepted: false, error: "INVALID_EVENT_FIELDS" }, { status: 400 });
  }

  // Destination is selected by server configuration, never by a seller-supplied business ID.
  const configuredMappingKey = process.env.SELL_ANYTHING_BUSINESS_MAPPING_KEY || "sell-anything-marketplace";
  const configuredBusinessSlug = process.env.SELL_ANYTHING_ERP_BUSINESS_SLUG;
  if (!configuredBusinessSlug || businessMappingKey !== configuredMappingKey) {
    return NextResponse.json({ accepted: false, error: "BUSINESS_MAPPING_NOT_CONFIGURED" }, { status: 503 });
  }

  const business = await db.business.findUnique({ where: { slug: configuredBusinessSlug }, select: { id: true, active: true } });
  if (!business || !business.active) {
    return NextResponse.json({ accepted: false, error: "MAPPED_BUSINESS_UNAVAILABLE" }, { status: 503 });
  }

  const payloadSha256 = createHash("sha256").update(rawBody).digest("hex");
  const existing = await db.sellAnythingEventInbox.findUnique({
    where: { businessId_eventId: { businessId: business.id, eventId } },
    select: { id: true, payloadSha256: true, status: true, receivedAt: true },
  });
  if (existing) {
    if (existing.payloadSha256 !== payloadSha256) {
      return NextResponse.json({ accepted: false, error: "EVENT_ID_PAYLOAD_CONFLICT" }, { status: 409 });
    }
    return NextResponse.json({ accepted: true, duplicate: true, receiptId: existing.id, status: existing.status, receivedAt: existing.receivedAt });
  }

  try {
    const receipt = await db.sellAnythingEventInbox.create({
      data: {
        businessId: business.id,
        eventId,
        eventType,
        occurredAt,
        currency,
        amountMinor: Number(amountMinor),
        sourceReference,
        businessMappingKey,
        payload: payload as object,
        payloadSha256,
        status: "RECEIVED",
      },
      select: { id: true, status: true, receivedAt: true },
    });
    return NextResponse.json({ accepted: true, duplicate: false, receiptId: receipt.id, status: receipt.status, receivedAt: receipt.receivedAt }, { status: 202 });
  } catch {
    // A concurrent retry can win the unique constraint between the lookup and insert.
    const raced = await db.sellAnythingEventInbox.findUnique({
      where: { businessId_eventId: { businessId: business.id, eventId } },
      select: { id: true, payloadSha256: true, status: true, receivedAt: true },
    });
    if (raced && raced.payloadSha256 === payloadSha256) {
      return NextResponse.json({ accepted: true, duplicate: true, receiptId: raced.id, status: raced.status, receivedAt: raced.receivedAt });
    }
    return NextResponse.json({ accepted: false, error: "EVENT_RECEIPT_WRITE_FAILED" }, { status: 503 });
  }
}
