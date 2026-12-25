type Field = { kind: string; type: string; isRequired: boolean; relationFromFields?: readonly string[]; relationOnDelete?: string };
type Model = { name: string; fields: readonly (Field & { name: string })[] };

/** Not part of a business's own data, though they mention it: the platform owner's client list and support desk. */
const KEPT = new Set(["PlatformClient", "SupportTicket"]);

/**
 * Every table with a businessId, in an order in which one business can be
 * emptied: a table comes before the ones it can't exist without. Worked out
 * from the schema, so a table added later is never forgotten.
 */
export function deletionOrder(models: readonly Model[]): string[] {
  const waiting = new Map(models.filter((m) => m.fields.some((f) => f.name === "businessId") && !KEPT.has(m.name)).map((m) => [m.name, m]));
  const holds = (f: Field) => f.kind === "object" && !!f.relationFromFields?.length && (f.relationOnDelete ? f.relationOnDelete === "Restrict" || f.relationOnDelete === "NoAction" : f.isRequired);
  const order: string[] = [];
  while (waiting.size > 0) {
    const needed = new Set([...waiting.values()].flatMap((m) => m.fields.filter((f) => holds(f) && f.type !== m.name).map((f) => f.type)));
    const free = [...waiting.keys()].filter((name) => !needed.has(name));
    if (free.length === 0) throw new Error(`These tables hold each other: ${[...waiting.keys()].join(", ")}`);
    for (const name of free) waiting.delete(name);
    order.push(...free);
  }
  return order;
}
