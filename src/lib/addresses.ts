/**
 * Which page belongs at which of the platform's two addresses, once they are
 * apart (MARKET_HOST and GEMFLOW_HOME_HOST both set, src/middleware.ts).
 * No imports: the middleware runs where there is no database and no Node.
 */

/** Only at GemLog Marketplace: buying, opening a shop, and looking a certificate up. */
export const MARKET_PAGES = /^\/(listing|shops|favourites|buy|my-orders|open-shop|verify)(\/|$)/;

/** What a seller does on the marketplace itself. At GemLog OS these pages exist too: one account, one stock. */
export const SELLER_PAGES = /^\/(my-shop|market-orders|certificates|listing-help|inventory\/marketplace|settings|account|notifications|not-included)(\/|$)/;

/** The traders' system, and the pages that explain and sell it. Only at GemLog OS. A new page of the system goes here (src/lib/__tests__/addresses.test.ts checks it). */
const OS_PAGES =
  /^\/(about|pricing|signup|platform-admin|accounting|activity|attendance|branches|brands|brokers|certification|creative|customers|dashboard|deletion-requests|edit-requests|email|groups|import|inbox|inventory|leave|name-necklaces|orders|purchasing|qr|repairs|reports|roster|sales|shopify-orders|staff|targets|tasks|trade|travel|whatsapp-orders|workshop)(\/|$)/;

export const isOsPage = (path: string) => OS_PAGES.test(path) && !SELLER_PAGES.test(path);
