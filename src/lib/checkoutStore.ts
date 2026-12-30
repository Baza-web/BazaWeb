import "server-only";

/**
 * Talks to a Shopify store through an app of the store owner's own (Shopify's
 * Dev Dashboard): the one store that is the marketplace's checkout, and the
 * stores whose orders come into Sales (src/lib/shopifyOrders.ts, which only
 * reads). For the checkout it makes and deletes draft orders, whose payment
 * page is Shopify's checkout, and reads whether they were paid. It never
 * touches products, customers or refunds.
 */
export type StoreKey = { domain: string; clientId: string; clientSecret: string };

/** Something the platform owner can read and act on. */
export class CheckoutProblem extends Error {}
/** The key works, but the app may not read or do this. */
export class StoreDenied extends CheckoutProblem {}

const VERSION = "2026-10";
const NEEDS = ["write_draft_orders", "read_orders"];
const DOMAIN = /^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/;

/** "https://Admin.Shopify.com/store/my-shop", "my-shop" and "my-shop.myshopify.com" are the same store. Null when it is none of these. */
export function storeDomain(typed: string): string | null {
  const plain = typed.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^admin\.shopify\.com\/store\//, "").replace(/\/.*$/, "");
  const domain = /^[a-z0-9-]+$/.test(plain) ? `${plain}.myshopify.com` : plain;
  return DOMAIN.test(domain) ? domain : null;
}

/** For tests: a stand-in store on this machine answers instead of the internet. */
const standIn = () => process.env.SHOPIFY_STANDIN_URL || null;

async function post(key: StoreKey, path: string, headers: Record<string, string>, body: string) {
  if (!DOMAIN.test(key.domain)) throw new CheckoutProblem("The store's address is not a myshopify.com address.");
  try {
    return await fetch(new URL(path, standIn() ?? `https://${key.domain}`), { method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { Accept: "application/json", ...headers }, body });
  } catch {
    throw new CheckoutProblem("Shopify could not be reached. Check the store's address, or try again in a few minutes.");
  }
}

const kept = new Map<string, { token: string; until: number }>();
const name = (key: StoreKey) => `${key.domain} ${key.clientId} ${key.clientSecret}`;

/** Shopify gives a token for a day. Kept in memory only. */
async function token(key: StoreKey): Promise<string> {
  const had = kept.get(name(key));
  if (had && had.until > Date.now()) return had.token;
  const res = await post(key, "/admin/oauth/access_token", { "Content-Type": "application/x-www-form-urlencoded" }, new URLSearchParams({ grant_type: "client_credentials", client_id: key.clientId, client_secret: key.clientSecret }).toString());
  const answer = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
  if (!res.ok || typeof answer?.access_token !== "string") {
    throw new CheckoutProblem(res.status >= 500 || res.status === 429 ? "Shopify is busy. Try again in a few minutes." : "Shopify doesn't accept this Client ID and secret for this store. Check all three, and that the app is installed in the store.");
  }
  const seconds = typeof answer.expires_in === "number" ? answer.expires_in : 3600;
  if (kept.size > 200) kept.clear();
  kept.set(name(key), { token: answer.access_token, until: Date.now() + Math.max(60, seconds - 600) * 1000 });
  return answer.access_token;
}

export async function ask<T>(key: StoreKey, query: string, variables: object = {}, again = true): Promise<T> {
  const res = await post(key, `/admin/api/${VERSION}/graphql.json`, { "Content-Type": "application/json", "X-Shopify-Access-Token": await token(key) }, JSON.stringify({ query, variables }));
  if (res.status === 401 && again) {
    kept.delete(name(key));
    return ask<T>(key, query, variables, false);
  }
  const answer = (await res.json().catch(() => null)) as { data?: T; errors?: unknown } | null;
  if (!res.ok || !answer?.data || answer.errors) {
    const why = Array.isArray(answer?.errors) ? String((answer.errors[0] as { message?: unknown })?.message ?? "") : "";
    if (/access denied|not approved/i.test(why)) throw new StoreDenied("The app in Shopify isn't allowed to do this. Give it write_draft_orders and read_orders, and access to customer data for orders.");
    if (/throttled/i.test(why) || res.status === 429 || res.status >= 500) throw new CheckoutProblem("Shopify is busy. Try again in a few minutes.");
    throw new CheckoutProblem(`Shopify refused the request${why ? `: ${why.slice(0, 200)}` : ` (${res.status})`}`);
  }
  return answer.data;
}

/** Who the store is, once the key works and allows what is needed. */
export async function readStoreDetails(key: StoreKey, needs: string[] = NEEDS): Promise<{ name: string; currency: string }> {
  const d = await ask<{ shop: { name: string; currencyCode: string }; currentAppInstallation: { accessScopes: { handle: string }[] } }>(key, "{ shop { name currencyCode } currentAppInstallation { accessScopes { handle } } }");
  const may = d.currentAppInstallation.accessScopes.map((s) => s.handle);
  // "write_products" allows reading them too.
  const missing = needs.filter((n) => !may.includes(n) && !may.includes(n.replace(/^read_/, "write_")));
  if (missing.length > 0) throw new CheckoutProblem(`The app in Shopify still needs: ${missing.join(", ")}. Add it to the app, release a new version, and accept it in the store.`);
  return { name: d.shop.name.trim(), currency: d.shop.currencyCode };
}

export type Bill = { number: number; title: string; sku: string; shop: string; email: string; currency: string; price: number; delivery: number };

/** One line for the piece and one for its delivery. The buyer can't change the price, use a discount code or be asked for the parcel's address again. */
export async function makePayPage(key: StoreKey, bill: Bill): Promise<{ id: string; url: string }> {
  const money = (amount: number) => ({ amount: amount.toFixed(2), currencyCode: bill.currency });
  const line = (title: string, amount: number, sku?: string) => ({ title: title.slice(0, 250), quantity: 1, originalUnitPriceWithCurrency: money(amount), taxable: false, requiresShipping: false, ...(sku ? { sku: sku.slice(0, 100) } : {}) });
  const { draftOrderCreate: made } = await ask<{ draftOrderCreate: { draftOrder: { id: string; invoiceUrl: string | null } | null; userErrors: { message: string }[] } }>(
    key,
    "mutation($input: DraftOrderInput!) { draftOrderCreate(input: $input) { draftOrder { id invoiceUrl } userErrors { message } } }",
    {
      input: {
        email: bill.email,
        note: `GemLog Marketplace order ${bill.number}, sold by ${bill.shop}. The shop sends the piece itself.`,
        tags: ["GemLog Marketplace", `gemlog-${bill.number}`],
        taxExempt: true,
        acceptAutomaticDiscounts: false,
        allowDiscountCodesInCheckout: false,
        lineItems: [line(`${bill.title}, sold by ${bill.shop}`, bill.price, bill.sku), ...(bill.delivery > 0 ? [line("Delivery by the shop", bill.delivery)] : [])],
      },
    },
  );
  const url = made.draftOrder?.invoiceUrl;
  if (!made.draftOrder || !url || !(url.startsWith("https://") || standIn())) throw new CheckoutProblem(`Shopify made no payment page${made.userErrors[0] ? `: ${made.userErrors[0].message}` : "."}`);
  return { id: made.draftOrder.id, url };
}

/** True once nobody can pay there any more. False when it has become an order, which must stay so that its money is found. */
export async function deletePayPage(key: StoreKey, id: string): Promise<boolean> {
  const page = (await readPayPages(key, [id])).get(id);
  if (!page) return true;
  if (page.order) return false;
  const { draftOrderDelete } = await ask<{ draftOrderDelete: { deletedId: string | null } }>(key, "mutation($input: DraftOrderDeleteInput!) { draftOrderDelete(input: $input) { deletedId userErrors { message } } }", { input: { id } });
  return draftOrderDelete.deletedId !== null;
}

export type PayPage = {
  order: null | { name: string; test: boolean; cancelledAt: string | null; displayFinancialStatus: string | null; totalPriceSet: { shopMoney: { amount: string; currencyCode: string } } };
};

/** What became of each. Null for one that isn't there any more. */
export async function readPayPages(key: StoreKey, ids: string[]): Promise<Map<string, PayPage | null>> {
  const { nodes } = await ask<{ nodes: (PayPage | null)[] }>(
    key,
    "query($ids: [ID!]!) { nodes(ids: $ids) { ... on DraftOrder { order { name test cancelledAt displayFinancialStatus totalPriceSet { shopMoney { amount currencyCode } } } } } }",
    { ids },
  );
  return new Map(ids.map((id, i) => [id, nodes[i] ?? null]));
}
