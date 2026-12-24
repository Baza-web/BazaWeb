import { test } from "node:test";
import assert from "node:assert/strict";
import { backupProblem, driveBackupHealth, healthText, reconnectHelps } from "../driveBackupStatus";

const now = new Date("2026-12-24T06:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
const record = { connectedAt: hoursAgo(500), lastBackupAttemptAt: null, lastBackupSuccessAt: null, lastBackupProblem: null };

test("Google's answers are sorted into what the Owner has to do", () => {
  const revoked = 'Google token refresh failed: 400 {\n  "error": "invalid_grant",\n  "error_description": "Token has been expired or revoked."\n}';
  assert.equal(backupProblem([revoked], false), "RECONNECT");
  assert.equal(backupProblem(["Unsupported state or unable to authenticate data"], false), "RECONNECT");
  assert.equal(backupProblem(['Drive upload failed: 404 {"message": "File not found: abc."}'], false), "RECONNECT");
  assert.equal(backupProblem(['Drive upload failed: 403 {"reason": "storageQuotaExceeded"}'], true), "DRIVE_FULL");
  assert.equal(backupProblem(["fetch failed"], true), "SOME_FILES");
  assert.equal(backupProblem(["fetch failed"], false), "OTHER");
  assert.equal(backupProblem([], true), null);
});

test("connected is not the same as working", () => {
  const state = (change: Partial<Parameters<typeof driveBackupHealth>[0]>) => driveBackupHealth({ ...record, ...change }, now).state;
  assert.equal(state({ lastBackupSuccessAt: hoursAgo(4) }), "ok");
  assert.equal(state({ connectedAt: hoursAgo(3) }), "waiting");
  assert.equal(state({}), "late");
  assert.equal(state({ lastBackupSuccessAt: hoursAgo(49) }), "late");
  assert.equal(state({ lastBackupSuccessAt: hoursAgo(20), lastBackupProblem: "RECONNECT" }), "failing");
  // Just connected again: old success, problem cleared.
  assert.equal(state({ connectedAt: hoursAgo(1), lastBackupSuccessAt: hoursAgo(400) }), "waiting");
});

test("Reconnect is offered only where it can help, and every bad state says something", () => {
  assert.equal(reconnectHelps({ state: "failing", problem: "RECONNECT" }), true);
  assert.equal(reconnectHelps({ state: "failing", problem: "DRIVE_FULL" }), false);
  assert.equal(reconnectHelps({ state: "late" }), false);
  assert.ok(healthText({ state: "late" }));
  assert.ok(healthText({ state: "failing", problem: "SOMETHING_NEW" as never }));
  assert.equal(healthText({ state: "ok" }), null);
});
