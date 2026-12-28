/** Explicit immutable tenant/staff identity bindings, never an email claim. */
export type PlatformPrincipal = { businessId: string; staffId: string };

const ID = /^[A-Za-z0-9_-]{1,100}$/;

export function matchesPlatformPrincipal(config: string | undefined, principal: PlatformPrincipal): boolean {
  if (!config || !ID.test(principal.businessId) || !ID.test(principal.staffId)) return false;
  const tuples = config.split(",").map(value => value.trim());
  // One malformed item makes configuration unusable rather than falling back.
  if (tuples.some(tuple => {
    const ids = tuple.split(":");
    return ids.length !== 2 || !ids.every(id => ID.test(id));
  }) || new Set(tuples).size !== tuples.length) return false;
  return tuples.includes(principal.businessId + ":" + principal.staffId);
}
