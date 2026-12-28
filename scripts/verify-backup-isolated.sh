#!/usr/bin/env bash
# This script never contacts the source Compose project or restores into a selected database.
# It uses a new isolated disposable Docker container by unique ID, with no network or host mounts.
set -euo pipefail
umask 077
if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <verified snapshot directory> <explicit approved local Postgres image>" >&2
  exit 2
fi
snapshot="$(cd "$1" && pwd -P)"
for file in db.sql.gz uploads.tar.gz release-manifest.txt SHA256SUMS; do
  [[ -f "$snapshot/$file" && ! -L "$snapshot/$file" ]] || { echo "Missing or unsafe snapshot file: $file" >&2; exit 2; }
done
# Reject arbitrary paths from checksum manifests. Only exactly these local fixed files can be read.
mapfile -t checksum_rows < "$snapshot/SHA256SUMS"
expected=(db.sql.gz uploads.tar.gz release-manifest.txt)
[[ "${#checksum_rows[@]}" -eq "${#expected[@]}" ]] || { echo "Unexpected checksum manifest entries" >&2; exit 2; }
for i in "${!expected[@]}"; do
  row="${checksum_rows[i]}"
  [[ "${row:0:64}" =~ ^[a-f0-9]{64}$ && "${row:64:2}" == "  " && "${row:66}" == "${expected[i]}" ]] || { echo "Malformed checksum manifest" >&2; exit 2; }
done
(cd "$snapshot" && sha256sum -c --strict SHA256SUMS >/dev/null)
gzip -t "$snapshot/db.sql.gz"
tar -tzf "$snapshot/uploads.tar.gz" >/dev/null
field() {
  awk -v k="$1" -F= '$1==k {print substr($0,length(k)+2); n++} END{if(n!=1)exit 2}' "$snapshot/release-manifest.txt"
}
[[ "$(field format)" == gemlog-verified-backup-v1 && "$(field database_name)" == baza && "$(field dump_format)" == plain-no-owner-no-privileges ]] || { echo "Unsupported snapshot format" >&2; exit 2; }
checkout="$(field checkout_commit)"
app_image="$(field app_image_id)"
revision_status="$(field app_revision_status)"
[[ "$checkout" =~ ^[a-f0-9]{40}$ && "$app_image" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo "Invalid release manifest" >&2; exit 2; }
[[ "$revision_status" == unverified || "$revision_status" == image-label-matches-clean-checkout ]] || { echo "Invalid revision evidence state" >&2; exit 2; }
source_image="$(field db_image_id)"
[[ "$source_image" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo "Invalid recorded source DB image" >&2; exit 2; }
local_image="$(docker image inspect --format '{{.Id}}' "$2")"
[[ "$local_image" == "$source_image" ]] || { echo "Approved local Postgres image differs from manifest; no container started" >&2; exit 2; }
nonce="$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"
[[ "$nonce" =~ ^[a-f0-9]{16}$ ]] || exit 2
container=""
error_log=""
cleanup() {
  if [[ -n "$container" ]]; then docker rm -fv "$container" >/dev/null 2>&1 || true; fi
  # Error log is private, temporary and contains no approved report content.
  if [[ -n "$error_log" ]]; then rm -f -- "$error_log"; fi
}
trap cleanup EXIT
# No published ports; no bind mounts; no production DB URLs or credentials; no network.
# --pull=never also prevents software retrieval from a mutable image tag at restore time.
container="$(docker run -d --pull=never --network none \
  --name "baza-backup-verify-$nonce" --label com.baza.backup.verify=true \
  -e POSTGRES_USER=baza -e POSTGRES_DB=baza_verify \
  -e POSTGRES_PASSWORD="ci-isolated-$nonce" "$local_image")"
[[ "$container" =~ ^[a-f0-9]{64}$ ]]
[[ "$(docker inspect --format '{{.HostConfig.NetworkMode}}' "$container")" == none ]]
mount_types="$(docker inspect --format '{{range .Mounts}}{{println .Type}}{{end}}' "$container")"
if [[ -n "$mount_types" && "$mount_types" != volume ]]; then echo "Unexpected container mount layout" >&2; exit 1; fi
# pg_isready can see the temporary initialization server. Require the final server process
# listening on TCP within the networkless container, then use its local socket for actual restore.
ready=false
for attempt in $(seq 1 60); do
  if docker exec --user postgres "$container" pg_isready -h 127.0.0.1 -U baza -d baza_verify >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]] || { echo "Disposable database did not become ready" >&2; exit 1; }
[[ "$(docker exec --user postgres "$container" psql -X -U baza -d baza_verify -Atqc 'SELECT current_database()')" == baza_verify ]] || { echo "Wrong disposable database" >&2; exit 1; }
error_log="$(mktemp)"
# Fail on any SQL statement error, not just psql connection errors. Do not emit customer row details.
# No host mounts means even a corrupted archive cannot modify the source snapshot/production files.
if ! gzip -dc "$snapshot/db.sql.gz" | docker exec -i --user postgres "$container" psql -X -U baza -d baza_verify -v ON_ERROR_STOP=1 -qf - >/dev/null 2>"$error_log"; then
  echo "Backup restore failed; no verified recovery evidence. Private SQL errors were not printed." >&2
  exit 1
fi
# Required core schema and aggregate record sanity only (no rows/PII). Counts come from restored DB,
# not an independently timed source query, so never call them exact source-versus-restore reconciliation.
counts="$(docker exec --user postgres "$container" psql -X -U baza -d baza_verify -v ON_ERROR_STOP=1 -At -F '=' -c '
SELECT $$business_records$$, count(*) FROM "Business"
UNION ALL SELECT $$staff_records$$, count(*) FROM "Staff"
UNION ALL SELECT $$inventory_records$$, count(*) FROM "InventoryItem"
UNION ALL SELECT $$sale_records$$, count(*) FROM "Sale"
UNION ALL SELECT $$order_records$$, count(*) FROM "Order"
UNION ALL SELECT $$migration_records$$, count(*) FROM "_prisma_migrations"
UNION ALL SELECT $$incomplete_migrations$$, count(*) FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL
' 2>"$error_log")" || { echo "Core restored schema verification failed" >&2; exit 1; }
grep -qx 'incomplete_migrations=0' <<< "$counts" || { echo "Incomplete schema migrations in restored backup" >&2; exit 1; }
printf 'restore_verified=true\n'
printf 'restore_database=baza_verify\n'
printf 'source_checkout_commit=%s\nsource_app_image_id=%s\nsource_app_revision_status=%s\n' "$checkout" "$app_image" "$revision_status"
printf '%s\n' "$counts"
printf 'uploads_archive_integrity=passed (listing/readability, not file-by-file extraction rehearsal)\n'
printf 'verified_at_utc=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
