import "server-only";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { unscopedDb } from "./db";
import { firstBusinessId } from "./platformAdmin";
import { cleanAccount, clientSystem, mayUse } from "./clientSystems";

/**
 * The platform's list of clients and what each may use. Not tenant data, so
 * it uses unscopedDb: every caller must have passed requirePlatformSuperadmin()
 * or isPlatformSuperadmin(), except answerAccess(), which checks a system's key.
 *
 * GemLog OS is switched off on Business.active and enforced in auth.ts. The
 * other systems ask answerAccess() (POST /api/platform/access).
 */

/** So a system with a runaway loop can't fill the table. */
const MAX_UNLISTED = 500;
const CHECKED_EVERY_MS = 5 * 60 * 1000;

export const hash = (key: string) => crypto.createHash("sha256").update(key).digest("hex");

const withDetails = {
  business: { select: { id: true, name: true, slug: true, active: true, plan: true, grantedFree: true, tools: true } },
  access: true,
} satisfies Prisma.PlatformClientInclude;

export const clientName = (c: { name: string; business?: { name: string } | null }) => c.business?.name ?? c.name;

export async function listClients(search = "") {
  const contains = { contains: search, mode: "insensitive" as const };
  const clients = await unscopedDb.platformClient.findMany({
    where: search ? { OR: [{ name: contains }, { contactName: contains }, { email: contains }, { business: { name: contains } }, { access: { some: { account: contains } } }] } : {},
    include: withDetails,
  });
  return clients.sort((a, b) => clientName(a).localeCompare(clientName(b)));
}

export const getClient = (id: string) => unscopedDb.platformClient.findUnique({ where: { id }, include: withDetails });

export const unlistedAccounts = () => unscopedDb.clientAccess.findMany({ where: { clientId: null }, orderBy: [{ system: "asc" }, { account: "asc" }] });

export async function connections() {
  return new Map((await unscopedDb.platformConnection.findMany()).map((c) => [c.system, c]));
}

export type ClientDetails = { name: string; contactName: string | null; email: string | null; phone: string | null; notes: string | null };

export const createClient = (data: ClientDetails) => unscopedDb.platformClient.create({ data });

/** `name` counts only for a client without a business here: a business is renamed in Platform Admin. */
export const updateClient = (id: string, data: ClientDetails) => unscopedDb.platformClient.update({ where: { id }, data });

/** Only a client with nothing on it: removing one with accounts would lose what is switched off. */
export async function removeClient(id: string): Promise<{ error?: string }> {
  const { count } = await unscopedDb.platformClient.deleteMany({ where: { id, businessId: null, access: { none: {} }, fees: { none: {} } } });
  return count ? {} : { error: "This client still has a system or a price written down. Switch the system off instead; that keeps them out and loses nothing." };
}

export type AccessChange = { system: string; allowed: boolean; account: string };

/** Everything on a client's page at once, or nothing of it. */
export async function saveAccess(clientId: string, gemLog: boolean | null, changes: AccessChange[], by: string): Promise<{ error?: string }> {
  const client = await getClient(clientId);
  if (!client) return { error: "This client is no longer on the list." };

  const wanted: { system: string; label: string; account: string; active: boolean }[] = [];
  for (const { system, allowed, account: typed } of changes) {
    const known = clientSystem(system);
    if (!known) return { error: "That system isn't in the list." };
    const current = client.access.find((a) => a.system === system);
    if (!typed.trim() && !allowed && !current) continue;
    const account = cleanAccount(typed);
    if (!account) return { error: `${known.label}: write their account, without spaces.` };
    wanted.push({ system, label: known.label, account, active: allowed });
  }

  if (gemLog === false && client.businessId && client.businessId === (await firstBusinessId())) {
    return { error: "This is your own business. It can't be switched off, or nobody could switch anything on again." };
  }

  const now = new Date();
  try {
    return await unscopedDb.$transaction(async (tx) => {
      if (gemLog !== null && client.businessId) await tx.business.update({ where: { id: client.businessId }, data: { active: gemLog } });
      for (const { system, label, account, active } of wanted) {
        const current = client.access.find((a) => a.system === system);
        const target = await tx.clientAccess.findUnique({ where: { system_account: { system, account } }, include: { client: { include: { business: true } } } });
        if (target?.client && target.clientId !== clientId) throw new Refused(`${label}: "${account}" already belongs to ${clientName(target.client)}.`);
        if (current && current.account !== account) {
          // An account the system really uses keeps its on or off; a typing mistake goes.
          if (current.lastCheckedAt) await tx.clientAccess.update({ where: { id: current.id }, data: { clientId: null } });
          else await tx.clientAccess.delete({ where: { id: current.id } });
        }
        if (current?.account === account && current.active === active) continue;
        const data = { clientId, active, changedByEmail: by, changedAt: now };
        await tx.clientAccess.upsert({ where: { system_account: { system, account } }, create: { system, account, ...data }, update: data });
      }
      return {};
    });
  } catch (err) {
    if (err instanceof Refused) return { error: err.message };
    throw err;
  }
}

class Refused extends Error {}

/** Puts an account a system reported on a client's list, as it is: on stays on, off stays off. */
export async function attachAccount(accessId: string, clientId: string | null, by: string): Promise<{ error?: string; clientId?: string }> {
  const row = await unscopedDb.clientAccess.findUnique({ where: { id: accessId } });
  if (!row || row.clientId) return { error: "This account is already on the list." };
  const label = clientSystem(row.system)?.label ?? row.system;
  try {
    const id = await unscopedDb.$transaction(async (tx) => {
      const owner = clientId ?? (await tx.platformClient.create({ data: { name: row.accountName ?? row.account } })).id;
      await tx.clientAccess.update({ where: { id: row.id }, data: { clientId: owner, changedByEmail: by, changedAt: new Date() } });
      return owner;
    });
    return { clientId: id };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { error: `That client already has an account in ${label}.` };
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") return { error: "That client is no longer on the list." };
    throw err;
  }
}

/** A new key for a system; the one before it stops working. Shown once, kept only as a hash. */
export async function newConnectionKey(system: string, by: string): Promise<string> {
  const key = `bzk_${crypto.randomBytes(32).toString("base64url")}`;
  const data = { keyHash: hash(key), createdByEmail: by, createdAt: new Date(), lastUsedAt: null };
  await unscopedDb.platformConnection.upsert({ where: { system }, create: { system, ...data }, update: data });
  return key;
}

export const setOnlyListed = (system: string, onlyListed: boolean) => unscopedDb.platformConnection.updateMany({ where: { system }, data: { onlyListed } });

/** What a system is told about one of its accounts. Null: the key isn't one of ours. */
export async function answerAccess(key: string, accountValue: unknown, nameValue: unknown): Promise<{ allowed: boolean } | { error: string } | null> {
  const connection = await unscopedDb.platformConnection.findUnique({ where: { keyHash: hash(key) } });
  if (!connection) return null;
  const account = cleanAccount(accountValue);
  if (!account) return { error: "account is missing or can't be an account name" };

  const { system, onlyListed } = connection;
  const now = new Date();
  const old = (at: Date | null) => !at || now.getTime() - at.getTime() > CHECKED_EVERY_MS;
  const accountName = typeof nameValue === "string" ? nameValue.trim().slice(0, 120) || null : null;

  const row = await unscopedDb.clientAccess.findUnique({ where: { system_account: { system, account } } });
  if (old(connection.lastUsedAt)) await unscopedDb.platformConnection.update({ where: { system }, data: { lastUsedAt: now } });
  if (row) {
    if (old(row.lastCheckedAt)) await unscopedDb.clientAccess.update({ where: { id: row.id }, data: { lastCheckedAt: now, ...(accountName ? { accountName } : {}) } });
  } else if ((await unscopedDb.clientAccess.count({ where: { system, clientId: null } })) < MAX_UNLISTED) {
    // Seen for the first time: the owner finds it under "Not on the list yet". Two questions at once is fine.
    await unscopedDb.clientAccess.createMany({ data: [{ system, account, accountName, lastCheckedAt: now }], skipDuplicates: true });
  }
  return { allowed: mayUse(row, onlyListed) };
}

