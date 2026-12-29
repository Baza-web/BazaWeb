import { FieldError } from "@/components/FieldForm";

/** How buyers see one of a business's shops: read by saveShopFace (src/lib/brandShopAdmin.ts). */
export function ShopFaceFields({ shop }: { shop: { name: string; about: string | null; logoUrl: string | null } }) {
  return (
    <>
      <div>
        <label className="label" htmlFor="marketName">Name</label>
        <input id="marketName" name="marketName" required maxLength={60} defaultValue={shop.name} autoComplete="off" className="input min-h-[44px] max-w-sm" aria-describedby="marketName-problem" />
        <FieldError name="marketName" />
      </div>
      <div>
        <label className="label" htmlFor="marketAbout">About this shop</label>
        <textarea id="marketAbout" name="marketAbout" rows={4} maxLength={600} defaultValue={shop.about ?? ""} className="input" aria-describedby="marketAbout-help marketAbout-problem" />
        <p id="marketAbout-help" className="mt-1 text-sm text-stone-600">A few sentences at the top of its page. You can leave it empty.</p>
        <FieldError name="marketAbout" />
      </div>
      <div>
        <label className="label" htmlFor="logo">{shop.logoUrl ? "Change the logo" : "Logo"}</label>
        <input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="input min-h-[44px] max-w-sm" aria-describedby="logo-help logo-problem" />
        <p id="logo-help" className="mt-1 text-sm text-stone-600">A square picture looks best. It fills the tile from edge to edge.</p>
        <FieldError name="logo" />
      </div>
      {shop.logoUrl && (
        <label className="flex min-h-[44px] items-center gap-3 text-sm text-ink-900">
          <input type="checkbox" name="noLogo" className="h-5 w-5 shrink-0" />
          Take the logo away
        </label>
      )}
    </>
  );
}
