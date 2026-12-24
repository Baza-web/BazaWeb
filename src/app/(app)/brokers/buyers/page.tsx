import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canManageBrokers } from "@/lib/rbac";
import { formatMoney } from "@/lib/utils";
import { memoOutstanding } from "@/lib/memoMath";
import { MemoHistory, MemoPendingList, type MemoCardData } from "@/components/memos/MemoCards";

/**
 * Memos that went straight to a buyer (an existing customer) instead of a
 * broker. Same rule as the Brokers pages it belongs to: Owner / Admin only
 * (canManageBrokers), scoped to the person's branch.
 */
export default async function BuyerMemosPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canManageBrokers(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const showAll = (await searchParams).show === "all";

  const memos = await db.brokerMemo.findMany({
    where: { ...branchScope(session), customerId: { not: null }, ...(showAll ? {} : { status: { in: ["OPEN", "PARTIALLY_RETURNED"] } }) },
    include: {
      customer: { select: { name: true } },
      items: { include: { inventoryItem: { select: { id: true, sku: true, name: true } } } },
      editRequests: { where: { status: "PENDING" }, include: { requestedBy: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
    },
    orderBy: { issuedAt: "desc" },
    take: 200,
  });
  const cards: MemoCardData[] = memos.map((m) => ({ ...m, partyName: m.customer?.name ?? "Buyer" }));

  let outCount = 0;
  let outValue = 0;
  for (const memo of memos) {
    for (const item of memo.items) {
      outCount += memoOutstanding(item);
      outValue += memoOutstanding(item) * item.valueEach;
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Memos to buyers</h1>
          <p className="text-sm text-stone-500">Stones customers have taken on approval. Record what came back and what they kept.</p>
        </div>
        <Link href="/brokers" className="btn-secondary min-h-[44px]">
          Issue a memo
        </Link>
      </div>

      <div className="card grid grid-cols-2 gap-4">
        <div>
          <p className="text-xs text-stone-500">Pieces with buyers</p>
          <p className="text-xl font-semibold text-ink-900">{outCount}</p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Memo value still out</p>
          <p className="break-words text-xl font-semibold text-ink-900">{formatMoney(outValue, session.currency)}</p>
        </div>
      </div>

      <nav aria-label="Which memos" className="flex gap-2">
        {[
          { href: "/brokers/buyers", label: "Still out", active: !showAll },
          { href: "/brokers/buyers?show=all", label: "All memos", active: showAll },
        ].map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? "page" : undefined}
            className={`flex min-h-[44px] items-center rounded-lg border px-3.5 text-sm font-medium ${
              t.active ? "border-brand-600 bg-brand-600 text-white" : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <MemoPendingList memos={cards} staffId={session.staffId} />
      <MemoHistory
        memos={cards}
        partyWord="buyer"
        appliesNow={session.roles.includes("OWNER")}
        emptyText={
          showAll
            ? "No memo has gone to a buyer yet. Issue one from Brokers & Memos and choose “A buyer (customer)”."
            : "Nothing is out with a buyer right now. Issue a memo from Brokers & Memos and choose “A buyer (customer)”."
        }
      />
    </div>
  );
}
