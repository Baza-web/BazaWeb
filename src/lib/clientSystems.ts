/**
 * The systems a client can be given, besides GemLog OS (which is this app, so
 * its switch is Business.active). Pure rules, no database: see clientAccess.ts.
 * Aura Trading Lab is not here: it has no clients while its subscriptions are on hold.
 */
export type ClientSystem = { key: string; label: string; accountHint: string };

export const CLIENT_SYSTEMS: ClientSystem[] = [
  { key: "gemlab-os", label: "GemLab OS", accountHint: "Their laboratory code, for example gem-research-lab-ceylon" },
  { key: "content-engine", label: "YouTube Automation (Content Engine)", accountHint: "A code. Leave it empty: once they have signed in there, they appear under Not on the list yet, and you choose this client" },
  { key: "ceylon-tea", label: "Ceylon Tea", accountHint: "Their factory's short name, for example ambethenna-tea-factory" },
  { key: "realty-os", label: "Prime OS (RealtyOS)", accountHint: "Their own web address, for example bazarealty.baza-boutique.com" },
  { key: "dineflow", label: "DineFlow", accountHint: "The name of their restaurant's account" },
  { key: "slaps", label: "SLAPS", accountHint: "The name of their association's account" },
];

export const clientSystem = (key: string) => CLIENT_SYSTEMS.find((s) => s.key === key);

export const MAX_ACCOUNT = 190;

/** One spelling per account, whoever typed it. Null when it can't be an account name. */
export function cleanAccount(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const account = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  // eslint-disable-next-line no-control-regex
  return account && account.length <= MAX_ACCOUNT && !/[\s\u0000-\u001f]/.test(account) ? account : null;
}

/** The answer a system gets. Only an account on a client's list, or a system that isn't strict, may be let in. */
export function mayUse(row: { active: boolean; clientId: string | null } | null, onlyListed: boolean): boolean {
  if (row && !row.active) return false;
  return Boolean(row?.clientId) || !onlyListed;
}

export type ConnectionState = "none" | "waiting" | "working" | "silent";

/** A system that is connected asks all day long; a day without a question means something is wrong. */
export function connectionState(connection: { lastUsedAt: Date | null } | null | undefined, now = Date.now()): ConnectionState {
  if (!connection) return "none";
  if (!connection.lastUsedAt) return "waiting";
  return now - connection.lastUsedAt.getTime() < 24 * 60 * 60 * 1000 ? "working" : "silent";
}
