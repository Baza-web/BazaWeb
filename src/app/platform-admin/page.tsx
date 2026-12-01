import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { formatDateTime } from "@/lib/utils";
import { updateBusinessSubscription } from "./actions";

const PLAN_LABELS: Record<string, string> = {
  FREE: "Free",
  BASIC: "Basic ($29/mo)",
  PRO: "Pro",
};

export default async function PlatformAdminPage() {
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

  return (
    <div className="min-h-screen bg-stone-50 px-4 py-10 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="page-title">Platform admin</h1>
          <p className="text-sm text-stone-500">
            Every business on this deployment, and its subscription. Not visible to, or reachable by, any
            business&apos;s own Owner account.
          </p>
        </div>

        <div className="space-y-4">
          {businesses.map((b) => (
            <form
              key={b.id}
              action={updateBusinessSubscription.bind(null, b.id)}
              className="card grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto_auto_auto]"
            >
              <div>
                <p className="font-medium text-ink-900">{b.name}</p>
                <p className="text-xs text-stone-400">{b.slug}</p>
                {b.grantedFree && b.grantedByEmail && (
                  <p className="mt-1 text-xs text-green-700">
                    Comped free by {b.grantedByEmail}
                    {b.grantedAt ? ` on ${formatDateTime(b.grantedAt)}` : ""}
                  </p>
                )}
              </div>
              <div>
                <label className="label">Plan</label>
                <select className="input" name="plan" defaultValue={b.plan}>
                  {Object.entries(PLAN_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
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
                  Free (comped)
                </label>
                <button type="submit" className="btn-primary text-sm">
                  Save
                </button>
              </div>
            </form>
          ))}
        </div>
      </div>
    </div>
  );
}
