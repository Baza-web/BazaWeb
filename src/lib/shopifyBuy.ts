import "server-only";
import { unscopedDb } from "./db";
import { isHouse } from "./houseShops";
import { ShelfProblem, askStore, standIn } from "./shopifyShelf";
import { choiceName, idIn } from "./shopifyStones";

/**
 * Paying straight away. A piece of the platform's own shops that follows its
 * Shopify store is not ordered here first: the buyer gets that store's own
 * checkout with the piece in it, pays there, and the sale is an order in that
 * store like any other. Nothing is kept here about it, and nothing in the
 * store is changed: a cart is what any visitor of the store makes.
 *
 * Only for the business that runs the platform. Another seller's Shopify store
 * would take the money itself, past the marketplace: their pieces keep the
 * order that the shop answers (src/lib/marketOrders.ts).
 */
export type PaidInStore = { store: string; name: string };

/** Where this piece is paid for at once. Null: it is ordered from its shop. MARKET_DIRECT_CHECKOUT=off switches it off for all. */
export async function paidInStore(item: { id: string; businessId: string; price: unknown }): Promise<PaidInStore | null> {
  if (process.env.MARKET_DIRECT_CHECKOUT === "off" || !item.price || !isHouse(item.businessId)) return null;
  const stone = await unscopedDb.shopifyStone.findUnique({ where: { itemId: item.id }, select: { offAt: true, shelf: { select: { store: true, active: true, business: { select: { name: true } } } } } });
  return stone?.shelf.active && !stone.offAt ? { store: stone.shelf.store, name: stone.shelf.business.name } : null;
}

/** What the buyer chose on the marketplace. It goes on the store's order, where the shop reads it. */
export type StoreWish = { choice: string | null; lettering: { text: string; design: number | null } | null; ringSize: string | null; shop: string; sku: string };

const VARIANTS = "query ($handle: String!) { product(handle: $handle) { variants(first: 100) { nodes { id title availableForSale } } } }";
const CART = "mutation ($input: CartInput!) { cartCreate(input: $input) { cart { checkoutUrl totalQuantity } userErrors { message } } }";
type Variants = { product: { variants: { nodes: { id: string; title: string; availableForSale: boolean }[] } } | null };
type Made = { cartCreate: { cart: { checkoutUrl: string; totalQuantity: number } | null; userErrors: { message: string }[] } | null };
const WAIT = 8000;

/** The store's checkout with this piece in it. `gone`: the store no longer sells it, or not in this metal. */
export async function storeCheckout(itemId: string, wish: StoreWish): Promise<{ url: string } | { gone: true } | { problem: string }> {
  const stone = await unscopedDb.shopifyStone.findUnique({ where: { itemId }, select: { handle: true, productId: true, variantId: true, shelf: { select: { store: true, active: true } } } });
  if (!stone?.shelf.active) return { problem: "not connected" };
  const { store } = stone.shelf;
  try {
    const { product } = await askStore<Variants>(store, VARIANTS, { handle: stone.handle }, WAIT);
    const all = product?.variants.nodes ?? [];
    // A piece in several metals is one product here: the buyer's choice says which.
    const one = stone.variantId !== stone.productId ? all.find((v) => idIn(v.id) === stone.variantId) : wish.choice ? all.find((v) => choiceName(v.title) === wish.choice) : all.find((v) => v.availableForSale);
    if (!one?.availableForSale) return { gone: true };

    const onPiece = [
      // The name the store's own product page uses for it, so the workshop reads it where it always does.
      ...(wish.lettering ? [{ key: "Personalisation", value: wish.lettering.text }] : []),
      ...(wish.lettering?.design ? [{ key: "Name design", value: `Design ${wish.lettering.design}` }] : []),
      ...(wish.ringSize ? [{ key: "Ring size", value: wish.ringSize }] : []),
    ];
    const input = {
      lines: [{ merchandiseId: one.id, quantity: 1, attributes: onPiece }],
      attributes: [{ key: "Bought through", value: "GemLog Marketplace" }, { key: "Marketplace shop", value: wish.shop }, { key: "Marketplace code", value: wish.sku }],
      note: `GemLog Marketplace: ${wish.shop}, ${wish.sku}`,
    };
    const { cartCreate: made } = await askStore<Made>(store, CART, { input }, WAIT);
    if (!made?.cart || made.userErrors.length > 0) return { problem: made?.userErrors[0]?.message ?? "no cart" };
    if (made.cart.totalQuantity < 1) return { gone: true };
    const url = new URL(made.cart.checkoutUrl);
    // Only ever to the store itself.
    if (!standIn() && (url.protocol !== "https:" || (url.hostname !== store && !url.hostname.endsWith(".myshopify.com")))) return { problem: `checkout at ${url.hostname}` };
    return { url: url.toString() };
  } catch (err) {
    if (!(err instanceof ShelfProblem)) throw err;
    return { problem: err.message };
  }
}
