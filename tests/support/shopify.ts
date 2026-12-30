import type http from "node:http";

/**
 * The Storefront API of a stand-in store, for the tests of what follows
 * Shopify (src/lib/shopifyShelf.ts). The tests write products as in a store's
 * own list; a video is written as the store's /products/<handle>.js has it.
 */
export type RawProduct = {
  id: number;
  title: string;
  handle: string;
  body_html: string;
  product_type: string;
  tags: string[];
  created_at: string;
  images: { src: string }[];
  variants: { id: number; title: string; sku: string; price: string; available: boolean }[];
  video?: { url: string; mimeType: string; width: number; height: number }[];
};

const product = (p: RawProduct, currencyCode: string) => ({
  id: `gid://shopify/Product/${p.id}`,
  handle: p.handle,
  title: p.title,
  descriptionHtml: p.body_html,
  productType: p.product_type,
  createdAt: p.created_at,
  tags: p.tags,
  images: { nodes: p.images.map((i) => ({ url: i.src })) },
  media: { nodes: [{}, ...(p.video ? [{ sources: p.video }] : [])] },
  variants: { nodes: p.variants.map((v) => ({ id: `gid://shopify/ProductVariant/${v.id}`, title: v.title, sku: v.sku || null, availableForSale: v.available, price: { amount: v.price, currencyCode } })) },
});

/** Answers and says true, or leaves the request to the caller. `perPage`: smaller than the app asks for, to try its paging. */
export async function storefrontApi(req: http.IncomingMessage, res: http.ServerResponse, store: { currency: string; collection: (handle: string) => { title: string; products: RawProduct[] } | undefined; product: (handle: string) => RawProduct | undefined; perPage?: number; all?: { handle: string; title: string }[]; refuse?: (handle: string) => number; cart?: (input: unknown) => object }): Promise<boolean> {
  if (req.method !== "POST" || !/^\/api\/[\d-]+\/graphql\.json$/.test(req.url ?? "")) return false;
  let body = "";
  for await (const part of req) body += part;
  const { query, variables } = JSON.parse(body) as { query: string; variables: { handle: string; after?: string | null; input?: unknown } };
  const refused = store.refuse?.(variables.handle);
  if (refused) {
    res.writeHead(refused, { "content-type": "application/json", "retry-after": "60" }).end(JSON.stringify({ errors: "Too many requests" }));
    return true;
  }
  let data: object;
  // A buyer's cart, as the store's own pages make one.
  if (query.includes("cartCreate")) data = { cartCreate: store.cart?.(variables.input) ?? { cart: null, userErrors: [{ message: "This store makes no carts." }] } };
  else if (query.includes("collections(first")) data = { collections: { nodes: store.all ?? [] } };
  else if (query.includes("collection(handle")) {
    const found = store.collection(variables.handle);
    const from = Number(variables.after ?? 0);
    const to = from + (store.perPage ?? 250);
    const products = found?.products ?? [];
    data = {
      shop: { paymentSettings: { currencyCode: store.currency } },
      collection: found ? { title: found.title, products: { pageInfo: { hasNextPage: to < products.length, endCursor: String(to) }, nodes: products.slice(from, to).map((p) => product(p, store.currency)) } } : null,
    };
  } else {
    const found = store.product(variables.handle);
    data = { product: found ? product(found, store.currency) : null };
  }
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data }));
  return true;
}
