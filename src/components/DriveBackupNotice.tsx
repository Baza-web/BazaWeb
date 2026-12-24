import Link from "next/link";
import { WarningCircle } from "@/components/icons";
import type { ActiveSession } from "@/lib/auth";
import { driveBackupHealth, healthText } from "@/lib/driveBackupStatus";
import { getDriveConnection } from "@/lib/googleDrive";
import { canManageIntegrations } from "@/lib/rbac";

/** On the dashboard until the backup works again, for the one person who can fix it. */
export async function DriveBackupNotice({ session }: { session: ActiveSession }) {
  if (!canManageIntegrations(session.roles)) return null;
  const connection = await getDriveConnection(session.businessId);
  const text = connection && healthText(driveBackupHealth(connection));
  if (!text) return null;
  return (
    <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-2 text-sm text-red-800">
        <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-medium">Your Google Drive backup is not working.</span> {text}
        </p>
      </div>
      <Link href="/settings#drive-backup" className="btn-secondary inline-flex min-h-[44px] items-center text-sm">
        Open backup settings
      </Link>
    </div>
  );
}
