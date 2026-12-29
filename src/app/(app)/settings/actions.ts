"use server";

import { formatRate, isCurrencyCode, isUsableRate } from "@/lib/currency";
import { bookCurrencyLocked, ratesForBusiness, refreshRatesOlderThan, repriceItems } from "@/lib/exchangeRates";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { newContactNumber } from "@/lib/marketTrust";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canChooseMenu, canManageGemLogLink, canManageIntegrations, canManageLabSystemLink } from "@/lib/rbac";
import { logActivity } from "@/lib/activityLog";
import { disconnectDrive } from "@/lib/googleDrive";
import { disconnectMail } from "@/lib/googleMail";
import { connectGemLab, disconnectGemLab, testGemLabConnection } from "@/lib/gemlab";
import { db } from "@/lib/db";
import { saveUploadedFile } from "@/lib/uploads";
import { Prisma } from "@prisma/client";

export async function disconnectGoogleDrive() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  await disconnectDrive();
  revalidatePath("/settings");
}

export async function disconnectGmail() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  await disconnectMail();
  revalidatePath("/settings");
}

/**
 * Lets this business's own Owner upload their logo — shown in their own
 * AppShell sidebar and on their branded subdomain login page in place of
 * the platform's generic GEMFLOW mark (see src/components/GemflowLogo.tsx).
 * Business is the one model the tenant-scoping extension never auto-scopes
 * (see src/lib/db.ts), so the explicit `id: session.businessId` here — a
 * trusted value from the signed session, never user input — is what keeps
 * this scoped to the caller's own business; nothing here lets an Owner set
 * another business's logo.
 */
export async function updateBusinessLogo(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) {
    revalidatePath("/settings");
    return;
  }

  const logoUrl = await saveUploadedFile(file, "logos");
  if (!logoUrl) {
    redirect("/settings?error=" + encodeURIComponent("That file doesn't look like a real image (jpg/png/gif/webp)."));
  }

  await db.business.update({ where: { id: session.businessId }, data: { logoUrl } });
  revalidatePath("/settings");
  revalidatePath("/", "layout");
  redirect("/settings?success=" + encodeURIComponent("Logo updated."));
}

export async function removeBusinessLogo() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  await db.business.update({ where: { id: session.businessId }, data: { logoUrl: null } });
  revalidatePath("/settings");
  revalidatePath("/", "layout");
}

const PHONE_DIGITS_ONLY = /^\d{8,15}$/;

/**
 * Public storefront (Phase 1 — src/app/shop/, read-only catalog). The
 * number is kept as digits only (no "+", spaces or leading zero) because
 * that's exactly the format a wa.me link needs — see buildWhatsAppLink in
 * src/app/shop/page.tsx.
 */
export async function updateStorefrontSettings(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const enabled = formData.get("storefrontEnabled") === "on";
  const rawNumber = String(formData.get("whatsappContactNumber") ?? "").replace(/[^\d]/g, "");

  if (rawNumber && !PHONE_DIGITS_ONLY.test(rawNumber)) {
    redirect("/settings?error=" + encodeURIComponent("That WhatsApp number doesn't look right — digits only, country code first (e.g. 94771234567)."));
  }

  if (enabled) {
    const { subdomainEnabled } = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { subdomainEnabled: true } });
    if (!subdomainEnabled) throw new Error("Forbidden");
  }
  await db.business.update({
    where: { id: session.businessId },
    data: { storefrontEnabled: enabled, ...(await newContactNumber(session.businessId, rawNumber || null)) },
  });

  revalidatePath("/settings");
  redirect("/settings?success=" + encodeURIComponent("Storefront settings saved."));
}

/**
 * The id Meta assigns to THIS business's own WhatsApp Business phone number
 * (found in the Meta dashboard once the number is registered under the
 * platform's shared WhatsApp App — not a phone number itself, so no digits-
 * only format check). The inbound webhook (src/app/api/whatsapp/webhook/route.ts)
 * uses this to know which business a message belongs to; see
 * Business.whatsappPhoneNumberId in prisma/schema.prisma for why.
 */
export async function updateWhatsAppInboundSettings(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const raw = String(formData.get("whatsappPhoneNumberId") ?? "").trim();

  try {
    await db.business.update({
      where: { id: session.businessId },
      data: { whatsappPhoneNumberId: raw || null },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      redirect(
        "/settings?error=" +
          encodeURIComponent("That phone number id is already connected to another business — check the Meta dashboard."),
      );
    }
    throw err;
  }

  revalidatePath("/settings");
  redirect("/settings?success=" + encodeURIComponent("WhatsApp inbound settings saved."));
}

export async function saveGemLabApiKey(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");

  const apiKey = String(formData.get("apiKey") ?? "").trim();
  if (!apiKey) {
    redirect("/settings?error=" + encodeURIComponent("Paste the key the lab gave you."));
  }
  if (apiKey.length > 500 || /\s/.test(apiKey)) {
    redirect("/settings?error=" + encodeURIComponent("That doesn't look like a key — paste it exactly as the lab gave it, with no spaces."));
  }

  // The key is checked with the lab before it is kept; a key the lab rejects is never saved.
  // Set when replacing one lab's key; connectGemLab only accepts this business's own connections.
  const connectionId = formData.get("connectionId");
  const result = await connectGemLab(apiKey, session.staffId, typeof connectionId === "string" && connectionId ? connectionId : undefined);
  revalidatePath("/settings");
  revalidatePath("/certification");
  if (!result.ok) redirect("/settings?error=" + encodeURIComponent(result.error));
  // Who connected the lab, and when — never the key itself.
  await logActivity(session, {
    action: "Connected a lab",
    entityType: "SETTINGS",
    entityId: session.businessId,
    entityLabel: result.laboratoryName,
    summary: result.verified ? `Connected to ${result.laboratoryName}` : "Lab key saved (the lab couldn't be reached to check it)",
  });
  redirect(
    "/settings?success=" +
      encodeURIComponent(
        result.verified
          ? `Connected to ${result.laboratoryName}.`
          : "Key saved, but the lab couldn't be reached to check it — use Test connection in a few minutes.",
      ),
  );
}

export async function disconnectGemLabIntegration(connectionId: string) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const removed = typeof connectionId === "string" ? await disconnectGemLab(connectionId) : null;
  if (!removed) return; // already disconnected (or never this business's)
  await logActivity(session, {
    action: "Disconnected a lab",
    entityType: "SETTINGS",
    entityId: session.businessId,
    entityLabel: removed.laboratoryName,
    summary: `The key for ${removed.laboratoryName} was removed; its linked certificates are kept but no longer re-checked`,
  });
  revalidatePath("/settings");
  revalidatePath("/certification");
}

export async function checkGemLabConnection(connectionId: string) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const result = await testGemLabConnection(typeof connectionId === "string" ? connectionId : "");
  revalidatePath("/settings");
  revalidatePath("/certification");
  if (!result.ok) redirect("/settings?error=" + encodeURIComponent(result.error));
  const can = [
    result.access.canLookupCertificates ? "look up certificates" : null,
    result.access.canSendRequests ? "send certification requests" : null,
  ].filter(Boolean);
  redirect(
    "/settings?success=" +
      encodeURIComponent(
        `Connected to ${result.laboratoryName}. This key can ${can.length > 0 ? can.join(" and ") : "only confirm the connection — ask the lab for a key with certificate access"}.`,
      ),
  );
}

/**
 * "Show Gem Research Lab system in the menu" — per business, off by default.
 * Owner/Admin only, checked here (the Settings page that shows the switch is
 * itself Owner-only, but an action is reachable without its page). Business
 * is the one model the tenant extension doesn't scope, so the row is picked
 * by the session's own businessId — never by anything the form sends.
 */
export async function updateLabSystemLink(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageLabSystemLink(session.roles)) throw new Error("Forbidden");

  const show = formData.get("showGemLabStaffLink") === "on";
  await db.business.update({ where: { id: session.businessId }, data: { showGemLabStaffLink: show } });
  await logActivity(session, {
    action: show ? "Turned on the Gem Research Lab menu link" : "Turned off the Gem Research Lab menu link",
    entityType: "SETTINGS",
    entityId: session.businessId,
    entityLabel: "GemLab certification",
    summary: show
      ? "Gem Research Lab system link is now shown in the menu"
      : "Gem Research Lab system link is no longer shown in the menu",
  });
  revalidatePath("/", "layout");
  redirect(
    "/settings?success=" +
      encodeURIComponent(show ? "Gem Research Lab is now in the menu." : "Gem Research Lab has been removed from the menu."),
  );
}

/** "Show GemLog Marketplace in the menu" — same rules as updateLabSystemLink above. */
export async function updateGemLogLink(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageGemLogLink(session.roles)) throw new Error("Forbidden");

  const show = formData.get("showGemLogLink") === "on";
  await db.business.update({ where: { id: session.businessId }, data: { showGemLogLink: show } });
  await logActivity(session, {
    action: show ? "Turned on the GemLog Marketplace menu link" : "Turned off the GemLog Marketplace menu link",
    entityType: "SETTINGS",
    entityId: session.businessId,
    entityLabel: "GemLog Marketplace",
    summary: show ? "GemLog Marketplace link is now shown in the menu" : "GemLog Marketplace link is no longer shown in the menu",
  });
  revalidatePath("/", "layout");
  redirect("/settings?success=" + encodeURIComponent(show ? "GemLog Marketplace is now in the menu." : "GemLog Marketplace has been removed from the menu."));
}

function currencyResult(kind: "error" | "success", message: string): never {
  revalidatePath("/settings");
  redirect(`/settings?${kind}=${encodeURIComponent(message)}`);
}

/** The currency of the accounts. Possible only while nothing has been recorded in the present one — checked here, not just hidden in the form. */
export async function updateBookCurrency(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const currency = formData.get("currency");
  if (!isCurrencyCode(currency)) currencyResult("error", "Choose a currency from the list.");
  if (currency === session.currency) currencyResult("success", `Your accounts are in ${currency}.`);
  if (await bookCurrencyLocked(session.businessId)) {
    currencyResult("error", `Your accounts stay in ${session.currency}: amounts are already recorded in it.`);
  }
  await db.$transaction([
    db.business.update({ where: { id: session.businessId }, data: { currency } }),
    // Typed rates were "in the old currency"; kept, they would be wrong.
    db.businessExchangeRate.deleteMany({ where: { businessId: session.businessId } }),
  ]);
  await logActivity(session, {
    action: "Changed the accounts' currency",
    entityType: "SETTINGS",
    entityId: session.businessId,
    entityLabel: "Currency",
    summary: `${session.currency} → ${currency}`,
  });
  currencyResult("success", `Your accounts are now in ${currency}.`);
}

/** The owner's own rate, used instead of the published one until removed. */
export async function saveOwnRate(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const currency = formData.get("currency");
  const rate = Number(formData.get("rate"));
  if (!isCurrencyCode(currency) || currency === session.currency) currencyResult("error", "Choose a currency from the list.");
  if (!isUsableRate(rate)) currencyResult("error", `Type how many ${session.currency} one ${currency} is worth, as a number above 0.`);
  await db.businessExchangeRate.upsert({
    where: { businessId_currency: { businessId: session.businessId, currency } },
    create: { businessId: session.businessId, currency, rate, setById: session.staffId },
    update: { rate, setById: session.staffId },
  });
  await repriceItems(session.businessId, await ratesForBusiness(session.businessId, session.currency));
  await logActivity(session, {
    action: "Set an exchange rate",
    entityType: "SETTINGS",
    entityId: session.businessId,
    entityLabel: "Currency",
    summary: `1 ${currency} = ${formatRate(rate)} ${session.currency}`,
  });
  currencyResult("success", `1 ${currency} = ${formatRate(rate)} ${session.currency} is now used everywhere.`);
}

/** "Update now". The published rates are shared by every business, so a press within ten minutes of the last fetch does not fetch again. */
export async function updateRatesNow() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const result = await refreshRatesOlderThan(10);
  if (result === "fresh") currencyResult("success", "You already have the latest exchange rates.");
  if (!result.ok) {
    console.error("Exchange rates:", result.reason);
    currencyResult("error", "New exchange rates could not be fetched. The last ones stay in use. Try again in a few minutes.");
  }
  await logActivity(session, {
    action: "Updated the exchange rates",
    entityType: "SETTINGS",
    entityId: session.businessId,
    entityLabel: "Currency",
    summary: `Published rates of ${result.day}`,
  });
  currencyResult("success", "Exchange rates updated.");
}

export async function removeOwnRate(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) throw new Error("Forbidden");
  const currency = formData.get("currency");
  if (!isCurrencyCode(currency)) currencyResult("error", "Choose a currency from the list.");
  await db.businessExchangeRate.deleteMany({ where: { businessId: session.businessId, currency } });
  await repriceItems(session.businessId, await ratesForBusiness(session.businessId, session.currency));
  await logActivity(session, {
    action: "Removed an exchange rate",
    entityType: "SETTINGS",
    entityId: session.businessId,
    entityLabel: "Currency",
    summary: `${currency}: back to the published rate`,
  });
  currencyResult("success", `The published rate is used for ${currency} again.`);
}

/** Full menu or the short one for gem traders (src/lib/simpleMenu.ts). Moves links only; changes nobody's access. */
export async function updateMenuStyle(formData: FormData) {
  const session = await requireSessionOrRedirect();
  if (!canChooseMenu(session.roles)) throw new Error("Forbidden");

  const simple = formData.get("menu") === "SHORT";
  await db.business.update({ where: { id: session.businessId }, data: { simpleMenu: simple } });
  await logActivity(session, {
    action: simple ? "Changed to the short menu" : "Changed to the full menu",
    entityType: "SETTINGS",
    entityId: session.businessId,
    entityLabel: "Menu",
    summary: simple ? "The menu shows everyday pages, the rest is under More" : "The menu shows every page",
  });

  revalidatePath("/", "layout");
  redirect("/settings?success=" + encodeURIComponent(simple ? "The short menu is on." : "The full menu is on."));
}
