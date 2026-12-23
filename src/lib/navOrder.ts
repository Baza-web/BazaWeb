import "server-only";
import { db } from "./db";
import { requireCurrentBusinessId } from "./tenantContext";

/** Returns the saved sidebar order (list of hrefs), or [] if Owner/Admin has never customized it. One row per tenant, keyed by businessId. */
export async function getNavOrder(): Promise<string[]> {
  const row = await db.navSettings.findUnique({ where: { id: await requireCurrentBusinessId() } });
  return row?.order ?? [];
}

/**
 * Reorders `items` to match `order`, placing any item not mentioned in
 * `order` after the ones that are, in their original relative order — so a
 * newly added nav entry (or one hidden by RBAC for this role) never
 * disappears or jumps unexpectedly, it just lands at the end until someone
 * drags it somewhere else.
 *
 * An item is identified by its `key` when it has one, otherwise by its
 * href. Internal pages have no key (their href never changes); a link that
 * leaves the app carries a fixed key instead, because its address comes
 * from configuration and may change — the saved order must not be tied to
 * it, and must not store it.
 */
export function applyNavOrder<T extends { href: string; key?: string }>(items: T[], order: string[]): T[] {
  if (order.length === 0) return items;
  const rank = new Map(order.map((id, i) => [id, i]));
  const idOf = (item: T) => item.key ?? item.href;
  return [...items].sort((a, b) => {
    const ra = rank.has(idOf(a)) ? rank.get(idOf(a))! : order.length + items.indexOf(a);
    const rb = rank.has(idOf(b)) ? rank.get(idOf(b))! : order.length + items.indexOf(b);
    return ra - rb;
  });
}
