import { requireSessionOrRedirect } from "@/lib/auth";
import { canUseNameNecklaces } from "@/lib/rbac";
import { cleanNecklaceName } from "@/lib/nameNecklace";
import { drawNecklaceDesigns } from "@/lib/nameNecklaceOutlines";
import { NameNecklaceDesigner } from "@/components/necklace/NameNecklaceDesigner";
import { NecklaceTabs } from "@/components/necklace/NecklaceTabs";

/** Shown until a name is typed, so the twelve styles can be seen straight away. */
const SAMPLE = "Name";

export default async function NameNecklacesPage({
  searchParams,
}: {
  searchParams: Promise<{ name?: string | string[]; design?: string | string[] }>;
}) {
  const session = await requireSessionOrRedirect();
  if (!canUseNameNecklaces(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const params = await searchParams;
  const name = cleanNecklaceName([params.name].flat()[0]);
  const design = Number([params.design].flat()[0]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Name Necklace fonts</h1>
        <p className="mt-1 max-w-2xl text-sm text-stone-600">
          Type the client&apos;s name, send them the 12 designs, then print the number they choose for the workshop.
        </p>
      </div>
      <NecklaceTabs current="/name-necklaces" />
      <NameNecklaceDesigner
        name={name}
        designs={drawNecklaceDesigns(name || SAMPLE)}
        initialDesign={design}
        businessName={session.businessName}
      />
    </div>
  );
}
