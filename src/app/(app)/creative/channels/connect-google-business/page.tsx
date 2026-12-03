import Link from "next/link";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageIntegrations } from "@/lib/rbac";
import { MapPin } from "@/components/icons";
import { readPendingGoogleBusinessConnect, finalizeGoogleBusinessConnect } from "./actions";

export default async function ConnectGoogleBusinessPage() {
  const session = await requireSessionOrRedirect();
  if (!canManageIntegrations(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const pending = await readPendingGoogleBusinessConnect();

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

  return (
    <div className="max-w-lg space-y-4">
      <div>
        <h1 className="page-title">Pick a location to connect</h1>
        <p className="text-sm text-stone-500">
          Found {pending.locations.length} Business Profile {pending.locations.length === 1 ? "location" : "locations"} you
          manage. Pick the one for this brand.
        </p>
      </div>
      <form action={finalizeGoogleBusinessConnect} className="card space-y-4">
        <div className="space-y-2">
          {pending.locations.map((location, i) => (
            <label
              key={location.name}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 hover:bg-stone-50"
            >
              <input type="radio" name="locationName" value={location.name} defaultChecked={i === 0} required className="mt-1 h-4 w-4" />
              <span className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
                <MapPin size={16} aria-hidden="true" />
                {location.title}
              </span>
            </label>
          ))}
        </div>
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
