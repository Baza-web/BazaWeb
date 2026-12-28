/**
 * Central tenant query policy used by the Prisma extension and regression tests.
 * Models not explicitly exempted are tenant-owned. A missing request tenant
 * remains an explicit bypass for public/webhook flows; those routes must resolve
 * and constrain businessId themselves and are covered by the separate route audit.
 */
export const TENANT_UNSCOPED_MODELS = ["Business"] as const;
export const TENANT_WHERE_SCOPED_OPERATIONS = [
  "findFirst", "findFirstOrThrow", "findUnique", "findUniqueOrThrow", "findMany",
  "count", "aggregate", "groupBy", "update", "updateMany", "delete", "deleteMany",
] as const;
export const TENANT_CREATE_SCOPED_OPERATIONS = ["create", "createMany", "createManyAndReturn", "upsert"] as const;
export const TENANT_UNSCOPED_WITHOUT_CONTEXT = "EXPLICIT_CALLER_RESPONSIBILITY" as const;

/**
 * Pure tenant-scope transformation shared by Prisma and tests.
 * Caller-supplied businessId values are always overwritten by the verified
 * request tenant. No-context public/webhook operations remain caller-owned.
 */
export function applyTenantScope(
  model: string,
  operation: string,
  args: Record<string, any>,
  businessId: string | null | undefined,
): Record<string, any> {
  if (!businessId || (TENANT_UNSCOPED_MODELS as readonly string[]).includes(model)) return args;

  const scoped = { ...args };
  if ((TENANT_WHERE_SCOPED_OPERATIONS as readonly string[]).includes(operation)) {
    scoped.where = { ...(args.where ?? {}), businessId };
  } else if (operation === "upsert") {
    scoped.where = { ...(args.where ?? {}), businessId };
    scoped.create = { ...(args.create ?? {}), businessId };
  } else if (operation === "create") {
    scoped.data = { ...(args.data ?? {}), businessId };
  } else if (operation === "createMany" || operation === "createManyAndReturn") {
    scoped.data = Array.isArray(args.data)
      ? args.data.map((row: Record<string, unknown>) => ({ ...row, businessId }))
      : { ...(args.data ?? {}), businessId };
  }
  return scoped;
}
