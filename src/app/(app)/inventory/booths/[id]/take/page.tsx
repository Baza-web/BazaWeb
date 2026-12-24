import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory } from "@/lib/rbac";
import { scanCodesFor } from "@/lib/booths";
import { StonePicker } from "@/components/booths/StonePicker";
import { takeStones } from "../../actions";
import { BackToBooth, boothOr404, NO_ACCESS, STONE_LINE_SELECT, stoneLine } from "../../shared";

/** Packing for a show: everything in the shop of the booth's branch, to scan or tick. */
export default async function TakeStonesPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return NO_ACCESS;
  const booth = await boothOr404(session, (await params).id);
  if (booth.closedAt) redirect(`/inventory/booths/${booth.id}`);

  const items = await db.inventoryItem.findMany({
    where: { branchId: booth.branchId, status: "IN_STOCK", quantity: { gt: 0 } },
    select: STONE_LINE_SELECT,
    orderBy: { sku: "asc" },
    take: 2000,
  });
  const codes = await scanCodesFor(items.map((i) => i.id));

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <BackToBooth id={booth.id} name={booth.name} />
        <h1 className="page-title">Take stones</h1>
        <p className="text-sm text-stone-600">While a stone is at the booth it can only be sold there. It is hidden from your public pages until it is back.</p>
      </div>
      {items.length === 0 ? (
        <p className="card text-sm text-stone-600">There is nothing in the shop at {booth.branch.name} to take.</p>
      ) : (
        <StonePicker
          stones={items.map((i) => ({ id: i.id, sku: i.sku, name: i.name, line: stoneLine(i), codes: codes.get(i.id) ?? [] }))}
          action={takeStones.bind(null, booth.id)}
          mode="take"
          doneHref={`/inventory/booths/${booth.id}`}
        />
      )}
    </div>
  );
}
