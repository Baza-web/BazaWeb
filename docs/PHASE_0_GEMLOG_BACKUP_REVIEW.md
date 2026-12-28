# Phase 0 — Independent GemLog backup and restore proof (draft candidate)

This is an **additive review-only candidate**, separate from the entitlement fix. The existing cron, scripts/backup.sh, scripts/restore.sh, database, external Drive configuration, main branch, and production deployment are not modified by this change. Nothing schedules or invokes these new scripts outside the synthetic GitHub Actions test.

## Why

- Repository Drive backups are only six spreadsheet groups and deliberately omit shared uploads for multiple tenants. They are not a complete database backup.
- Existing VPS scripts/backup.sh creates a SQL/upload pair, but does not capture a checksum plus deployment-release manifest. Offsite copy is optional and disabled by default in that script.
- Existing scripts/restore.sh restores into the current Compose database and removes uploads after an operator prompt. Its psql command lacks ON_ERROR_STOP, so SQL statement-level errors could lead to a false completion. **Do not run that script against production to rehearse recovery.**

## Proposed operator procedure (not executed by Jarvis)

This Linux/Docker candidate must be reviewed before any live backup is taken. Confirm the precise approved Compose checkout and its running db/app IDs, and use a private, approved destination outside the checkout.

    bash scripts/backup-verified.sh /approved/exact/compose-checkout /approved/private/backup-location

This creates one private, non-overwriting snapshot, using exact selected container IDs. It validates SQL gzip and upload archive readability, computes SHA-256 checksums over the database, uploads and immutable release manifest, and publishes the snapshot directory only after its checks complete.

The manifest records Git checkout SHA and dirty status separately from the actual app/DB container and image IDs. An application image revision label matching the clean checkout is reported as label evidence; if the deployment has no such label, the revision is explicitly unverified. A label is not independent attestation: require the deployment CI/image provenance before claiming an exact running commit. The database dump is schema/data only, with owner/grant statements suppressed to support isolated verification; this is not a full PostgreSQL cluster role/ACL backup.

To verify a newly created snapshot, select the exact locally approved Postgres image matching its manifest. The verifier will not pull an image or touch source Compose.

    bash scripts/verify-backup-isolated.sh /approved/private/backup-location/snapshot-... postgres:16-alpine

It checks only fixed known snapshot files and their SHA-256 hashes, refuses mismatched image IDs, creates a unique disposable Postgres container with no network, ports or host path mounts, restores to a fixed isolated database using psql ON_ERROR_STOP, confirms essential schema and aggregate restored counts, checks incomplete migrations, and removes only that container/anonymous volume. It reports no customer rows. The aggregate counts are post-restore checks, not a claim of exact source counts from a separate timestamp.

Uploads are checked for archive readability only. Full file-by-file extraction/reconciliation remains an explicit independent isolated rehearsal; SQL and archive capture are sequential so they are not one atomic DB/filesystem snapshot. A quiescent/transactionally appropriate capture strategy, encrypted authorized offsite storage, retention and actual independent restore rehearsal remain operational requirements.

## Synthetic regression

The dedicated CI workflow creates a new, internal-only test Compose project, synthetic tables and uploads, and an immutable local test image labeled with that fixture Git commit. It exercises both scripts, checks exact known synthetic restored row counts and the label evidence, verifies invalid/tampered archives cannot pass, and confirms the temporary verifier container is cleaned up. Only the synthetic proof text is retained, never a database/upload archive.

The live VPS schedule, currently deployed revision, real backups, offsite destinations, restore point objective and recovery time remain **unverified** until the authorized operator supplies actual evidence. This candidate is not a production restore, customer data access, new backup schedule or deployment decision.

Checksum manifests establish integrity against the captured hashes, not cryptographic origin/authenticity. Only use a snapshot from the approved private backup process, never an arbitrary downloaded SQL/archive. Transfer and storage encryption, signed manifests and provenance should be added operationally if required.
