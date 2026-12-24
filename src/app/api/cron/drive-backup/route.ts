import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getValidAccessToken, uploadFileToDrive, deleteOldBackups } from "@/lib/googleDrive";
import { BACKUP_SHEETS } from "@/lib/backupData";
import { archiveLocalUploads } from "@/lib/backupFiles";
import { timestampedFilename } from "@/lib/xlsxExport";
import { notifyStaff } from "@/lib/notifications";
import { PROBLEM_TEXT, backupProblem } from "@/lib/driveBackupStatus";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
// Backups are kept forever by default — every day's files stay in the
// "26. Claude Ai" folder permanently. Set DRIVE_BACKUP_RETENTION_DAYS in
// .env only if you'd rather have old backups deleted automatically.
const RETENTION_DAYS = process.env.DRIVE_BACKUP_RETENTION_DAYS
  ? Number(process.env.DRIVE_BACKUP_RETENTION_DAYS)
  : null;

type BusinessResult = {
  businessId: string;
  uploaded: string[];
  failed: { name: string; error: string }[];
  deletedOld: number;
};

const FAILED_TITLE = "Google Drive backup is not working";

/**
 * Remembers how tonight went (Settings and the dashboard read it) and tells
 * the Owners when it failed, once a day at most. Never throws: a failed
 * alert must not stop the next business's backup.
 */
async function recordResult(connectionId: string, businessId: string, errors: string[], uploadedAny: boolean, photosSkipped: boolean) {
  const now = new Date();
  const problem = backupProblem(errors, uploadedAny);
  try {
    await db.googleDriveConnection.update({
      where: { id: connectionId },
      data: {
        lastBackupAttemptAt: now,
        lastBackupProblem: problem,
        lastBackupPhotosSkipped: photosSkipped,
        ...(problem ? {} : { lastBackupSuccessAt: now }),
      },
    });
    if (!problem) return;

    const owners = await db.staff.findMany({
      where: { businessId, active: true, OR: [{ role: "OWNER" }, { additionalRoles: { has: "OWNER" } }] },
      select: { id: true },
    });
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    for (const { id: staffId } of owners) {
      const already = await db.notification.findFirst({
        where: { staffId, type: "SYSTEM", title: FAILED_TITLE, createdAt: { gte: todayStart } },
      });
      if (!already) await notifyStaff(staffId, "SYSTEM", FAILED_TITLE, PROBLEM_TEXT[problem], "/settings#drive-backup");
    }
  } catch (err) {
    console.error(`Drive backup: couldn't record the result for business ${businessId}`, err);
  }
}

/**
 * Triggered once a day by a cron job on the server (see DEPLOY.md). This is
 * an unauthenticated route (CRON_TOKEN, not a session cookie), so it has no
 * single "current business" to resolve — it runs once per business that has
 * connected Google Drive, each scoped to its own data by passing that
 * business's id explicitly into every query (see backupData.ts and
 * googleDrive.ts), never relying on the cookie-based tenant scoping that
 * only applies to logged-in requests.
 *
 * Exports every core business table to its own dated .xlsx and uploads it
 * into that business's connected Google account's "26. Claude Ai" folder.
 * Backups are kept forever unless DRIVE_BACKUP_RETENTION_DAYS is set. A
 * no-op, not an error, if nobody has connected Google Drive yet.
 */
export async function GET(request: Request) {
  const cronToken = process.env.CRON_TOKEN;
  if (!cronToken) {
    return NextResponse.json({ error: "CRON_TOKEN is not configured." }, { status: 500 });
  }
  const { searchParams } = new URL(request.url);
  if (searchParams.get("token") !== cronToken) {
    return NextResponse.json({ error: "Invalid or missing token." }, { status: 403 });
  }

  // Unscoped on purpose — there's no session cookie in this cron context, so
  // the Prisma client's tenant-scoping extension is a no-op here anyway (see
  // src/lib/db.ts); this genuinely needs every connected business.
  const rows = await db.googleDriveConnection.findMany({ where: { driveFolderId: { not: null } } });
  // A row left from before multi-tenancy (id "singleton") belongs to a business that has its own
  // row since it connected again. Settings never shows it, so it must not run a second backup.
  const connections = rows.filter((row) => row.id === row.businessId);
  if (connections.length === 0) {
    return NextResponse.json({ ok: true, skipped: "Google Drive is not connected yet." });
  }

  // The local uploads folder (inventory photos, documents — self-hosted
  // deployments only) isn't split per business on disk, so archiving it
  // would mean every connected business's Drive receives every OTHER
  // business's files too. Only safe to include when there's exactly one
  // business connected; otherwise it's skipped for everyone and called out
  // below rather than silently dropped.
  const totalBusinesses = await db.business.count();
  const canIncludeUploads = totalBusinesses <= 1;

  const results: BusinessResult[] = [];

  for (const connection of connections) {
    const businessId = connection.businessId;
    const folderId = connection.driveFolderId!;
    const uploaded: string[] = [];
    const failed: { name: string; error: string }[] = [];

    let accessToken: string;
    try {
      accessToken = (await getValidAccessToken(businessId))!;
    } catch (err) {
      console.error(`Drive backup: couldn't refresh access token for business ${businessId}`, err);
      results.push({
        businessId,
        uploaded,
        failed: [{ name: "access-token", error: "Couldn't refresh the Google Drive connection." }],
        deletedOld: 0,
      });
      await recordResult(connection.id, businessId, [err instanceof Error ? err.message : String(err)], false, false);
      continue;
    }

    for (const sheet of BACKUP_SHEETS) {
      try {
        const buffer = await sheet.build(businessId);
        const filename = timestampedFilename(`${sheet.name}-backup`);
        await uploadFileToDrive(accessToken, folderId, filename, buffer, XLSX_MIME);
        uploaded.push(filename);
      } catch (err) {
        console.error(`Drive backup: ${sheet.name} failed for business ${businessId}`, err);
        failed.push({ name: sheet.name, error: err instanceof Error ? err.message : String(err) });
      }
    }

    if (canIncludeUploads) {
      try {
        const uploadsArchive = await archiveLocalUploads();
        if (uploadsArchive) {
          const filename = timestampedFilename("uploads-backup", "tar.gz");
          await uploadFileToDrive(accessToken, folderId, filename, uploadsArchive, "application/gzip");
          uploaded.push(filename);
        }
      } catch (err) {
        console.error(`Drive backup: uploads archive failed for business ${businessId}`, err);
        failed.push({ name: "uploads-archive", error: err instanceof Error ? err.message : String(err) });
      }
    } else {
      failed.push({
        name: "uploads-archive",
        error: "Skipped — more than one business is connected and local uploads aren't split per business yet.",
      });
    }

    let deletedOld = 0;
    if (RETENTION_DAYS !== null) {
      try {
        deletedOld = await deleteOldBackups(accessToken, folderId, RETENTION_DAYS);
      } catch (err) {
        console.error(`Drive backup: retention cleanup failed for business ${businessId}`, err);
      }
    }

    results.push({ businessId, uploaded, failed, deletedOld });
    // Skipped photos are a limit of shared servers, shown in Settings, not a failure to wake the Owner for.
    const errors = failed.filter((f) => canIncludeUploads || f.name !== "uploads-archive").map((f) => f.error);
    await recordResult(connection.id, businessId, errors, uploaded.length > 0, !canIncludeUploads);
  }

  return NextResponse.json({ ok: results.every((r) => r.failed.length === 0), businesses: results });
}
