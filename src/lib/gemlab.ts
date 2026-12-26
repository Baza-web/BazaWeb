import "server-only";
import { externalAppUrl } from "@/lib/externalApp";
import { Prisma, type GemLabIntegration } from "@prisma/client";
import { db } from "./db";
import { decryptToken, encryptToken } from "./tokenCrypto";
import { requireCurrentBusinessId } from "./tenantContext";
import { notifyStaff } from "./notifications";
import { GemLabApiError, gemLabApiConfigured, getMe, INTERACTIVE, type CallOptions } from "./gemlabApi";
import { GEMLAB_SCOPES, labShortName } from "./gemlabContract";

/**
 * GemLab ("GEM LABS") is a separate, independently-owned multi-tenant SaaS
 * for gemstone/jewellery testing laboratories — its own repo, database, and
 * auth (see docs/gemlab-integration.md). BazaWeb calls GemLab's Partner API
 * as an external consumer. A business can connect several of the
 * laboratories on it — Gem Research Lab Ceylon (GRL) is the first — with one
 * key per lab; which lab a key belongs to is something the lab tells us, not
 * something anyone picks from a list.
 *
 * This file owns the connections themselves: the encrypted keys, what each
 * lab says its key may do, and what happens when a lab stops accepting one.
 * The HTTP calls live in gemlabApi.ts, the response validation in
 * gemlabContract.ts, and everything about certificates and certification
 * requests in gemlabSync.ts.
 */
export const DEFAULT_LABORATORY_NAME = "Gem Research Lab Ceylon";

/**
 * Where the lab's own STAFF system (GemlabOS) lives, from
 * GEMLAB_STAFF_APP_URL — or null when that is unset or isn't a plain
 * absolute http(s) address, in which case the menu link simply isn't
 * rendered anywhere. Only ever read from the environment: nothing a user
 * types can become this link.
 *
 * This is a plain link, not single sign-on: the lab system keeps its own
 * accounts and its own login, and the address is used exactly as configured
 * — no token, id or email is ever added to it.
 */
export function gemLabStaffAppUrl(): string | null {
  return externalAppUrl(process.env.GEMLAB_STAFF_APP_URL);
}

/** GemLab OS's public front page, where anyone checks a certificate (GEMLAB_PUBLIC_URL), or null as above. */
export function gemLabPublicUrl(): string | null {
  return externalAppUrl(process.env.GEMLAB_PUBLIC_URL);
}

export function gemLabConnectConfigured() {
  return gemLabApiConfigured();
}

const LAB_ORDER: Prisma.GemLabIntegrationOrderByWithRelationInput[] = [{ connectedAt: "asc" }, { id: "asc" }];

/** Every lab this business has connected, oldest first. Always an explicit businessId — also called with no session. */
export async function connectedLabs(businessId: string): Promise<GemLabIntegration[]> {
  return db.gemLabIntegration.findMany({ where: { businessId, enabled: true }, orderBy: LAB_ORDER });
}

/** The same list for the Settings page: who connected each one, and never the key itself. */
export async function connectedLabsForSettings(businessId: string) {
  const rows = await db.gemLabIntegration.findMany({
    where: { businessId, enabled: true },
    include: { connectedBy: { select: { name: true } } },
    orderBy: LAB_ORDER,
  });
  return rows.map(({ encryptedApiKey: _key, ...lab }) => lab);
}

/** Never log or return this — it's only ever handed straight to gemlabApi.ts. */
export function apiKeyOf(integration: Pick<GemLabIntegration, "encryptedApiKey">): string {
  return decryptToken(integration.encryptedApiKey);
}

/* ------------------------------------------------------------------ */
/* What this business's key can do, in terms the UI can act on         */
/* ------------------------------------------------------------------ */

export type GemLabAccess = {
  /**
   * not_configured — this server has no GEMLAB_API_BASE_URL at all;
   * not_connected  — the business hasn't pasted a key yet;
   * needs_attention — the lab rejected the saved key (revoked/replaced);
   * ready          — connected (individual abilities below may still be off).
   */
  state: "not_configured" | "not_connected" | "needs_attention" | "ready";
  canLookupCertificates: boolean;
  canSendRequests: boolean;
  canReadRequests: boolean;
  laboratoryName: string;
};

type AccessSource = Pick<GemLabIntegration, "enabled" | "needsAttention" | "scopes" | "accessCheckedAt" | "laboratoryName">;

/**
 * A key whose access has never been checked (the lab was unreachable when
 * it was pasted) is treated as "probably fine — try it": the call itself
 * will come back 403 if not, and that 403 refreshes what we know.
 */
export function describeGemLabAccess(integration: AccessSource | null): GemLabAccess {
  const laboratoryName = integration?.laboratoryName || DEFAULT_LABORATORY_NAME;
  if (!gemLabApiConfigured()) {
    return { state: "not_configured", canLookupCertificates: false, canSendRequests: false, canReadRequests: false, laboratoryName };
  }
  if (!integration || !integration.enabled) {
    return { state: "not_connected", canLookupCertificates: false, canSendRequests: false, canReadRequests: false, laboratoryName };
  }
  if (integration.needsAttention) {
    return { state: "needs_attention", canLookupCertificates: false, canSendRequests: false, canReadRequests: false, laboratoryName };
  }
  const unknown = integration.accessCheckedAt === null;
  const has = (scope: string) => unknown || integration.scopes.includes(scope);
  return {
    state: "ready",
    canLookupCertificates: has(GEMLAB_SCOPES.certificatesRead),
    canSendRequests: has(GEMLAB_SCOPES.submissionsWrite),
    canReadRequests: has(GEMLAB_SCOPES.submissionsRead),
    laboratoryName,
  };
}

export type ConnectedLab = { connectionId: string; name: string; access: GemLabAccess };

export function toConnectedLabs(integrations: (AccessSource & { id: string })[]): ConnectedLab[] {
  return integrations.map((i) => {
    const access = describeGemLabAccess(i);
    return { connectionId: i.id, name: access.laboratoryName, access };
  });
}

/**
 * What the business can do across all its labs together: an ability is there
 * if any working connection has it, and the whole thing only counts as
 * needing attention when no connection works.
 */
export function combineGemLabAccess(labs: ConnectedLab[]): GemLabAccess {
  if (labs.length === 0) return describeGemLabAccess(null);
  const ready = labs.filter((lab) => lab.access.state === "ready");
  if (ready.length === 0) return labs[0].access;
  return {
    state: "ready",
    canLookupCertificates: ready.some((lab) => lab.access.canLookupCertificates),
    canSendRequests: ready.some((lab) => lab.access.canSendRequests),
    canReadRequests: ready.some((lab) => lab.access.canReadRequests),
    laboratoryName: ready[0].name,
  };
}

/* ------------------------------------------------------------------ */
/* Connecting / disconnecting / checking                                */
/* ------------------------------------------------------------------ */

export type ConnectResult =
  | { ok: true; verified: boolean; laboratoryName: string }
  | { ok: false; error: string };

/**
 * Stores a lab's Partner API key for this business, encrypted at rest.
 * Without `replaceConnectionId` it adds a lab (or, if that lab is already
 * connected, gives it the new key); with it, it replaces that connection's
 * key, and refuses one that belongs to a different lab. The key is checked
 * against the lab first:
 *  - the lab says it's wrong → nothing is saved;
 *  - the lab can't be reached → it IS saved (GemLab shows a key only once,
 *    so refusing here could lose it), marked as not yet checked.
 */
export async function connectGemLab(apiKey: string, staffId: string, replaceConnectionId?: string): Promise<ConnectResult> {
  const businessId = await requireCurrentBusinessId();
  const replacing = replaceConnectionId
    ? await db.gemLabIntegration.findFirst({ where: { id: replaceConnectionId, businessId } })
    : null;
  if (replaceConnectionId && !replacing) return { ok: false, error: "That lab is no longer connected — refresh the page and try again." };

  let me: Awaited<ReturnType<typeof getMe>> | null = null;
  try {
    me = await getMe(apiKey, INTERACTIVE);
  } catch (err) {
    if (err instanceof GemLabApiError && (err.kind === "unauthorized" || err.kind === "forbidden")) {
      return { ok: false, error: "The lab didn't recognise that key — check you copied all of it, or ask the lab for a new one." };
    }
    if (err instanceof GemLabApiError && err.kind === "not_configured") {
      return { ok: false, error: "This server isn't set up for GemLab yet." };
    }
    if (!(err instanceof GemLabApiError)) throw err;
    // unavailable / rate_limited / malformed: save it unchecked (see above).
  }

  if (replacing?.laboratoryId && me && me.laboratoryId !== replacing.laboratoryId) {
    return {
      ok: false,
      error: `That key belongs to ${me.laboratoryName || "a different lab"}, not ${replacing.laboratoryName || "this lab"}. To add it as well, use "Connect another lab".`,
    };
  }

  const now = new Date();
  const checked = {
    scopes: me?.scopes ?? [],
    credentialName: me?.credentialName ?? null,
    accessCheckedAt: me ? now : null,
    needsAttention: false,
    attentionReason: null,
    attentionSince: null,
    lastRefreshError: null,
    lastRefreshErrorAt: null,
    // An unchecked replacement leaves the row saying which lab it was for.
    ...(me ? { laboratoryId: me.laboratoryId, laboratoryName: me.laboratoryName } : {}),
  };
  const saved = {
    encryptedApiKey: encryptToken(apiKey),
    apiKeyPrefix: apiKey.slice(0, 10),
    ...checked,
    enabled: true,
    connectedByStaffId: staffId,
    connectedAt: now,
  };

  const sameLab = me ? await db.gemLabIntegration.findFirst({ where: { businessId, laboratoryId: me.laboratoryId } }) : null;
  const target = sameLab ?? replacing;
  if (target) {
    await db.gemLabIntegration.update({ where: { id: target.id, businessId }, data: saved });
    // A never-identified connection turned out to be a lab that has its own row already.
    if (replacing && replacing.id !== target.id) await db.gemLabIntegration.deleteMany({ where: { id: replacing.id, businessId } });
  } else {
    await db.gemLabIntegration.create({ data: { businessId, ...saved } });
  }
  if (me) await adoptUnassignedRows(businessId, me);

  return { ok: true, verified: Boolean(me), laboratoryName: me?.laboratoryName || target?.laboratoryName || "the lab" };
}

/**
 * Certificates and requests recorded before their lab's id was known carry
 * only its name. Once the lab has identified itself, they are its own.
 */
async function adoptUnassignedRows(businessId: string, lab: { laboratoryId: string; laboratoryName: string | null }) {
  if (!lab.laboratoryName) return;
  const where = { businessId, laboratoryId: null, laboratoryName: lab.laboratoryName };
  const data = { laboratoryId: lab.laboratoryId };
  await db.gemLabCertificateLink.updateMany({ where: { ...where, publicCheck: false }, data });
  await db.gemLabSubmission.updateMany({ where, data });
}

/**
 * Removes one lab's key. Linked certificates and past requests stay on their
 * items as the last known copy (they're this business's records), but
 * nothing can refresh them until that lab is connected again — and after a
 * week without a refresh they drop off the public storefront (see
 * PUBLIC_MAX_AGE_DAYS in gemlabPublic.ts).
 */
export async function disconnectGemLab(connectionId: string): Promise<{ laboratoryName: string } | null> {
  const businessId = await requireCurrentBusinessId();
  const integration = await db.gemLabIntegration.findFirst({ where: { id: connectionId, businessId } });
  if (!integration) return null;
  await db.gemLabIntegration.deleteMany({ where: { id: integration.id, businessId } });
  return { laboratoryName: integration.laboratoryName || "the lab" };
}

type TestConnectionResult =
  | { ok: true; laboratoryId: string; laboratoryName: string; access: GemLabAccess }
  | { ok: false; error: string };

/**
 * Calls GET /me with one lab's stored key and saves what comes back
 * (which lab, which access). Also what clears a "needs attention" flag once
 * the key works again.
 */
export async function testGemLabConnection(connectionId: string): Promise<TestConnectionResult> {
  const businessId = await requireCurrentBusinessId();
  const integration = await db.gemLabIntegration.findFirst({ where: { id: connectionId, businessId } });
  if (!integration) return { ok: false, error: "That lab is no longer connected." };

  const result = await refreshGemLabAccess(integration, INTERACTIVE);
  if (result.ok) {
    return {
      ok: true,
      laboratoryId: result.integration.laboratoryId ?? "",
      laboratoryName: result.integration.laboratoryName || DEFAULT_LABORATORY_NAME,
      access: describeGemLabAccess(result.integration),
    };
  }
  switch (result.kind) {
    case "unauthorized":
      return { ok: false, error: "The lab no longer accepts this key — ask the lab for a new one, then paste it under Replace the key." };
    case "not_configured":
      return { ok: false, error: "This server isn't set up for GemLab yet — see DEPLOY.md for GEMLAB_API_BASE_URL." };
    case "rate_limited":
      return { ok: false, error: "The lab is busy right now — try again in a minute." };
    case "malformed":
      return { ok: false, error: "The lab answered, but not in a way we understand — check GEMLAB_API_BASE_URL points at GemLab's API." };
    default:
      return { ok: false, error: "Couldn't reach the lab — check your connection and try again." };
  }
}

/**
 * Re-reads GET /me and stores it. Takes the integration row (not a session)
 * so the scheduled refresh can call it per business with no tenant context.
 */
export async function refreshGemLabAccess(
  integration: GemLabIntegration,
  options?: CallOptions,
): Promise<{ ok: true; integration: GemLabIntegration } | { ok: false; kind: GemLabApiError["kind"] }> {
  let me;
  try {
    me = await getMe(apiKeyOf(integration), options);
  } catch (err) {
    if (!(err instanceof GemLabApiError)) throw err;
    if (err.kind === "unauthorized") await markGemLabKeyRejected(integration);
    return { ok: false, kind: err.kind };
  }

  const { businessId } = integration;
  const data = {
    scopes: me.scopes,
    laboratoryId: me.laboratoryId,
    laboratoryName: me.laboratoryName,
    credentialName: me.credentialName,
    accessCheckedAt: new Date(),
    needsAttention: false,
    attentionReason: null,
    attentionSince: null,
    // A different laboratory answering for this key: its request list is a different list.
    ...(integration.laboratoryId && integration.laboratoryId !== me.laboratoryId ? { requestsSyncedThrough: null } : {}),
  };
  let updated: GemLabIntegration;
  try {
    updated = await db.gemLabIntegration.update({ where: { id: integration.id, businessId }, data });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    // A key saved while the lab was unreachable turns out to be for a lab
    // this business already has: it becomes that connection's key.
    const [, existing] = await db.$transaction([
      db.gemLabIntegration.delete({ where: { id: integration.id, businessId } }),
      db.gemLabIntegration.update({
        where: { businessId_laboratoryId: { businessId, laboratoryId: me.laboratoryId } },
        data: { ...data, enabled: true, encryptedApiKey: integration.encryptedApiKey, apiKeyPrefix: integration.apiKeyPrefix },
      }),
    ]);
    updated = existing;
  }
  if (integration.laboratoryId !== me.laboratoryId) await adoptUnassignedRows(businessId, me);
  return { ok: true, integration: updated };
}

/**
 * A key saved while the lab was unreachable hasn't told us which lab it is
 * for. Anything that stores or judges certificates needs to know, so ask
 * first; a connection that is already identified is returned as it is.
 */
export async function identifyLab(
  integration: GemLabIntegration,
  options?: CallOptions,
): Promise<{ ok: true; integration: GemLabIntegration } | { ok: false; kind: GemLabApiError["kind"] }> {
  if (integration.accessCheckedAt && integration.laboratoryId) return { ok: true, integration };
  return refreshGemLabAccess(integration, options);
}

/**
 * The lab answered 401 for one of this business's keys. Flags the connection so
 * Settings shows it and the scheduled refresh stops using it, and tells
 * Owner/Admin — once, on the transition, not on every later attempt.
 */
export async function markGemLabKeyRejected(integration: Pick<GemLabIntegration, "id" | "businessId" | "laboratoryName">) {
  const flagged = await db.gemLabIntegration.updateMany({
    where: { id: integration.id, businessId: integration.businessId, needsAttention: false },
    data: { needsAttention: true, attentionReason: "KEY_REJECTED", attentionSince: new Date() },
  });
  if (flagged.count === 0) return;
  await notifyCertificationManagers(
    integration.businessId,
    `${labShortName(integration.laboratoryName)} connection needs attention`,
    `${integration.laboratoryName || "The lab"} no longer accepts this business's key, so its certificates can't be checked. An Owner can paste a new key in Settings.`,
    "/settings",
  );
}

/** Owner/Admin of ONE business — always an explicit businessId, because the scheduled refresh has no session to scope by. */
export async function notifyCertificationManagers(businessId: string, title: string, body: string, link: string) {
  const managers = await db.staff.findMany({
    where: { businessId, role: { in: ["OWNER", "ADMIN"] }, active: true },
    select: { id: true },
  });
  await Promise.all(
    managers.map((m) =>
      notifyStaff(m.id, "CERTIFICATION_UPDATE", title, body, link).catch((err) => {
        console.error("GemLab: couldn't deliver a certification notification", err instanceof Error ? err.message : err);
      }),
    ),
  );
}
