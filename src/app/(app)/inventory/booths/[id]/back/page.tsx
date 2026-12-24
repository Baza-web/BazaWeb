import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory } from "@/lib/rbac";
import { scanCodesFor } from "@/lib/booths";
import { StonePicker } from "@/components/booths/StonePicker";
import { bringBackStones } from "../../actions";
import { BackToBooth, boothOr404, NO_ACCESS, STONE_LINE_SELECT, stoneLine } from "../../shared";

/** Counting in after a show: scan each stone in your hand; whatever stays unticked is still missing. */
export default async function BringBackPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) return NO_ACCESS;
  const booth = await boothOr404(session, (await params).id);
  if (booth.closedAt) redirect(`/inventory/booths/${booth.id}`);

  const items = await db.inventoryItem.findMany({
    where: { boothStones: { some: { boothId: booth.id, status: "OUT" } }, status: "AT_BOOTH" },
    select: STONE_LINE_SELECT,
    orderBy: { sku: "asc" },
    take: 2000,
  });
  const codes = await scanCodesFor(items.map((i) => i.id));

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <BackToBooth id={booth.id} name={booth.name} />
        <h1 className="page-title">Bring stones back</h1>
        <p className="text-sm text-stone-600">Scan every stone you have in your hand. Any stone left without a tick stays at the booth, so you see at once if one is missing.</p>
      </div>
      {items.length === 0 ? (
        <p className="card text-sm text-stone-600">No stones are at this booth. Everything was sold or is already back.</p>
      ) : (
        <StonePicker
          stones={items.map((i) => ({ id: i.id, sku: i.sku, name: i.name, line: stoneLine(i), codes: codes.get(i.id) ?? [] }))}
          action={bringBackStones.bind(null, booth.id)}
          mode="back"
          doneHref={`/inventory/booths/${booth.id}`}
        />
      )}
    </div>
  );
}
