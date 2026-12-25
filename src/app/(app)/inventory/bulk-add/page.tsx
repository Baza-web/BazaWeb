import { canOpen } from "@/lib/tools";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory, isCompanyWide } from "@/lib/rbac";
import { db } from "@/lib/db";
import { previewBulkCreateInventory, applyBulkCreateInventory, previewShopifyInventoryImport } from "../actions";
import { discardImportBatch } from "../../import/actions";
import { BulkCreatePanel } from "@/components/BulkCreatePanel";

export default async function InventoryBulkAddPage() {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }

  const [shopifyAccounts, branches] = await Promise.all([
    db.brandSocialAccount.findMany({ where: { platform: "SHOPIFY" }, include: { brand: true } }),
    isCompanyWide(session.roles) ? db.branch.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
  ]);

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <h1 className="page-title">Add new items in bulk</h1>
        <p className="text-sm text-stone-500">
          Download the template, add one row per new item, then upload it back here. You&apos;ll see exactly what will
          be created before anything is saved.{" "}
          {canOpen(session.tools, "/import") && (
            <>
              To edit items that already exist instead, use{" "}
              <a href="/import" className="text-brand-700 hover:underline">
                Bulk import
              </a>
              .
            </>
          )}
        </p>
      </div>
      <div className="card">
        <BulkCreatePanel
          templateHref="/api/export/inventory-new-template"
          previewAction={previewBulkCreateInventory}
          applyAction={applyBulkCreateInventory}
          discardAction={discardImportBatch}
          entitySingular="item"
          entityPlural="items"
          googleClientId={process.env.GOOGLE_CLIENT_ID}
          googlePickerApiKey={process.env.GOOGLE_PICKER_API_KEY}
          // Shopify is connected in the Creative Hub.
          shopify={canOpen(session.tools, "/creative") ? {
            brands: shopifyAccounts.map((a) => ({ id: a.brandId, name: a.brand.name, shopDomain: a.externalAccountId })),
            branches: branches.length > 0 ? branches : undefined,
            action: previewShopifyInventoryImport,
          } : undefined}
        />
      </div>
    </div>
  );
}
