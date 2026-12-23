/**
 * Gives every existing inventory item its own QR label code — a one-off for
 * items created before the QR label feature (new items get theirs at
 * creation, and any item gets one the first time someone opens it or prints
 * its label, so this only saves that first-open delay and lets you print
 * labels for old stock in bulk straight away).
 *
 * Idempotent: an item that already has a label code is skipped (a unique
 * index on QRCode.inventoryItemId guarantees one per item), so it is safe
 * to run twice, to re-run after an interruption, and to run while the app
 * is in use. Covers every business on the deployment, each strictly within
 * its own businessId.
 *
 * Run inside the app container:
 *   docker compose exec app node_modules/.bin/tsx prisma/backfill-item-qr.ts --dry-run
 *   docker compose exec app node_modules/.bin/tsx prisma/backfill-item-qr.ts
 *
 * Self-contained on purpose (no imports from src/): the production image
 * ships prisma/ but not src/. The code alphabet below must stay identical
 * to generateQRCodeSlug in src/lib/qr.ts.
 */
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const dryRun = process.argv.includes("--dry-run");

/** Same unambiguous alphabet as src/lib/qr.ts (no 0/O/1/I/l). */
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
function generateCode(): string {
  let code = "";
  for (const b of crypto.randomBytes(8)) code += ALPHABET[b % ALPHABET.length];
  return code;
}

const BATCH = 500;

async function main() {
  const businesses = await db.business.findMany({ select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
  let totalCreated = 0;

  for (const business of businesses) {
    const existing = await db.qRCode.findMany({
      where: { businessId: business.id, inventoryItemId: { not: null } },
      select: { inventoryItemId: true },
    });
    const have = new Set(existing.map((q) => q.inventoryItemId));
    const items = (await db.inventoryItem.findMany({ where: { businessId: business.id }, select: { id: true, sku: true } })).filter(
      (item) => !have.has(item.id),
    );

    if (items.length === 0) {
      console.log(`${business.name}: nothing to do (${have.size} item(s) already have a label code).`);
      continue;
    }

    // QRCode.createdById is required; a system-issued code is attributed to
    // the business's longest-standing Owner (falling back to any staff row).
    const creator =
      (await db.staff.findFirst({ where: { businessId: business.id, role: "OWNER", deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true } })) ??
      (await db.staff.findFirst({ where: { businessId: business.id }, orderBy: { createdAt: "asc" }, select: { id: true } }));
    if (!creator) {
      console.log(`${business.name}: SKIPPED — ${items.length} item(s) need a code but this business has no staff account to attribute them to.`);
      continue;
    }

    if (dryRun) {
      console.log(`${business.name}: would create ${items.length} label code(s) (${have.size} already exist).`);
      continue;
    }

    let created = 0;
    for (let i = 0; i < items.length; i += BATCH) {
      const result = await db.qRCode.createMany({
        data: items.slice(i, i + BATCH).map((item) => ({
          businessId: business.id,
          code: generateCode(),
          label: `Item label · ${item.sku}`,
          targetType: "PRODUCT" as const,
          targetId: item.id,
          inventoryItemId: item.id,
          createdById: creator.id,
        })),
        // Skips a row if another process created that item's code meanwhile
        // (or on the astronomically unlikely code collision) — re-running
        // the script picks up anything skipped.
        skipDuplicates: true,
      });
      created += result.count;
    }
    totalCreated += created;
    const skipped = items.length - created;
    console.log(`${business.name}: created ${created} label code(s)${skipped ? `, ${skipped} skipped — run again to retry` : ""}.`);
  }

  console.log(dryRun ? "Dry run — nothing was changed." : `Done. ${totalCreated} label code(s) created.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
