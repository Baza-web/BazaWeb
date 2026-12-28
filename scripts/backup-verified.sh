#!/usr/bin/env bash
# Additive candidate; not installed into cron. Explicit source and destination are required.
set -euo pipefail
umask 077
if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <exact Compose checkout directory> <approved private backup directory>" >&2
  exit 2
fi
project="$(cd "$1" && pwd -P)"
[[ -f "$project/docker-compose.yml" ]] || { echo "Compose file not found" >&2; exit 2; }
[[ "$(git -C "$project" rev-parse --show-toplevel)" == "$project" ]] || { echo "Expected an exact Git checkout root" >&2; exit 2; }
mkdir -p -- "$2"
target="$(cd "$2" && pwd -P)"
# The script only creates a new private, unique snapshot. It never overwrites/rotates old backups.
[[ -d "$target" && "$target" != "$project" && "$target" != "$project/"* ]] || { echo "Expected a separate backup directory" >&2; exit 2; }
checkout="$(git -C "$project" rev-parse HEAD)"
[[ "$checkout" =~ ^[a-f0-9]{40}$ ]] || { echo "Checkout commit not resolved" >&2; exit 2; }
dirty=false
[[ -z "$(git -C "$project" status --porcelain)" ]] || dirty=true
compose=(docker compose --project-directory "$project" -f "$project/docker-compose.yml")
db_ref="$("${compose[@]}" ps -q db)"
app_ref="$("${compose[@]}" ps -q app)"
# Exactly one running container per service; never choose an arbitrary matching service.
[[ "$db_ref" =~ ^[a-f0-9]{12,64}$ && "$app_ref" =~ ^[a-f0-9]{12,64}$ ]] || { echo "Expected exactly one running database and application container" >&2; exit 2; }
db_id="$(docker inspect --format '{{.Id}}' "$db_ref")"
app_id="$(docker inspect --format '{{.Id}}' "$app_ref")"
[[ "$db_id" != "$app_id" ]] || { echo "Database and application must be distinct" >&2; exit 2; }
for id in "$db_id" "$app_id"; do
  [[ "$(docker inspect --format '{{.State.Running}}' "$id")" == true ]] || { echo "Source container stopped" >&2; exit 2; }
  working_dir="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$id")"
  [[ "$working_dir" == "$project" ]] || { echo "Compose source does not match requested checkout" >&2; exit 2; }
done
db_image="$(docker inspect --format '{{.Image}}' "$db_id")"
app_image="$(docker inspect --format '{{.Image}}' "$app_id")"
[[ "$db_image" =~ ^sha256:[a-f0-9]{64}$ && "$app_image" =~ ^sha256:[a-f0-9]{64}$ ]] || { echo "Immutable image IDs not resolved" >&2; exit 2; }
revision="$(docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$app_image")"
[[ "$revision" =~ ^[a-f0-9]{40}$ ]] || revision=unknown
revision_status=unverified
if [[ "$revision" == "$checkout" && "$dirty" == false ]]; then revision_status=image-label-matches-clean-checkout; fi
started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
tmp="$(mktemp -d "$target/.snapshot-incomplete-$stamp-XXXXXXXX")"
cleanup() { if [[ -n "$tmp" && -d "$tmp" ]]; then rm -rf -- "$tmp"; fi; }
trap cleanup EXIT
# Use fixed container IDs selected above. Dump data/schema without owner/grant statements so
# a non-production isolated database can restore using its own role. This is not a cluster-wide role/ACL backup.
docker exec -i "$db_id" pg_dump -U baza -d baza --no-owner --no-privileges | gzip > "$tmp/db.sql.gz"
[[ -s "$tmp/db.sql.gz" ]]
gzip -t "$tmp/db.sql.gz"
docker exec -i "$app_id" tar czf - -C /app/public uploads > "$tmp/uploads.tar.gz"
[[ -s "$tmp/uploads.tar.gz" ]]
tar -tzf "$tmp/uploads.tar.gz" >/dev/null
# Do not claim the checkout identifies the deployed app unless image label evidence exists.
[[ "$(git -C "$project" rev-parse HEAD)" == "$checkout" ]] || { echo "Checkout changed during snapshot; retry" >&2; exit 1; }
completed="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
{
  printf 'format=gemlog-verified-backup-v1\n'
  printf 'started_utc=%s\ncompleted_utc=%s\n' "$started" "$completed"
  printf 'checkout_commit=%s\ncheckout_dirty=%s\n' "$checkout" "$dirty"
  printf 'app_container_id=%s\napp_image_id=%s\napp_image_revision=%s\napp_revision_status=%s\n' "$app_id" "$app_image" "$revision" "$revision_status"
  printf 'db_container_id=%s\ndb_image_id=%s\n' "$db_id" "$db_image"
  printf 'database_name=baza\ndump_format=plain-no-owner-no-privileges\nuploads_scope=local-volume-all-tenants-private\n'
} > "$tmp/release-manifest.txt"
(
  cd "$tmp"
  sha256sum db.sql.gz uploads.tar.gz release-manifest.txt > SHA256SUMS
  sha256sum -c --strict SHA256SUMS >/dev/null
)
# Rename atomically only after all checks are complete; output is deliberately path-only.
final="$target/snapshot-$stamp-$(basename "$tmp" | sed 's/^.*-//')"
[[ ! -e "$final" ]] || { echo "Snapshot path already exists" >&2; exit 1; }
mv -T -n -- "$tmp" "$final"
[[ ! -e "$tmp" && -d "$final" ]] || { echo "Atomic snapshot publish did not complete" >&2; exit 1; }
tmp=""
printf '%s\n' "$final"
