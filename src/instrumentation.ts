/**
 * Runs once when the server starts. Keeps the exchange rates up to date
 * without anyone having to set up a cron job: looks every hour, fetches when
 * the last ones are half a day old, so a failed attempt is repeated an hour
 * later. Only the real server does this, not `next dev` or a build.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { refreshRatesOlderThan } = await import("@/lib/exchangeRates");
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
}
