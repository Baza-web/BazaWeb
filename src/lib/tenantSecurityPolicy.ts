/**
 * Central tenant query policy used by the Prisma extension and regression tests.
 * Models not explicitly exempted are tenant-owned. A missing request tenant
 * remains an explicit bypass for public/webhook flows; those routes must resolve
 * and constrain businessId themselves and are covered by the separate route audit.
 */
export const TENANT_UNSCOPED_MODELS = ["Business"] as const;
export const TENANT_WHERE_SCOPED_OPERATIONS = [
 "findFirst","findFirstOrThrow","findUnique","findUniqueOrThrow","findMany",
 "count","aggregate","groupBy","update","updateMany","delete","deleteMany",
] as const;
export const TENANT_CREATE_SCOPED_OPERATIONS = ["create","createMany","createManyAndReturn","upsert"] as const;
export const TENANT_UNSCOPED_WITHOUT_CONTEXT = "EXPLICIT_CALLER_RESPONSIBILITY" as const;
