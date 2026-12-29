// Which of a Shopify store's public pages does this server get? Reads only, one
// page at a time, and shows numbers, never what is in them. On the server:
//   cd ~/bazaweb && docker compose exec -T app node --input-type=module - www.example.com < scripts/shopify-check.mjs
const store = process.argv[2];
const at = store?.startsWith("http://127.0.0.1") ? store : `https://${store}`; // the first is for a test
const headers = { Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; stock-reader)" }; // as in src/lib/shopifyShelf.ts
const rest = (ms) => new Promise((done) => setTimeout(done, ms));

async function look(name, path, init = {}) {
  try {
    const res = await fetch(at + path, { ...init, headers: { ...headers, ...init.headers }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    const wait = res.headers.get("retry-after");
    console.log(`${name}: ${res.status}${wait ? ` wait ${wait}s` : ""}${json ? "" : " not data"}${json?.errors ? ` ${String(json.errors[0]?.message ?? "error").slice(0, 80)}` : ""}`);
    return json;
  } catch (e) {
    console.log(`${name}: no answer (${e.cause?.code ?? e.name})`);
    return null;
  }
}

const list = await look("1 collections", "/collections.json?limit=1");
const handle = list?.collections?.[0]?.handle ?? "all";
await rest(3000);
await look("2 one collection", `/collections/${encodeURIComponent(handle)}.json`);
await rest(3000);
await look("3 its pieces", `/collections/${encodeURIComponent(handle)}/products.json?limit=5`);
await rest(3000);
await look("4 currency", "/cart.js");
await rest(3000);
const query = `query($h: String!) { shop { paymentSettings { currencyCode } } collection(handle: $h) { title products(first: 5) { nodes { id handle title availableForSale } } } }`;
const api = await look("5 Shopify's door for apps", "/api/2026-10/graphql.json", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables: { h: handle } }) });
console.log(`CHECK DONE - pieces through the door for apps: ${api?.data?.collection?.products?.nodes?.length ?? "none"}`);
