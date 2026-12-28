#!/usr/bin/env bash
# End-to-end test with newly created synthetic Compose project only.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_TEMP:-}" == /* ]] || { echo "Disposable GitHub Actions runner required" >&2; exit 2; }
repo="$(cd "$(dirname "$0")/.." && pwd -P)"
temp="$(mktemp -d "$RUNNER_TEMP/baza-backup-fixture-XXXXXXXX")"
nonce="$(basename "$temp" | sed 's/^.*-//' | tr '[:upper:]' '[:lower:]')"
export COMPOSE_PROJECT_NAME="baza-backup-fixture-$nonce"
export CI_APP_IMAGE="baza-backup-fixture-app:$nonce"
fixture="$temp/source"
mkdir -p "$fixture"
compose=(docker compose --project-directory "$fixture" -f "$fixture/docker-compose.yml")
cleanup() {
  "${compose[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  docker image rm "$CI_APP_IMAGE" >/dev/null 2>&1 || true
  rm -rf -- "$temp"
}
trap cleanup EXIT
# This source is not a checkout of the production ERP. No customer data, production mounts or service credentials.
cat > "$fixture/docker-compose.yml" <<'YAML'
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: baza
      POSTGRES_PASSWORD: ci-synthetic-only
      POSTGRES_DB: baza
  app:
    image: ${CI_APP_IMAGE}
    entrypoint: ["sh", "-c"]
    command: ["mkdir -p /app/public/uploads && printf 'synthetic upload' > /app/public/uploads/fixture.txt && exec sleep 3600"]
networks:
  default:
    internal: true
YAML
cat > "$fixture/Dockerfile" <<'DOCKER'
FROM postgres:16-alpine
ARG REVISION
LABEL org.opencontainers.image.revision=$REVISION
DOCKER
git -C "$fixture" init -q
git -C "$fixture" add .
git -C "$fixture" -c user.email=ci@example.invalid -c user.name=CI commit -qm "Synthetic backup fixture"
revision="$(git -C "$fixture" rev-parse HEAD)"
docker pull postgres:16-alpine
docker build --pull=false --build-arg REVISION="$revision" -t "$CI_APP_IMAGE" "$fixture"
"${compose[@]}" up -d --pull never
ready=false
for attempt in $(seq 1 60); do
  if "${compose[@]}" exec -T db pg_isready -h 127.0.0.1 -U baza -d baza >/dev/null 2>&1 \
    && "${compose[@]}" exec -T app test -f /app/public/uploads/fixture.txt; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]]
"${compose[@]}" exec -T db psql -X -U baza -d baza -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
CREATE TABLE "Business" (id text PRIMARY KEY);
CREATE TABLE "Staff" (id text PRIMARY KEY);
CREATE TABLE "InventoryItem" (id text PRIMARY KEY);
CREATE TABLE "Sale" (id text PRIMARY KEY);
CREATE TABLE "Order" (id text PRIMARY KEY);
CREATE TABLE "_prisma_migrations" (id text PRIMARY KEY, finished_at timestamptz, rolled_back_at timestamptz);
INSERT INTO "Business" VALUES ('fixture-one'), ('fixture-two');
INSERT INTO "Staff" VALUES ('synthetic-one'), ('synthetic-two');
INSERT INTO "InventoryItem" VALUES ('synthetic-item');
INSERT INTO "Sale" VALUES ('synthetic-sale');
INSERT INTO "_prisma_migrations" VALUES ('synthetic-migration', now(), NULL);
SQL
snapshot="$(bash "$repo/scripts/backup-verified.sh" "$fixture" "$temp/backups")"
[[ -d "$snapshot" ]]
proof="$RUNNER_TEMP/baza-backup-proof.txt"
bash "$repo/scripts/verify-backup-isolated.sh" "$snapshot" postgres:16-alpine > "$proof"
grep -qx restore_verified=true "$proof"
grep -qx "source_checkout_commit=$revision" "$proof"
grep -qx source_app_revision_status=image-label-matches-clean-checkout "$proof"
grep -qx business_records=2 "$proof"
grep -qx staff_records=2 "$proof"
grep -qx inventory_records=1 "$proof"
grep -qx sale_records=1 "$proof"
grep -qx order_records=0 "$proof"
grep -qx migration_records=1 "$proof"
grep -qx incomplete_migrations=0 "$proof"
grep -q uploads_archive_integrity=passed "$proof"
# Tampered archive must fail verification, even though a valid snapshot exists.
cp -a "$snapshot" "$temp/tampered"
printf 'tamper' >> "$temp/tampered/db.sql.gz"
if bash "$repo/scripts/verify-backup-isolated.sh" "$temp/tampered" postgres:16-alpine >/dev/null 2>&1; then
  echo "Tampered archive was unexpectedly accepted" >&2; exit 1
fi
printf 'tamper_rejected=true\n' >> "$proof"
# Valid checksums cannot make invalid SQL pass. This exercises psql ON_ERROR_STOP in a second isolated DB.
cp -a "$snapshot" "$temp/malformed"
{ gzip -dc "$snapshot/db.sql.gz"; printf '\nSELECT intentionally_missing_column FROM "Business";\n'; } | gzip > "$temp/malformed/db.sql.gz"
(cd "$temp/malformed" && sha256sum db.sql.gz uploads.tar.gz release-manifest.txt > SHA256SUMS)
if bash "$repo/scripts/verify-backup-isolated.sh" "$temp/malformed" postgres:16-alpine >/dev/null 2>&1; then
  echo "Invalid SQL unexpectedly passed" >&2; exit 1
fi
printf 'invalid_sql_rejected=true\n' >> "$proof"
[[ -z "$(docker ps -aq --filter label=com.baza.backup.verify=true)" ]] || { echo "Verifier container was not removed" >&2; exit 1; }
printf 'isolated_containers_cleaned=true\n' >> "$proof"
cat "$proof"
