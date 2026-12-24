/**
 * Whether the nightly Google Drive backup is really working, in words an
 * Owner can act on. Google's own error text stays in the server log: here it
 * is only sorted into one of these.
 */
export type BackupProblem = "RECONNECT" | "DRIVE_FULL" | "SOME_FILES" | "OTHER";

/** Backups run once a night, so two days without a good one means at least one was missed. */
const LATE_AFTER_MS = 48 * 60 * 60 * 1000;

export type DriveBackupRecord = {
  connectedAt: Date;
  lastBackupAttemptAt: Date | null;
  lastBackupSuccessAt: Date | null;
  lastBackupProblem: string | null;
};

export type DriveBackupHealth =
  | { state: "ok" | "waiting" }
  | { state: "failing"; problem: BackupProblem }
  | { state: "late" };

/** `errors` as thrown by src/lib/googleDrive.ts; `uploadedAny` is whether at least one file arrived. */
export function backupProblem(errors: string[], uploadedAny: boolean): BackupProblem | null {
  if (errors.length === 0) return null;
  const has = (pattern: RegExp) => errors.some((e) => pattern.test(e));
  // Connection ended or revoked, saved key unreadable, or the backup folder deleted: connecting again repairs all of them.
  if (has(/invalid_grant|unable to authenticate data|Malformed encrypted token|insufficientPermissions|File not found/i)) return "RECONNECT";
  if (has(/storageQuotaExceeded/i)) return "DRIVE_FULL";
  return uploadedAny ? "SOME_FILES" : "OTHER";
}

export function driveBackupHealth(record: DriveBackupRecord, now = new Date()): DriveBackupHealth {
  if (record.lastBackupProblem) return { state: "failing", problem: record.lastBackupProblem as BackupProblem };
  const recent = (date: Date | null) => date !== null && now.getTime() - date.getTime() < LATE_AFTER_MS;
  if (recent(record.lastBackupSuccessAt)) return { state: "ok" };
  if (recent(record.connectedAt)) return { state: "waiting" };
  return { state: "late" };
}

export const PROBLEM_TEXT: Record<BackupProblem, string> = {
  RECONNECT: "Google ended the connection, so nothing is being saved. Connect Google Drive again to fix it.",
  DRIVE_FULL: "Your Google Drive is full. Free up some space, and the next nightly backup will try again.",
  SOME_FILES: "Some files could not be saved in the last backup. It will try again tonight.",
  OTHER: "The last backup did not go through. It will try again tonight. If this stays, connect Google Drive again.",
};

export const LATE_TEXT =
  "No backup has been recorded in the last two days. The nightly job on the server may not be running, so ask the person who looks after it.";

/** Can pressing "Reconnect" help? Not when the Drive is full or the job never ran. */
export function reconnectHelps(health: DriveBackupHealth) {
  return health.state === "failing" && health.problem !== "DRIVE_FULL";
}

export function healthText(health: DriveBackupHealth): string | null {
  if (health.state === "failing") return PROBLEM_TEXT[health.problem] ?? PROBLEM_TEXT.OTHER;
  return health.state === "late" ? LATE_TEXT : null;
}
