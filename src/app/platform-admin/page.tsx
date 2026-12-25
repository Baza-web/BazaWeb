import Link from "next/link";
import { CurrencySelect } from "@/components/CurrencySelect";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { firstBusinessId, isPlatformSuperadmin } from "@/lib/platformAdmin";
import { formatDateTime } from "@/lib/utils";
import { PLAN_DETAILS } from "@/lib/stripe";
import { NoAccess, PlatformFrame } from "./PlatformFrame";
import { SubmitButton } from "@/components/SubmitButton";
import { ToolChoice } from "./ToolChoice";
import { updateBusinessSubscription, createTenant, deleteBusiness, refillPractice } from "./actions";

export default async function PlatformAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { error, message } = await searchParams;
  const session = await requireSessionOrRedirect();
  if (!(await isPlatformSuperadmin(session))) {
    return <NoAccess />;
  }

  // Business is the one model the tenant-scoping extension never auto-scopes
  // (see src/lib/db.ts) — this plain findMany() genuinely lists every
  // business on the deployment, not just the one this session is logged
  // into, which is the entire point of this page.
  const businesses = await db.business.findMany({ orderBy: { createdAt: "asc" } });
  const ownBusiness = await firstBusinessId();
  const subdomainSuffix = process.env.TENANT_SUBDOMAIN_SUFFIX || ".gemflow.baza-boutique.com";

  return (
    <PlatformFrame title="Platform Admin — viewing every business">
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
            <div>
              <label className="label" htmlFor="new-business-currency">
                Currency of their accounts
              </label>
              <CurrencySelect id="new-business-currency" suggested={null} />
            </div>
            <div>
              <label className="label" htmlFor="new-business-kind">
                What they are
              </label>
              <select id="new-business-kind" name="kind" className="input" defaultValue="SHOP" aria-describedby="new-business-kind-help">
                <option value="SHOP">Shop or boutique (full menu)</option>
                <option value="TRADER">Gem trader (short menu)</option>
              </select>
              <p id="new-business-kind-help" className="mt-1 text-xs text-stone-500">
                Only sets which menu they start with. They can change it in Settings.
              </p>
            </div>
            <div>
              <label className="label" htmlFor="new-business-plan">
                Plan
              </label>
              <select id="new-business-plan" name="plan" className="input" defaultValue="FREE" aria-describedby="new-business-plan-help">
                {Object.entries(PLAN_DETAILS).map(([value, d]) => (
                  <option key={value} value={value}>
                    {d.label}: {d.maxStaff === null ? "any number of staff and branches" : `${d.maxStaff} staff, ${d.maxBranches} ${d.maxBranches === 1 ? "branch" : "branches"}`}
                  </option>
                ))}
              </select>
              <p id="new-business-plan-help" className="mt-1 text-xs text-stone-500">
                Nothing is charged by choosing it here.
              </p>
            </div>
            <div className="sm:col-span-2">
              <ToolChoice id="new" tools={[]} />
            </div>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 px-4 py-3 text-sm sm:col-span-2">
              <input type="checkbox" name="practice" aria-describedby="new-business-practice-help" className="mt-0.5 h-5 w-5 shrink-0 rounded border-stone-300" />
              <span>
                <span className="block font-medium text-ink-900">Practice account, to show to customers</span>
                <span id="new-business-practice-help" className="block text-xs text-stone-600">
                  Fills it with a made-up jewellery shop: staff, stock, customers and half a year of sales. It has every page of what you chose above, whatever the plan. A real business can&apos;t be turned into one later.
                </span>
              </span>
            </label>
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
              <SubmitButton className="btn-primary min-h-[44px]" pending="Creating…">
                Create business
              </SubmitButton>
            </div>
          </form>
        </div>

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
                  {b.practiceFilledAt && (
                    <p className="mt-1 text-xs font-medium text-amber-800">Practice account. Made-up records up to {formatDateTime(b.practiceFilledAt)}.</p>
                  )}
                  {!b.active && (
                    <p className="mt-1 text-xs font-medium text-red-700">
                      Switched off: nobody can sign in. Change it in{" "}
                      <Link href="/platform-admin/clients" className="underline">
                        Clients
                      </Link>
                      .
                    </p>
                  )}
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
                    {subdomainSuffix})
                  </label>
                  {!b.practiceFilledAt && (
                    <label className="flex items-center gap-1.5 text-sm text-stone-600">
                      <input
                        type="checkbox"
                        name="tradeApproved"
                        defaultChecked={Boolean(b.tradeApprovedAt)}
                        className="h-4 w-4 rounded border-stone-300"
                      />
                      Approved gem dealer (trade room)
                    </label>
                  )}
                  <button type="submit" className="btn-primary text-sm">
                    Save
                  </button>
                </div>
                {b.id !== ownBusiness && (
                  <div className="sm:col-span-4">
                    <ToolChoice id={b.id} tools={b.tools} />
                  </div>
                )}
              </form>

              {b.practiceFilledAt && (
                <form action={refillPractice.bind(null, b.id)} className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="text-sm text-amber-900">
                    <strong className="font-semibold">Fill it again</strong> puts back the made-up shop with records up to today. Everything typed into this practice account since then is deleted. Its sign-in stays the same.
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900">
                      <input type="checkbox" name="sure" required className="h-5 w-5 rounded border-stone-300" />
                      Yes, delete what is in it now
                    </label>
                    <SubmitButton className="btn-secondary min-h-[44px]" pending="Filling…">
                      Fill it again
                    </SubmitButton>
                  </div>
                </form>
              )}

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
                    {b.practiceFilledAt
                      ? "Deletes this practice account and everything in it."
                      : "Only works if this business is empty (no sales, inventory, orders, etc.) — refused otherwise."}{" "}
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
    </PlatformFrame>
  );
}
