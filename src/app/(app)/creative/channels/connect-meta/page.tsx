import Link from "next/link";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { FacebookLogo, InstagramLogo } from "@/components/icons";
import { readPendingMetaConnect, finalizeMetaConnect } from "./actions";

export default async function ConnectMetaPage() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const pending = await readPendingMetaConnect();

  if (!pending) {
    return (
      <div className="card max-w-md space-y-3">
        <p className="text-sm text-stone-600">That connection attempt has expired. Start again from Channels.</p>
        <Link href="/creative/channels" className="btn-secondary inline-block">
          Back to Channels
        </Link>
      </div>
    );
  }

  const anyInstagramLinked = pending.pages.some((p) => p.instagramBusinessId);

  return (
    <div className="max-w-lg space-y-4">
      <div>
        <h1 className="page-title">Pick a Page to connect</h1>
        <p className="text-sm text-stone-500">
          Found {pending.pages.length} Facebook {pending.pages.length === 1 ? "Page" : "Pages"} you manage. Pick the one for this
          brand.
        </p>
      </div>
      <form action={finalizeMetaConnect} className="card space-y-4">
        <div className="space-y-2">
          {pending.pages.map((page, i) => (
            <label
              key={page.id}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 hover:bg-stone-50"
            >
              <input type="radio" name="pageId" value={page.id} defaultChecked={i === 0} required className="mt-1 h-4 w-4" />
              <span className="flex-1">
                <span className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
                  <FacebookLogo size={16} aria-hidden="true" />
                  {page.name}
                </span>
                {page.instagramUsername ? (
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500">
                    <InstagramLogo size={13} aria-hidden="true" />
                    Linked Instagram: @{page.instagramUsername}
                  </span>
                ) : (
                  <span className="mt-0.5 block text-xs text-stone-400">No Instagram account linked to this Page.</span>
                )}
              </span>
            </label>
          ))}
        </div>
        {anyInstagramLinked && (
          <label className="flex items-center gap-2 text-sm text-stone-600">
            <input type="checkbox" name="connectInstagram" defaultChecked className="h-4 w-4 rounded border-stone-300" />
            Also connect the linked Instagram account, for whichever Page you pick
          </label>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Link href="/creative/channels" className="btn-secondary">
            Cancel
          </Link>
          <button type="submit" className="btn-primary">
            Connect
          </button>
        </div>
      </form>
    </div>
  );
}
