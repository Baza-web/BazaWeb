import "server-only";
import { db, type DbClient } from "./db";
import type { SessionPayload } from "./auth";
import { postJournalEntry, getAccountIdByCode, type JournalLineInput } from "./ledger";
import { round2 } from "./utils";

/** First of the month, zeroed to midnight — the key AssetDepreciationEntry's @@unique guards against posting twice. */
export function periodMonthKey(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

/** What's left to depreciate — never negative, never more than purchaseCost - salvageValue. */
function remainingDepreciableAmount(asset: { purchaseCost: number; salvageValue: number; accumulatedDepreciation: number }) {
  return Math.max(round2(asset.purchaseCost - asset.salvageValue - asset.accumulatedDepreciation), 0);
}

/**
 * Posts one month's straight-line depreciation for every ACTIVE asset that
 * hasn't already been depreciated for that month (the @@unique on
 * AssetDepreciationEntry makes re-running this for an already-posted month
 * a safe no-op, same idea as nextEntryNumber's collision-proofing). One
 * combined journal entry for the whole batch — Debit Depreciation Expense,
 * Credit Accumulated Depreciation — rather than one entry per asset, to
 * keep the General Ledger readable.
 */
export async function runAssetDepreciation(session: SessionPayload, periodMonth: Date, client: DbClient = db) {
  const period = periodMonthKey(periodMonth);
  const assets = await client.asset.findMany({ where: { status: "ACTIVE" } });

  const toPost: { assetId: string; amount: number }[] = [];
  for (const asset of assets) {
    if (asset.purchaseDate > period) continue; // not owned yet this period
    const already = await client.assetDepreciationEntry.findUnique({
      where: { assetId_periodMonth: { assetId: asset.id, periodMonth: period } },
    });
    if (already) continue;
    const monthly = round2((asset.purchaseCost - asset.salvageValue) / asset.usefulLifeMonths);
    const amount = Math.min(monthly, remainingDepreciableAmount(asset));
    if (amount <= 0) continue;
    toPost.push({ assetId: asset.id, amount });
  }

  if (toPost.length === 0) return { posted: 0, total: 0 };

  const total = round2(toPost.reduce((s, p) => s + p.amount, 0));
  const [expenseId, accumId] = await Promise.all([
    getAccountIdByCode("5110", client),
    getAccountIdByCode("1510", client),
  ]);
  const lines: JournalLineInput[] = [
    { accountId: expenseId, debit: total, credit: 0 },
    { accountId: accumId, debit: 0, credit: total },
  ];

  await postJournalEntry(
    session,
    { date: new Date(), description: `Depreciation for ${period.toISOString().slice(0, 7)}`, reference: `DEPR-${period.toISOString().slice(0, 7)}`, lines },
    client,
  );

  const businessId = assets[0].businessId;
  for (const p of toPost) {
    await client.assetDepreciationEntry.create({
      data: { assetId: p.assetId, periodMonth: period, amount: p.amount, businessId },
    });
    await client.asset.update({
      where: { id: p.assetId },
      data: { accumulatedDepreciation: { increment: p.amount } },
    });
  }

  return { posted: toPost.length, total };
}

/**
 * Removes a disposed asset from the books: credits Fixed Assets for its
 * full purchase cost (the aggregate asset account only ever tracked gross
 * cost, never per-asset), debits Accumulated Depreciation for whatever
 * was built up, debits Cash for any sale proceeds, and plugs the
 * difference to Other Income (gain) or Other Expenses (loss) — reusing
 * those existing accounts rather than adding dedicated gain/loss ones for
 * what's normally a rare event.
 */
export async function disposeAssetAndPost(
  session: SessionPayload,
  asset: { id: string; purchaseCost: number; accumulatedDepreciation: number },
  proceeds: number,
  client: DbClient = db,
) {
  const [fixedAssetsId, accumId, cashId, otherIncomeId, otherExpenseId] = await Promise.all([
    getAccountIdByCode("1500", client),
    getAccountIdByCode("1510", client),
    getAccountIdByCode("1000", client),
    getAccountIdByCode("4900", client),
    getAccountIdByCode("5900", client),
  ]);

  const bookValue = round2(asset.purchaseCost - asset.accumulatedDepreciation);
  const gainOrLoss = round2(proceeds - bookValue);

  const lines: JournalLineInput[] = [
    { accountId: accumId, debit: round2(asset.accumulatedDepreciation), credit: 0 },
    { accountId: fixedAssetsId, debit: 0, credit: round2(asset.purchaseCost) },
  ];
  if (proceeds > 0) lines.push({ accountId: cashId, debit: proceeds, credit: 0 });
  if (gainOrLoss > 0) lines.push({ accountId: otherIncomeId, debit: 0, credit: gainOrLoss });
  else if (gainOrLoss < 0) lines.push({ accountId: otherExpenseId, debit: -gainOrLoss, credit: 0 });

  return postJournalEntry(
    session,
    { date: new Date(), description: `Disposal of asset ${asset.id}`, reference: `ASSET-DISPOSAL-${asset.id}`, lines },
    client,
  );
}
