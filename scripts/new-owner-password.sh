#!/usr/bin/env bash
# The platform owner forgot their password: sets a new one, on the server.
#   cd ~/bazaweb && bash scripts/new-owner-password.sh
# It is typed here without showing, and is never written to a file, a log or a
# command line. Only the account in PLATFORM_SUPERADMIN_EMAILS, in the
# deployment's first business, is changed. A phone code stays switched on.
set -euo pipefail
cd "$(dirname "$0")/.."

read -rsp "New password (10 or more letters and numbers, nothing shows while you type): " NEW; echo
read -rsp "The same password again: " AGAIN; echo
[ "$NEW" = "$AGAIN" ] || { echo "NOT CHANGED - the two were not the same. Run it again."; exit 1; }
[ "${#NEW}" -ge 10 ] || { echo "NOT CHANGED - it needs 10 or more letters and numbers. Run it again."; exit 1; }

# IN_APP: how to run node where the app runs; a test sets it.
printf '%s' "$NEW" | ${IN_APP:-docker compose exec -T app} node -e '
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");
const db = new PrismaClient();
(async () => {
  const email = (process.env.PLATFORM_SUPERADMIN_EMAILS || "").split(",")[0].trim().toLowerCase();
  if (!email) throw new Error("PLATFORM_SUPERADMIN_EMAILS is empty in .env");
  const first = await db.business.findFirstOrThrow({ orderBy: { createdAt: "asc" }, select: { id: true } });
  const password = require("fs").readFileSync(0, "utf8");
  const { count } = await db.staff.updateMany({ where: { email, businessId: first.id, active: true }, data: { passwordHash: await bcrypt.hash(password, 12), failedLoginAttempts: 0, lockedUntil: null } });
  if (count !== 1) throw new Error("no active account for " + email);
  console.log("PASSWORD OK - sign in as " + email + " with the new password");
})().catch((e) => { console.log("NOT CHANGED - " + e.message); process.exitCode = 1; }).finally(() => db.$disconnect());
'
