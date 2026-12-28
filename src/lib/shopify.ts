import "server-only";

/**
 * One-way pull from a merchant's own Shopify store (customers + products),
 * feeding the same "preview before create" bulk-add flow used for .xlsx
 * uploads (see previewShopifyCustomerImport/previewShopifyInventoryImport in
 * customers/actions.ts and inventory/actions.ts). Deliberately NOT a live
 * two-way sync — see the design discussion that led here: webhooks + stored
 * continuous sync + conflict resolution is a much bigger, riskier feature
 * than most shops actually need. This only ever reads from Shopify.
 *
 * Auth model: Shopify discontinued creating new admin-created custom apps
 * with a static Admin API token (the "Develop apps" flow) — new custom apps
 * are created in Shopify's Dev Dashboard and only hand out a Client ID +
 * Client Secret, good for the client-credentials grant against stores in the
 * same Shopify organization (i.e. a merchant's own store, exactly our case).
 * So instead of a long-lived pasted token, the merchant pastes Client ID +
 * Client Secret (Creative Hub → Channels, platform "Shopify" — packed
 * together via packShopifyCredential since BrandSocialAccount only has one
 * encrypted field, same trick WordPress's username+app-password uses), and
 * this module exchanges them for a ~24h access token at the top of every
 * pull. That's actually a good fit for an on-demand, re-run-when-you-want
 * feature — nothing long-lived to store or refresh on a schedule.
 *
 * API version is pinned (not "latest") so a Shopify version bump can't
 * silently change response shape under us — bump deliberately and re-check
 * the mapping below when it's time to move past this one.
 */
const API_VERSION = "2024-01";
const PAGE_LIMIT = 250;

export class ShopifyApiError extends Error {}

export type ShopifyCredential = { clientId: string; clientSecret: string };

export function packShopifyCredential(cred: ShopifyCredential): string {
  return JSON.stringify(cred);
}

function unpackShopifyCredential(packed: string): ShopifyCredential {
  try {
    const parsed = JSON.parse(packed);
    if (!parsed.clientId || !parsed.clientSecret) throw new Error();
    return parsed;
  } catch {
    throw new ShopifyApiError("That Shopify connection looks corrupted — reconnect it from Creative Hub → Channels.");
  }
}

/** Client-credentials grant — only works when the app and the store are in the same Shopify organization, which a merchant's own custom app always is. Tokens are short-lived (~24h), so this is called fresh at the start of every pull rather than cached. */
async function exchangeForAccessToken(shopDomain: string, packedCredential: string): Promise<string> {
  const { clientId, clientSecret } = unpackShopifyCredential(packedCredential);
  const domain = normalizeShopDomain(shopDomain);
  const res = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new ShopifyApiError("Shopify rejected that Client ID/Secret — reconnect it from Creative Hub → Channels.");
  }
  if (res.status === 404) {
    throw new ShopifyApiError(`Couldn't reach "${domain}" — check the shop domain under Creative Hub → Channels.`);
  }
  if (!res.ok) {
    throw new ShopifyApiError(
      res.status === 400
        ? "Shopify rejected that app — make sure it's installed on this store, in the same Shopify organization as this store."
        : `Shopify returned an error (${res.status}) while authenticating.`,
    );
  }

  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) throw new ShopifyApiError("Shopify didn't return an access token — try reconnecting.");
  return body.access_token;
}

type ShopifyCustomer = {
  id: number;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  default_address?: {
    address1?: string | null;
    address2?: string | null;
    city?: string | null;
    province?: string | null;
    country?: string | null;
    phone?: string | null;
  } | null;
};

type ShopifyVariant = {
  id: number;
  sku: string | null;
  title: string | null;
  price: string | null;
  inventory_quantity: number | null;
};

type ShopifyProduct = {
  id: number;
  title: string;
  product_type: string | null;
  tags: string | null;
  variants: ShopifyVariant[];
};

function normalizeShopDomain(shopDomain: string): string {
  const trimmed = shopDomain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
  return trimmed.endsWith(".myshopify.com") ? trimmed : `${trimmed}.myshopify.com`;
}

/** Follows Shopify's Link-header pagination until it runs out, or 5000 rows (a sane cap for an on-demand pull — the merchant can re-run after trimming their catalogue, or we revisit this as a background job if someone actually hits it). */
async function fetchAllPages<T extends Record<string, unknown>>(
  shopDomain: string,
  accessToken: string,
  path: string,
  resourceKey: string,
): Promise<T[]> {
  const domain = normalizeShopDomain(shopDomain);
  let url = `https://${domain}/admin/api/${API_VERSION}/${path}${path.includes("?") ? "&" : "?"}limit=${PAGE_LIMIT}`;
  const results: T[] = [];
  let pages = 0;

  while (url && pages < 20) {
    pages++;
    const res = await fetch(url, {
      headers: { "X-Shopify-Access-Token": accessToken, Accept: "application/json" },
    });

    if (res.status === 401 || res.status === 403) {
      throw new ShopifyApiError("That Shopify access token was rejected — reconnect it from Creative Hub → Channels.");
    }
    if (res.status === 404) {
      throw new ShopifyApiError(`Couldn't reach "${domain}" — check the shop domain under Creative Hub → Channels.`);
    }
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("Retry-After") ?? "2");
      await new Promise((r) => setTimeout(r, Math.min(retryAfter, 10) * 1000));
      continue; // retry the same url
    }
    if (!res.ok) {
      throw new ShopifyApiError(`Shopify returned an error (${res.status}) while fetching ${resourceKey}.`);
    }

    const body = (await res.json()) as Record<string, T[]>;
    results.push(...(body[resourceKey] ?? []));

    const link = res.headers.get("Link") ?? res.headers.get("link");
    const next = link?.split(",").find((part) => part.includes('rel="next"'));
    const match = next?.match(/<([^>]+)>/);
    url = match ? match[1] : "";
  }

  return results;
}

function formatAddress(addr: ShopifyCustomer["default_address"]): string | null {
  if (!addr) return null;
  const parts = [addr.address1, addr.address2, addr.city, addr.province, addr.country].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

export type ShopifyCustomerRow = { name: string; phone: string | null; email: string | null; address: string | null };

/** Fetches every customer in the store. Cost/discount history, order history etc. are deliberately left out — this feeds the Customers bulk-add preview, which only has Name/Phone/Email/Address/Birthday/Anniversary fields anyway. */
export async function fetchShopifyCustomers(shopDomain: string, packedCredential: string): Promise<ShopifyCustomerRow[]> {
  const accessToken = await exchangeForAccessToken(shopDomain, packedCredential);
  const raw = await fetchAllPages<ShopifyCustomer>(shopDomain, accessToken, "customers.json", "customers");
  return raw.map((c) => {
    const name = [c.first_name, c.last_name].filter(Boolean).join(" ").trim();
    return {
      name: name || c.email || `Shopify customer ${c.id}`,
      phone: c.phone || c.default_address?.phone || null,
      email: c.email || null,
      address: formatAddress(c.default_address),
    };
  });
}

const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/ring/i, "RING"],
  [/necklace|chain|choker/i, "NECKLACE"],
  [/earring|stud|hoop/i, "EARRING"],
  [/bracelet/i, "BRACELET"],
  [/bangle/i, "BANGLE"],
  [/pendant/i, "PENDANT"],
  [/loose.?stone|gem(stone)?\b/i, "LOOSE_STONE"],
];

/**
 * Shopify's product_type/tags are free text with no fixed vocabulary, so
 * this is a best-effort keyword guess, not a real mapping — anything that
 * doesn't match falls back to OTHER (always a valid category, so it never
 * blocks the row) and the Owner can bulk-correct categories afterward via
 * the existing Bulk import (update) flow once records exist.
 */
function guessCategory(productType: string | null, tags: string | null): string {
  const haystack = `${productType ?? ""} ${tags ?? ""}`;
  for (const [pattern, category] of CATEGORY_KEYWORDS) {
    if (pattern.test(haystack)) return category;
  }
  return "OTHER";
}

export type ShopifyInventoryRow = { sku: string | null; name: string; category: string; sellingPrice: number; quantity: number };

/**
 * Fetches every product, flattened to one row per variant (a product with
 * size/color variants becomes several rows, same as how this shop would
 * track them as separate SKUs in Inventory). Cost price is deliberately
 * left unset (0, same default the .xlsx bulk-add path already uses when
 * cost is left blank) — Shopify's Products endpoint doesn't return cost;
 * it lives on a separate per-variant InventoryItem call we're not making
 * here to keep this to one request per page. The Owner can fill costPrice
 * in afterward via Bulk import (update).
 */
export async function fetchShopifyInventory(shopDomain: string, packedCredential: string): Promise<ShopifyInventoryRow[]> {
  const accessToken = await exchangeForAccessToken(shopDomain, packedCredential);
  const products = await fetchAllPages<ShopifyProduct>(shopDomain, accessToken, "products.json", "products");
  const rows: ShopifyInventoryRow[] = [];
  for (const product of products) {
    const category = guessCategory(product.product_type, product.tags);
    for (const variant of product.variants ?? []) {
      const variantTitle = variant.title && variant.title !== "Default Title" ? variant.title : null;
      rows.push({
        sku: variant.sku?.trim() || null,
        name: variantTitle ? `${product.title} — ${variantTitle}` : product.title,
        category,
        sellingPrice: variant.price ? Number(variant.price) : 0,
        quantity: typeof variant.inventory_quantity === "number" ? variant.inventory_quantity : 1,
      });
    }
  }
  return rows;
}


export type ShopifyDraftProductInput = {
  title: string; descriptionHtml: string; productType: string; vendor: string;
  tags: string[]; seoTitle: string; seoDescription: string;
  image?: { buffer: Buffer; filename: string; alt: string };
};
export type ShopifyDraftProductResult = { id: string; title: string; status: string; adminUrl: string };

/** Creates a Shopify product in DRAFT status only, with optional staged image upload. */
export async function createShopifyDraftProduct(shopDomain: string, packedCredential: string, input: ShopifyDraftProductInput): Promise<ShopifyDraftProductResult> {
  const accessToken = await exchangeForAccessToken(shopDomain, packedCredential);
  const domain = normalizeShopDomain(shopDomain);
  const apiUrl = `https://${domain}/admin/api/2026-10/graphql.json`;
  async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const response = await fetch(apiUrl, { method: "POST", headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": accessToken, Accept: "application/json" }, body: JSON.stringify({ query, variables }) });
    const body = await response.json() as { data?: T; errors?: Array<{ message: string }> };
    if (!response.ok || body.errors?.length || !body.data) throw new ShopifyApiError(body.errors?.map(e => e.message).join("; ") || `Shopify GraphQL request failed (${response.status}).`);
    return body.data;
  }
  let media: Array<{ originalSource: string; mediaContentType: "IMAGE"; alt: string }> = [];
  if (input.image) {
    const staged = await graphql<{ stagedUploadsCreate: { stagedTargets: Array<{ url: string; resourceUrl: string; parameters: Array<{ name: string; value: string }> }>; userErrors: Array<{ message: string }> } }>(
      `mutation stagedUploadsCreate($input: [StagedUploadInput!]!) { stagedUploadsCreate(input: $input) { stagedTargets { url resourceUrl parameters { name value } } userErrors { message } } }`,
      { input: [{ filename: input.image.filename, mimeType: "image/png", httpMethod: "POST", resource: "IMAGE" }] },
    );
    const target = staged.stagedUploadsCreate.stagedTargets[0];
    if (staged.stagedUploadsCreate.userErrors.length || !target) throw new ShopifyApiError(staged.stagedUploadsCreate.userErrors.map(e => e.message).join("; ") || "Shopify did not provide an image upload target.");
    const form = new FormData();
    for (const p of target.parameters) form.append(p.name, p.value);
    form.append("file", new Blob([new Uint8Array(input.image.buffer)], { type: "image/png" }), input.image.filename);
    const uploaded = await fetch(target.url, { method: "POST", body: form });
    if (!uploaded.ok) throw new ShopifyApiError(`Shopify image upload failed (${uploaded.status}).`);
    media = [{ originalSource: target.resourceUrl, mediaContentType: "IMAGE", alt: input.image.alt }];
  }
  const created = await graphql<{ productCreate: { product: { id: string; title: string; status: string } | null; userErrors: Array<{ message: string }> } }>(
    `mutation productCreate($product: ProductCreateInput!, $media: [CreateMediaInput!]) { productCreate(product: $product, media: $media) { product { id title status } userErrors { message } } }`,
    { product: { title: input.title, descriptionHtml: input.descriptionHtml, productType: input.productType, vendor: input.vendor, tags: input.tags, status: "DRAFT", seo: { title: input.seoTitle, description: input.seoDescription } }, media },
  );
  const result = created.productCreate;
  if (result.userErrors.length || !result.product) throw new ShopifyApiError(result.userErrors.map(e => e.message).join("; ") || "Shopify did not create the product.");
  const numericId = result.product.id.split("/").pop() ?? result.product.id;
  return { id: result.product.id, title: result.product.title, status: result.product.status, adminUrl: `https://${domain}/admin/products/${numericId}` };
}
