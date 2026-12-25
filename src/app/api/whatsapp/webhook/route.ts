import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { notifyStaff } from "@/lib/notifications";
import {
  extractOrderFromImage,
  extractOrderFromText,
  classifyOrderUpdateIntent,
  classifyDesignRequestIntent,
  generateNecklaceMockup,
  aiConfigured,
  imageGenConfigured,
} from "@/lib/ai";
import type { OrderUpdateIntent, DesignRequestIntent } from "@/lib/ai";
import { saveUploadedFile } from "@/lib/uploads";
import { normalizePhone } from "@/lib/matching";
import { verifyWebhookSignature, fetchWhatsAppMedia, parseWebhookMessages, extractPhoneNumberId } from "@/lib/whatsapp";
import type { Business, Staff } from "@prisma/client";

const SALE_RECORDER_ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTANT"] as const;
const ORDER_MANAGER_ROLES = ["OWNER", "ADMIN", "MANAGER"] as const;

/**
 * Phase 0 "WhatsApp as centralized platform" (business-data scope): only a
 * message from a phone number matching an ACTIVE Staff row in the SAME
 * business the number belongs to (resolved just above, by
 * phone_number_id) can ever propose an order update — never a customer,
 * and never a staff member of a different business. Same last-9-digit
 * suffix match already used for customer-phone matching in
 * sales/actions.ts and orders/actions.ts.
 */
async function resolveSenderStaff(fromPhone: string, businessId: string): Promise<Staff | null> {
  const digits = normalizePhone(fromPhone);
  const suffix = digits.slice(-9);
  if (!suffix) return null;
  const staff = await db.staff.findMany({ where: { businessId, active: true, phone: { not: null } } });
  return staff.find((s) => s.phone && normalizePhone(s.phone).endsWith(suffix)) ?? null;
}

/**
 * Stores an ORDER_UPDATE suggestion — never applies anything itself. A
 * staff member reviews and approves it on /whatsapp-orders, which runs the
 * exact same changeOrderStatus/addOrderComment server actions (with their
 * normal RBAC/branch checks) as a manual edit would. targetOrderId is
 * resolved from intent.orderNumber scoped to THIS business only — a bare
 * order number is never trusted on its own, so a staff member can't
 * reference (or discover the existence of) another business's order.
 */
async function createOrderUpdateSuggestion(
  business: Business,
  senderStaff: Staff,
  message: { waMessageId: string; fromPhone: string; messageType: string; text: string | null },
  intent: Extract<OrderUpdateIntent, { isOrderUpdate: true }>,
) {
  const targetOrder = intent.orderNumber
    ? await db.order.findFirst({
        where: { orderNumber: { equals: intent.orderNumber.trim(), mode: "insensitive" }, businessId: business.id },
      })
    : null;

  await db.whatsAppInboundOrder.create({
    data: {
      fromPhone: message.fromPhone,
      waMessageId: message.waMessageId,
      messageType: message.messageType,
      rawText: message.text,
      externalOrderNumber: intent.orderNumber,
      extractedJson: { orderNumber: intent.orderNumber, status: intent.status, note: intent.note },
      kind: "ORDER_UPDATE",
      senderStaffId: senderStaff.id,
      targetOrderId: targetOrder?.id ?? null,
      proposedUpdate: intent.status
        ? { type: "STATUS_CHANGE", status: intent.status, note: intent.note }
        : { type: "NOTE", note: intent.note ?? message.text },
      businessId: business.id,
    },
  });

  const managers = await db.staff.findMany({
    where: {
      businessId: business.id,
      active: true,
      id: { not: senderStaff.id },
      OR: [
        { role: { in: [...ORDER_MANAGER_ROLES] } },
        { additionalRoles: { hasSome: [...ORDER_MANAGER_ROLES] } },
        ...(targetOrder ? [{ id: targetOrder.primaryStaffId }] : []),
      ],
    },
  });
  await Promise.all(
    managers.map((staff) =>
      notifyStaff(
        staff.id,
        "WHATSAPP_ORDER_RECEIVED",
        "WhatsApp order update",
        targetOrder
          ? `${senderStaff.name} proposed an update to ${targetOrder.orderNumber} — review on WhatsApp Orders.`
          : `${senderStaff.name} sent an order update that couldn't be matched to an order — review on WhatsApp Orders.`,
        `/whatsapp-orders`,
      ),
    ),
  );
}

/**
 * A CUSTOMER (never staff — resolveSenderStaff is checked first in the
 * caller, and ORDER_UPDATE wins when it matches) asked for a custom
 * name-necklace/engraving mockup. Generates a mockup image with AI (when
 * imageGenConfigured()) and stores an unreviewed WhatsAppInboundOrder — kind
 * DESIGN_REQUEST — for a staff member to check on /whatsapp-orders. This
 * NEVER sends anything back to the customer itself — see sendDesignMockup
 * in whatsapp-orders/actions.ts, the one place that does, only after a
 * staff member explicitly approves the mockup.
 */
async function createDesignRequest(
  business: Business,
  message: { waMessageId: string; fromPhone: string; messageType: string; text: string | null },
  intent: Extract<DesignRequestIntent, { isDesignRequest: true }>,
) {
  let mockupImagePath: string | null = null;
  let mockupPrompt: string | null = null;

  if (imageGenConfigured()) {
    const mockup = await generateNecklaceMockup({
      customerName: intent.customerName,
      engravingText: intent.engravingText,
      metal: intent.metal,
      styleNotes: intent.styleNotes,
    });
    if (mockup) {
      const mockupFile = new File([new Uint8Array(mockup.buffer)], "mockup.png", { type: mockup.mimeType });
      mockupImagePath = await saveUploadedFile(mockupFile, "whatsapp-mockups");
      mockupPrompt = [intent.customerName, intent.engravingText, intent.metal, intent.styleNotes].filter(Boolean).join(" · ") || null;
    }
  }

  await db.whatsAppInboundOrder.create({
    data: {
      fromPhone: message.fromPhone,
      waMessageId: message.waMessageId,
      messageType: message.messageType,
      rawText: message.text,
      customerNameGuess: intent.customerName,
      extractedJson: {
        customerName: intent.customerName,
        engravingText: intent.engravingText,
        metal: intent.metal,
        styleNotes: intent.styleNotes,
      },
      kind: "DESIGN_REQUEST",
      mockupImagePath,
      mockupPrompt,
      businessId: business.id,
    },
  });

  const recipients = await db.staff.findMany({
    where: {
      businessId: business.id,
      active: true,
      OR: [{ role: { in: [...ORDER_MANAGER_ROLES] } }, { additionalRoles: { hasSome: [...ORDER_MANAGER_ROLES] } }],
    },
  });
  await Promise.all(
    recipients.map((staff) =>
      notifyStaff(
        staff.id,
        "WHATSAPP_ORDER_RECEIVED",
        mockupImagePath ? "New necklace mockup ready" : "New design request",
        intent.customerName
          ? `${intent.customerName} wants a custom name necklace — review the mockup on WhatsApp Orders.`
          : "A customer wants a custom name necklace — review on WhatsApp Orders.",
        `/whatsapp-orders`,
      ),
    ),
  );
}

/**
 * Meta's subscription verification handshake — called once when the webhook
 * URL is registered in the App Dashboard, and whenever the verify token is
 * rotated. Must echo back `hub.challenge` as plain text if the mode/token
 * match what we configured, or Meta refuses to save the subscription.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(challenge ?? "", { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

/**
 * Receives inbound WhatsApp messages from Meta's Cloud API. Every delivery
 * is signature-verified against our App Secret before we touch it. We never
 * create a Sale here — just an AI-extracted, unreviewed
 * WhatsAppInboundOrder row for staff to pick up on the review queue
 * (/whatsapp-orders), exactly like the existing manual "Scan an order" flow
 * requires a human to click Record sale.
 */
export async function POST(request: Request) {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  const rawBody = await request.text();

  if (!appSecret || !verifyWebhookSignature(rawBody, request.headers.get("x-hub-signature-256"), appSecret)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: true });
  }

  // No session cookie exists on this unauthenticated route, so every query below is
  // scoped to `business.id` explicitly rather than relying on the Prisma extension's
  // automatic (cookie-derived) scoping — see src/lib/tenantContext.ts. Which business
  // owns this delivery is resolved from the receiving number's phone_number_id in the
  // payload itself (Business.whatsappPhoneNumberId), never guessed or defaulted to
  // "the first business" — more than one tenant can have WhatsApp connected now.
  const phoneNumberId = extractPhoneNumberId(payload);
  if (!phoneNumberId) {
    // A status-update-only delivery (message read/delivered receipts) has no
    // metadata.phone_number_id and carries no order to ingest — not an error.
    return NextResponse.json({ ok: true });
  }
  const business = await db.business.findUnique({ where: { whatsappPhoneNumberId: phoneNumberId } });
  if (!business) {
    console.error(`WhatsApp webhook: no business has connected phone_number_id ${phoneNumberId} — ignoring delivery.`);
    return NextResponse.json({ ok: true });
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const messages = parseWebhookMessages(payload);

  for (const message of messages) {
    try {
      const existing = await db.whatsAppInboundOrder.findUnique({ where: { waMessageId: message.waMessageId } });
      if (existing) continue;

      // Phase 0 "WhatsApp as centralized platform" (business-data scope): only a
      // verified staff sender's message is ever offered as an order UPDATE —
      // anyone else (customers, as always) only ever lands on the unchanged
      // new-order path below, regardless of what they write.
      if (message.text && aiConfigured()) {
        const senderStaff = await resolveSenderStaff(message.fromPhone, business.id);
        if (senderStaff) {
          const intent = await classifyOrderUpdateIntent(message.text);
          if (intent.isOrderUpdate) {
            await createOrderUpdateSuggestion(business, senderStaff, message, intent);
            continue;
          }
        }

        // Checked for any sender that isn't mid-ORDER_UPDATE above — usually a
        // customer (never a verified staff phone — see resolveSenderStaff),
        // but a staff member relaying a customer's design idea works the same
        // way. Falls through to the existing NEW_ORDER extraction below when
        // this doesn't match.
        const designIntent = await classifyDesignRequestIntent(message.text);
        if (designIntent.isDesignRequest) {
          await createDesignRequest(business, message, designIntent);
          continue;
        }
      }

      let extracted: Awaited<ReturnType<typeof extractOrderFromText>>;
      let mediaPath: string | null = null;

      if (!aiConfigured()) {
        extracted = {
          customerName: null,
          customerPhone: message.fromPhone,
          orderNumber: null,
          items: [],
          discount: null,
          amountPaid: null,
          paymentMethod: null,
          dueDate: null,
          handledBy: null,
          notes: message.text,
        };
      } else if (message.messageType === "image" && message.imageMediaId && accessToken) {
        const media = await fetchWhatsAppMedia(message.imageMediaId, accessToken);
        if (media) {
          extracted = await extractOrderFromImage(media.buffer, media.mimeType);
          const mediaFile = new File([media.buffer], "whatsapp-order.jpg", { type: media.mimeType });
          mediaPath = await saveUploadedFile(mediaFile, "whatsapp-orders");
        } else {
          extracted = {
            customerName: null,
            customerPhone: message.fromPhone,
            orderNumber: null,
            items: [],
            discount: null,
            amountPaid: null,
            paymentMethod: null,
            dueDate: null,
            handledBy: null,
            notes: message.text,
          };
        }
      } else if (message.text) {
        extracted = await extractOrderFromText(message.text);
      } else {
        continue;
      }

      await db.whatsAppInboundOrder.create({
        data: {
          fromPhone: message.fromPhone,
          waMessageId: message.waMessageId,
          messageType: message.messageType,
          rawText: message.text,
          mediaPath,
          externalOrderNumber: extracted.orderNumber,
          customerNameGuess: extracted.customerName,
          extractedJson: extracted,
          businessId: business.id,
        },
      });

      const recipients = await db.staff.findMany({
        where: {
          businessId: business.id,
          active: true,
          OR: [{ role: { in: [...SALE_RECORDER_ROLES] } }, { additionalRoles: { hasSome: [...SALE_RECORDER_ROLES] } }],
        },
      });
      await Promise.all(
        recipients.map((staff) =>
          notifyStaff(
            staff.id,
            "WHATSAPP_ORDER_RECEIVED",
            "New WhatsApp order",
            extracted.customerName ? `From ${extracted.customerName} — review and record the sale.` : "Review and record the sale.",
            `/whatsapp-orders`,
          ),
        ),
      );
    } catch (err) {
      console.error("WhatsApp webhook: failed to process one message:", err);
    }
  }

  return NextResponse.json({ ok: true });
}
