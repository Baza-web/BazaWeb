import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { formatDateTime } from "@/lib/utils";
import { PLAN_DETAILS } from "@/lib/stripe";
import { ShieldCheck, ArrowLeft } from "@/components/icons";
import { updateBusinessSubscription, createTenant, deleteBusiness } from "./actions";

/**
 * Builds the exact copy-paste VPS commands for every business currently
 * flagged subdomainEnabled (see that field's doc comment in schema.prisma).
 * Always includes the whole host list, not just the newest business — the
 * certbot --expand flag replaces the certificate's domain list rather than
 * appending to it (see DEPLOY.md's "Giving each new tenant its own
 * subdomain" section), so re-running this after toggling one more business
 * on is always the complete, correct command to run next.
 */
function subdomainSetupCommands(businesses: { slug: string; subdomainEnabled: boolean }[]) {
  const appHost = (() => {
    try {
      return new URL(process.env.NEXT_PUBLIC_APP_URL ?? "").hostname;
    } catch {
      return null;
    }
  })();
  const homeHost = process.env.GEMFLOW_HOME_HOST || null;
  const suffixConfigured = Boolean(process.env.TENANT_SUBDOMAIN_SUFFIX);
  const suffix = process.env.TENANT_SUBDOMAIN_SUFFIX || ".gemflow.baza-boutique.com";

  const tenantHosts = businesses.filter((b) => b.subdomainEnabled).map((b) => `${b.slug}${suffix}`);
  const hosts = Array.from(new Set([appHost, homeHost, ...tenantHosts].filter((h): h is string => Boolean(h))));

  const certbotCommand = [
    "docker compose run --rm --entrypoint certbot certbot certonly --webroot \\",
    "  -w /var/www/certbot \\",
    ...hosts.map((h) => `  -d ${h} \\`),
    "  --expand",
  ].join("\n");
  const nginxLine = `server_name ${hosts.join(" ")};`;

  return { appHost, suffix, suffixConfigured, tenantHosts, certbotCommand, nginxLine };
}

export default async function PlatformAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { error, message } = await searchParams;
  const session = await requireSessionOrRedirect();
  if (!isPlatformSuperadmin(session.email)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 px-4">
        <p className="text-sm text-ink-300">You don&apos;t have access to this page.</p>
      </div>
    );
  }

  // Business is the one model the tenant-scoping extension never auto-scopes
  // (see src/lib/db.ts) — this plain findMany() genuinely lists every
  // business on the deployment, not just the one this session is logged
  // into, which is the entire point of this page.
  const businesses = await db.business.findMany({ orderBy: { createdAt: "asc" } });
  const subdomainSetup = subdomainSetupCommands(businesses);

  return (
    <div className="min-h-screen bg-stone-50">
      {/* Deliberately styled nothing like AppShell's light content area or dark sidebar — this page
          spans every business on the deployment, not just session.businessId, so it must never be
          mistaken for a regular tenant page. */}
      <div className="flex items-center justify-between gap-3 bg-ink-950 px-4 py-3 text-white sm:px-8">
        <div className="flex items-center gap-2">
          <ShieldCheck size={20} className="text-amber-400" aria-hidden="true" />
          <span className="text-sm font-semibold tracking-wide">Platform Admin — viewing every business</span>
        </div>
        <Link href="/dashboard" className="flex items-center gap-1.5 text-sm text-ink-300 hover:text-white">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to my business
        </Link>
      </div>

      <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-8">
        <div>
          <h1 className="page-title">Platform admin</h1>
          <p className="text-sm text-stone-500">
            Every business on this deployment, and its subscription. Not visible to, or reachable by, any
            business&apos;s own Owner account.
          </p>
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {message && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{message}</p>}

        <div className="card space-y-4">
          <h2 className="section-title">Create a business</h2>
          <form action={createTenant} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Business name</label>
              <input className="input" name="businessName" required placeholder="Gem Boutique" />
            </div>
            <div>
              <label className="label">Owner email</label>
              <input className="input" name="ownerEmail" type="email" required placeholder="friend@example.com" />
            </div>
            <div>
              <label className="label">Owner name</label>
              <input className="input" name="ownerName" placeholder="Owner (default)" />
            </div>
            <div>
              <label className="label">Temporary password</label>
              <input className="input" name="ownerPassword" type="text" minLength={10} required />
              <p className="mt-1 text-xs text-stone-400">Share this with them directly once created.</p>
            </div>
            <div>
              <label className="label">First branch name</label>
              <input className="input" name="branchName" placeholder="Main Branch (default)" />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-1.5 text-sm text-stone-600">
                <input type="checkbox" name="subdomainEnabled" className="h-4 w-4 rounded border-stone-300" />
                Give this business its own subdomain
              </label>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-stone-400">
                Doesn&apos;t do anything by itself — it adds this business to the VPS setup commands
                below once created, which you still need to run on the server to make the subdomain
                reachable.
              </p>
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="btn-primary">
                Create business
              </button>
            </div>
          </form>
        </div>

        {subdomainSetup.tenantHosts.length > 0 && (
          <div className="card space-y-3">
            <h2 className="section-title">Subdomain setup</h2>
            <p className="text-sm text-stone-500">
              Run these on your VPS to make the subdomain-enabled businesses below reachable at their
              own address. This is always the complete, up-to-date command — re-run it (not just the
              newest host) every time you toggle another business on, since <span className="font-mono">--expand</span>{" "}
              replaces the certificate&apos;s whole domain list.
            </p>
            {!subdomainSetup.suffixConfigured && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <span className="font-mono">TENANT_SUBDOMAIN_SUFFIX</span> isn&apos;t set on this deployment yet —
                showing the documented default ({subdomainSetup.suffix}). Set it once in your VPS{" "}
                <span className="font-mono">.env</span> and redeploy, or these subdomains will resolve over
                HTTPS but the login page won&apos;t recognize them. See DEPLOY.md &quot;Making the subdomain
                actually sign a tenant in&quot;.
              </p>
            )}
            <div>
              <label className="label">1. Issue/expand the certificate</label>
              <pre className="overflow-x-auto rounded-lg bg-ink-950 p-3 text-xs text-ink-100">{subdomainSetup.certbotCommand}</pre>
            </div>
            <div>
              <label className="label">2. Update nginx, then reload</label>
              <pre className="overflow-x-auto rounded-lg bg-ink-950 p-3 text-xs text-ink-100">{subdomainSetup.nginxLine}</pre>
              <p className="mt-1 text-xs text-stone-400">
                Paste into both the port 80 and port 443 <span className="font-mono">server_name</span>{" "}
                lines in your deployed nginx config, then{" "}
                <span className="font-mono">docker compose exec nginx nginx -s reload</span>.
              </p>
            </div>
          </div>
        )}

        <div className="space-y-4">
          {businesses.map((b) => (
            <div key={b.id} className="card space-y-4">
              <form
                action={updateBusinessSubscription.bind(null, b.id)}
                className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto_auto_auto]"
              >
                <div>
                  <label className="label">Business name</label>
                  <input className="input" name="name" defaultValue={b.name} required />
                  <p className="mt-1 text-xs text-stone-400">
                    Slug (fixed once created, used in subdomain links): {b.slug}
                  </p>
                  {b.grantedFree && b.grantedByEmail && (
                    <p className="mt-1 text-xs text-green-700">
                      Lifetime free access on the {PLAN_DETAILS[b.plan].label} tier, granted by {b.grantedByEmail}
                      {b.grantedAt ? ` on ${formatDateTime(b.grantedAt)}` : ""}
                    </p>
                  )}
                  {b.stripeSubscriptionId && (
                    <p className="mt-1 text-xs text-stone-400">Paying via Stripe — don&apos;t change Plan by hand here.</p>
                  )}
                </div>
                <div>
                  <label className="label">Plan</label>
                  <select className="input" name="plan" defaultValue={b.plan}>
                    {Object.entries(PLAN_DETAILS).map(([value, details]) => (
                      <option key={value} value={value}>
                        {details.label} ({details.priceLabel})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Status</label>
                  <select className="input" name="subscriptionStatus" defaultValue={b.subscriptionStatus}>
                    <option value="ACTIVE">Active</option>
                    <option value="CANCELED">Canceled</option>
                  </select>
                </div>
                <div className="flex flex-col justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-sm text-stone-600">
                    <input
                      type="checkbox"
                      name="grantedFree"
                      defaultChecked={b.grantedFree}
                      className="h-4 w-4 rounded border-stone-300"
                    />
                    Lifetime free (any tier)
                  </label>
                  <label className="flex items-center gap-1.5 text-sm text-stone-600">
                    <input
                      type="checkbox"
                      name="subdomainEnabled"
                      defaultChecked={b.subdomainEnabled}
                      className="h-4 w-4 rounded border-stone-300"
                    />
                    Subdomain ({b.slug}
                    {subdomainSetup.suffix})
                  </label>
                  <button type="submit" className="btn-primary text-sm">
                    Save
                  </button>
                </div>
              </form>

              <form
                action={deleteBusiness.bind(null, b.id)}
                className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 p-3 sm:flex-row sm:items-end sm:gap-3"
              >
                <div className="flex-1">
                  <label className="label text-red-700">
                    Permanently delete — type <span className="font-mono">{b.slug}</span> to confirm
                  </label>
                  <input className="input" name="confirmSlug" placeholder={b.slug} autoComplete="off" />
                  <p className="mt-1 text-xs text-red-700">
                    Only works if this business is empty (no sales, inventory, orders, etc.) — refused otherwise.
                    Cannot be undone.
                  </p>
                </div>
                <button type="submit" className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800">
                  Delete business
                </button>
              </form>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
