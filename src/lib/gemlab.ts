import "server-only";
import { db } from "./db";
import { decryptToken, encryptToken } from "./tokenCrypto";
import { requireCurrentBusinessId } from "./tenantContext";

/**
 * GemLab ("GEM LABS") is a separate, independently-owned multi-tenant SaaS
 * for gemstone/jewellery testing laboratories — its own repo, database, and
 * auth (see docs/gemlab-integration.md). This is a thin HTTP client calling
 * GemLab's Partner API as an external consumer, scoped to one laboratory —
 * Gem Research Lab Ceylon ("grl") — not a configurable directory, since
 * GRL is Baza Group's own lab and the only one BazaWeb businesses submit to
 * for now. Phase 0 proves the credential round-trips (GET /partner/me);
 * it does not submit samples or fetch certificates yet.
 */
const DEFAULT_LABORATORY_SLUG = "grl";

export function gemLabConnectConfigured() {
  return Boolean(process.env.GEMLAB_API_BASE_URL);
}

function apiBaseUrl() {
  const base = process.env.GEMLAB_API_BASE_URL;
  if (!base) throw new Error("GEMLAB_API_BASE_URL environment variable is not set");
  return base.replace(/\/+$/, "");
}

export async function getGemLabIntegration(businessId?: string) {
  const id = businessId ?? (await requireCurrentBusinessId());
  return db.gemLabIntegration.findUnique({ where: { id }, include: { connectedBy: true } });
}

export async function isGemLabConfigured(businessId?: string) {
  const integration = await getGemLabIntegration(businessId);
  return Boolean(integration?.enabled);
}

/** Stores (or replaces) this business's own GemLab Partner API key, encrypted at rest. */
export async function connectGemLab(apiKey: string, staffId: string) {
  const businessId = await requireCurrentBusinessId();
  await db.gemLabIntegration.upsert({
    where: { id: businessId },
    create: {
      id: businessId,
      businessId,
      encryptedApiKey: encryptToken(apiKey),
      apiKeyPrefix: apiKey.slice(0, 10),
      laboratorySlug: DEFAULT_LABORATORY_SLUG,
      enabled: true,
      connectedByStaffId: staffId,
    },
    update: {
      encryptedApiKey: encryptToken(apiKey),
      apiKeyPrefix: apiKey.slice(0, 10),
      enabled: true,
      connectedByStaffId: staffId,
    },
  });
}

export async function disconnectGemLab() {
  const businessId = await requireCurrentBusinessId();
  await db.gemLabIntegration.delete({ where: { id: businessId } }).catch(() => {});
}

type TestConnectionResult = { ok: true; laboratoryId: string } | { ok: false; error: string };

/**
 * Calls GemLab's partner smoke route (GET /api/v1/partner/me) with this
 * business's stored key, proving the credential actually resolves to a
 * laboratory — not just that something is saved. See docs/gemlab-integration.md
 * for the exact header/response contract once GemLab's own Partner API ships.
 */
export async function testGemLabConnection(businessId?: string): Promise<TestConnectionResult> {
  const integration = await getGemLabIntegration(businessId);
  if (!integration) return { ok: false, error: "No GemLab API key is saved yet." };

  const apiKey = decryptToken(integration.encryptedApiKey);
  try {
    const res = await fetch(`${apiBaseUrl()}/api/v1/partner/me`, {
      headers: { Authorization: `ApiKey ${apiKey}` },
    });
    if (!res.ok) {
      return { ok: false, error: `GemLab rejected the request (${res.status}).` };
    }
    const data = (await res.json()) as { laboratoryId?: string };
    if (!data.laboratoryId) return { ok: false, error: "GemLab responded without a laboratory id." };
    return { ok: true, laboratoryId: data.laboratoryId };
  } catch {
    return { ok: false, error: "Couldn't reach GemLab — check GEMLAB_API_BASE_URL and try again." };
  }
}
