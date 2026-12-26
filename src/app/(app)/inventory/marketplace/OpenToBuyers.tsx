import { requireSessionOrRedirect } from "@/lib/auth";
import { db } from "@/lib/db";
import { canRunShop } from "@/lib/myShop";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { canManageIntegrations } from "@/lib/rbac";
import { openToBuyers } from "./actions";

/** While buyers can't see the business's pieces: why, and for the Owner the button that opens it. Nothing once it is open. */
export async function OpenToBuyers({ back }: { back: "collections" | "marketplace" }) {
  const session = await requireSessionOrRedirect();
  const business = await db.business.findUniqueOrThrow({ where: { id: session.businessId }, select: { storefrontEnabled: true, subdomainEnabled: true, whatsappContactNumber: true, practiceFilledAt: true } });
  if (business.storefrontEnabled || business.practiceFilledAt) return null;
  const may = canRunShop(session) && canManageIntegrations(session.roles);
  if (!may || !(business.subdomainEnabled || (await isPlatformSuperadmin(session)))) {
    return (
      <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Buyers can&apos;t see your pieces yet: your shop is closed. {may ? "Write to us on the Help page and we open it with you." : "An Owner can open it on this page."}
      </p>
    );
  }
  return (
    <form action={openToBuyers} className="card space-y-3 !border-amber-300 !bg-amber-50">
      <h2 className="section-title">Your shop is closed</h2>
      <p className="text-sm text-stone-700">Buyers can&apos;t see any of your pieces until you open it.</p>
      <input type="hidden" name="back" value={back} />
      <div>
        <label className="label" htmlFor="open-number">WhatsApp number for buyers (you can leave it empty)</label>
        <input id="open-number" name="number" type="tel" autoComplete="tel" maxLength={30} defaultValue={business.whatsappContactNumber ?? ""} placeholder="94771234567" className="input min-h-[44px] max-w-sm" />
      </div>
      <button type="submit" className="btn-primary min-h-[48px] w-full px-6 sm:w-auto">Open my shop to buyers</button>
    </form>
  );
}
