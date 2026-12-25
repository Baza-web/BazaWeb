import { requireSessionOrRedirect } from "@/lib/auth";
import { canUseNameNecklaces } from "@/lib/rbac";
import { NECKLACE_DESIGN_NAMES } from "@/lib/nameNecklaceOutlines";
import { necklaceLists, ordersForNecklaces } from "@/lib/necklaceList";
import { NecklaceList } from "@/components/necklace/NecklaceList";
import { NecklaceTabs } from "@/components/necklace/NecklaceTabs";

export default async function NecklaceListPage() {
  const session = await requireSessionOrRedirect();
  if (!canUseNameNecklaces(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const [initial, orders] = await Promise.all([necklaceLists(session), ordersForNecklaces(session)]);
  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Name Necklace fonts</h1>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          Add all the names, send each customer their picture, put in the numbers they answer with, and print them together on A4.
        </p>
      </div>
      <NecklaceTabs current="/name-necklaces/list" />
      <NecklaceList key={session.businessId} businessId={session.businessId} businessName={session.businessName} designNames={NECKLACE_DESIGN_NAMES} initial={initial} orders={orders} />
    </div>
  );
}
