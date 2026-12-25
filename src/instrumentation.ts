/**
 * Runs once when the server starts. Only the real server does this, not
 * `next dev` or a build. The import stays inside the check on NEXT_RUNTIME:
 * that is how Next leaves it out of the edge build, which has no Node parts.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
    const { startTimers } = await import("@/lib/timers");
    startTimers();
  }
}
