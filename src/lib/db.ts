import { PrismaClient } from "@prisma/client";
import { getCurrentBusinessId } from "./tenantContext";

const globalForPrisma = globalThis as unknown as { prismaClients?: ReturnType<typeof createClients> };

/**
 * Every tenant-owned model (everything except Business itself) gets the
 * current request's businessId transparently merged into its `where` clause
 * on every read/update/delete, and into `data` on every create — so an
 * individual query only has to filter/scope by business explicitly if it
 * genuinely needs to (it almost never does; this is the safety net, not an
 * opt-in). See src/lib/tenantContext.ts for how the current business gets
 * set in the first place.
 *
 * If no tenant context is set at all (an unauthenticated route that hasn't
 * resolved a business yet), queries run unscoped — those call sites are
 * responsible for their own tenant resolution (e.g. the public QR scan page
 * looks up the QR code first, then scopes everything after that by its
 * business). This is deliberate: silently scoping to "no business" would
 * mean "match nothing" for reads and "orphan the row" for writes, which is
 * worse than running unscoped in the handful of places that manage this
 * themselves.
 */
const UNSCOPED_MODELS = new Set(["Business", "ExchangeRateDay", "MarketBuyer", "MarketCheckout"]);

const WHERE_SCOPED_OPERATIONS = new Set([
  "findFirst",
  "findFirstOrThrow",
  "findUnique",
  "findUniqueOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "delete",
  "deleteMany",
]);

function createClients() {
  const base = new PrismaClient();
  const scoped = base.$extends({
    name: "tenantScoping",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (UNSCOPED_MODELS.has(model)) return query(args);
          const businessId = await getCurrentBusinessId();
          if (!businessId) return query(args);

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const a = args as any;

          if (WHERE_SCOPED_OPERATIONS.has(operation)) {
            a.where = { ...a.where, businessId };
          } else if (operation === "upsert") {
            a.where = { ...a.where, businessId };
            a.create = { ...a.create, businessId };
          } else if (operation === "create") {
            a.data = { ...a.data, businessId };
          } else if (operation === "createMany" || operation === "createManyAndReturn") {
            if (Array.isArray(a.data)) {
              a.data = a.data.map((d: Record<string, unknown>) => ({ ...d, businessId }));
            }
          }

          return query(a);
        },
      },
    },
  });
  return { base, scoped };
}

const clients = globalForPrisma.prismaClients ?? createClients();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prismaClients = clients;
}

export const db = clients.scoped;

/**
 * The same connection pool WITHOUT the tenant-scoping extension. Exists for
 * public, unauthenticated routes that resolve
 * their tenant from their own data (the QR scan page from the scanned code,
 * /shop from the subdomain, the marketplace across all of them) and must behave identically whether or
 * not the visitor's browser happens to carry a staff session cookie. `db`
 * can't do that: with a cookie present it force-overwrites `businessId` in
 * every `where`, so a staff member of business B scanning business A's
 * sticker was told the code "isn't active", and an explicit
 * `where: { businessId: A }` was silently replaced with B.
 *
 * Rules for using it — there is no safety net here, so each one matters:
 *  - never from an authenticated (app) route or server action; use `db`.
 *    The exceptions are src/lib/trade.ts, whose whole purpose is showing
 *    one approved dealer another's stones, and which checks both sides,
 *    src/lib/support.ts, whose tickets belong to the platform owner,
 *    src/lib/marketOrders.ts, where a shop and a buyer work on the same order
 *    and every query names the side it is for, and
 *    src/lib/tellOwner.ts and /platform-admin, which work across businesses;
 *  - every query filters by a globally unique key (a QR code) or by an
 *    explicit businessId that came from such a lookup — never by an id
 *    taken from the request alone;
 *  - every create sets businessId explicitly.
 */
export const unscopedDb = clients.base;

/**
 * The type of the `tx` a `db.$transaction(async (tx) => ...)` callback
 * receives. Not the same shape as the plain, un-extended `Prisma.TransactionClient`
 * — it carries the tenant-scoping extension too — so helpers that accept
 * either the top-level client or a transaction's `tx` (to compose into a
 * caller's own transaction) must union against this, not `Prisma.TransactionClient`.
 */
export type TxClient = Parameters<Parameters<(typeof db)["$transaction"]>[0]>[0];
export type DbClient = typeof db | TxClient;
