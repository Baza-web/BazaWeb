import { PrismaClient } from "@prisma/client";
import { getCurrentBusinessId } from "./tenantContext";
import { applyTenantScope } from "./tenantSecurityPolicy";

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

function createClient() {
  const client = new PrismaClient();
  return client.$extends({
    name: "tenantScoping",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const businessId = await getCurrentBusinessId();
          const scopedArgs = applyTenantScope(
            model ?? "",
            operation,
            args as Record<string, any>,
            businessId,
          );
          return query(scopedArgs);
        },
      },
    },
  });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}

/**
 * The type of the `tx` a `db.$transaction(async (tx) => ...)` callback
 * receives. Not the same shape as the plain, un-extended `Prisma.TransactionClient`
 * — it carries the tenant-scoping extension too — so helpers that accept
 * either the top-level client or a transaction's `tx` (to compose into a
 * caller's own transaction) must union against this, not `Prisma.TransactionClient`.
 */
export type TxClient = Parameters<Parameters<(typeof db)["$transaction"]>[0]>[0];
export type DbClient = typeof db | TxClient;
