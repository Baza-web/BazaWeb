import "server-only";
import { refreshRatesOlderThan } from "./exchangeRates";
import { askForDue } from "./marketBank";
import { CHECK_MINUTES, checkPayments } from "./marketCheckout";
import { readAllStores } from "./shopifyOrders";
import { EVERY_MINUTES, runAllShelves } from "./shopifyShelf";

/**
 * What the running server does by itself, so that nobody has to set up a cron
 * job: exchange rates (looks every hour, fetches when the last ones are half a
 * day old, so a failed attempt is repeated an hour later) and the Shopify
 * collections on the marketplace, whether buyers have paid at the marketplace's
 * checkout, asking the bank to pay the shops whose day has come, and new orders
 * in the businesses' own Shopify stores.
 */
export function startTimers() {
  const look = async () => {
    try {
      const result = await refreshRatesOlderThan(12 * 60);
      if (result !== "fresh") console.log("Exchange rates:", result.ok ? `updated, published ${result.day}` : result.reason);
    } catch (err) {
      console.error("Exchange rates: the update failed", err);
    }
  };
  setTimeout(look, 10_000).unref();
  setInterval(look, 60 * 60_000).unref();

  let busy = false;
  const shelves = async () => {
    if (busy) return;
    busy = true;
    try {
      const { shelves: read, failed } = await runAllShelves();
      if (failed > 0) console.log(`Shopify: ${failed} of ${read} collections could not be brought up to date`);
    } catch (err) {
      console.error("Shopify: the check failed", err);
    } finally {
      busy = false;
    }
  };
  setTimeout(shelves, 30_000).unref();
  setInterval(shelves, EVERY_MINUTES * 60_000).unref();

  const orders = async () => {
    try {
      const { failed, stores } = await readAllStores();
      if (failed > 0) console.log(`Shopify orders: ${failed} of ${stores} stores could not be read`);
    } catch (err) {
      console.error("Shopify orders: the check failed", err);
    }
  };
  setTimeout(orders, 60_000).unref();
  setInterval(orders, EVERY_MINUTES * 60_000).unref();

  // One after the other: money that went back must be known before the bank is asked.
  const payments = async () => {
    try {
      await checkPayments();
      await askForDue(new Date());
    } catch (err) {
      console.error("Marketplace payments: the check failed", err);
    }
  };
  setTimeout(payments, 45_000).unref();
  setInterval(payments, CHECK_MINUTES * 60_000).unref();
}
