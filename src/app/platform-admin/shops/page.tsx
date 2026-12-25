import { Prisma } from "@prisma/client";
import { SupportForm } from "@/components/support/SupportForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { askingPrice, asCurrency } from "@/lib/currency";
import { unscopedDb } from "@/lib/db";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { formatDateTime, formatMoney } from "@/lib/utils";
import { NoAccess, PlatformFrame } from "../PlatformFrame";
import { decideShop } from "./actions";

export const metadata = { title: "Shops" };

const SHOP = {
  id: true,
  name: true,
  slug: true,
  currency: true,
  createdAt: true,
  marketStatus: true,
  marketNote: true,
  marketDecidedAt: true,
  gemLicence: true,
  whatsappContactNumber: true,
  storefrontEnabled: true,
  active: true,
  staffs: { where: { role: "OWNER" }, orderBy: { createdAt: "asc" }, take: 1, select: { name: true, email: true } },
  inventoryItems: {
    where: { visibility: "PUBLIC", status: "IN_STOCK" },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, name: true, images: true, gemstoneType: true, caratWeight: true, treatment: true, certification: true, sellingPrice: true, sellingPriceCurrency: true, priceCurrency: true },
  },
} as const satisfies Prisma.BusinessSelect;
type Shop = Prisma.BusinessGetPayload<{ select: typeof SHOP }>;

const MOST = 100;

/** Every shop buyers can see, will see, or may not see, with the ones waiting for a yes first. */
export default async function ShopsPage() {
  if (!(await isPlatformSuperadmin(await requireSessionOrRedirect()))) return <NoAccess />;
  const find = (where: Prisma.BusinessWhereInput, orderBy: Prisma.BusinessOrderByWithRelationInput) => unscopedDb.business.findMany({ where: { practiceFilledAt: null, ...where }, select: SHOP, orderBy, take: MOST });
  const [waiting, hidden, open] = await Promise.all([
    find({ marketStatus: "WAITING" }, { createdAt: "asc" }),
    find({ marketStatus: "HIDDEN" }, { marketDecidedAt: "desc" }),
    find({ marketStatus: "APPROVED", storefrontEnabled: true }, { createdAt: "desc" }),
  ]);
  return (
    <PlatformFrame title="Platform Admin: shops on the marketplace">
      <div>
        <h1 className="page-title">Shops</h1>
        <p className="text-sm text-stone-600">Anyone can open a free shop on the marketplace. Buyers see it only after you say yes here.</p>
      </div>
      <List title="Waiting for you" shops={waiting} empty="No shop is waiting." open />
      <List title="Buyers can see these" shops={open} empty="No shop is open yet." />
      <List title="Held back" shops={hidden} empty="None." />
    </PlatformFrame>
  );
}

function List({ title, shops, empty, open = false }: { title: string; shops: Shop[]; empty: string; open?: boolean }) {
  return (
    <section className="space-y-3">
      <h2 className="section-title">
        {title} ({shops.length === MOST ? `${MOST} or more` : shops.length})
      </h2>
      {shops.length === 0 && <p className="card text-sm text-stone-600">{empty}</p>}
      {shops.map((shop) => (
        <details key={shop.id} open={open} className="card">
          <summary className="flex min-h-[44px] cursor-pointer flex-wrap items-center gap-x-3 py-1">
            <span className="font-semibold text-ink-900 [overflow-wrap:anywhere]">{shop.name}</span>
            <span className="text-sm text-stone-600">
              {shop.inventoryItems.length === 20 ? "20 or more" : shop.inventoryItems.length} {shop.inventoryItems.length === 1 ? "piece" : "pieces"}
            </span>
          </summary>
          <Details shop={shop} />
        </details>
      ))}
    </section>
  );
}

function Details({ shop }: { shop: Shop }) {
  const owner = shop.staffs[0];
  const rows: [string, React.ReactNode][] = [
    ["Owner", owner?.name],
    ["Email", owner?.email],
    [
      "WhatsApp",
      shop.whatsappContactNumber && (
        <a href={`https://wa.me/${shop.whatsappContactNumber}`} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline">
          +{shop.whatsappContactNumber}
        </a>
      ),
    ],
    ["Gem dealer's licence", shop.gemLicence ?? "Not asked"],
    ["Opened", formatDateTime(shop.createdAt)],
    ["Your last decision", shop.marketDecidedAt && formatDateTime(shop.marketDecidedAt)],
    ["What you told them", shop.marketNote],
    ["Note", !shop.active ? "This business is switched off in Clients." : !shop.storefrontEnabled ? "The shop closed itself for now." : null],
  ];
  return (
    <div className="space-y-4 pt-3">
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt className="text-stone-600">{label}</dt>
              <dd className="text-ink-900 [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
      </dl>
      {shop.inventoryItems.length === 0 ? (
        <p className="text-sm text-stone-600">Nothing in it yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {shop.inventoryItems.map((item) => {
            const price = askingPrice(item, asCurrency(shop.currency));
            return (
              <li key={item.id} className="min-w-0 text-sm">
                <a href={item.images[0]} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-lg bg-stone-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {item.images[0] && <img src={item.images[0]} alt={item.name} loading="lazy" className="h-full w-full object-cover" />}
                </a>
                <p className="mt-1 font-medium text-ink-900 [overflow-wrap:anywhere]">{item.name}</p>
                <p className="text-stone-600">{[item.caratWeight ? `${item.caratWeight} ct` : null, item.treatment, item.certification].filter(Boolean).join(" · ")}</p>
                <p className="text-ink-900">{formatMoney(price.amount, price.currency)}</p>
              </li>
            );
          })}
        </ul>
      )}
      <div className="grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
        {shop.marketStatus !== "APPROVED" && (
          <SupportForm action={decideShop.bind(null, shop.id, "APPROVED")} submit="Yes, let buyers see it" pending="Saving…">
            <p className="text-sm text-stone-600">The shop gets a notice, and its pieces are on the marketplace at once.</p>
          </SupportForm>
        )}
        {shop.marketStatus !== "HIDDEN" && (
          <SupportForm action={decideShop.bind(null, shop.id, "HIDDEN")} submit={shop.marketStatus === "WAITING" ? "Not yet" : "Hold it back"} pending="Saving…" secondary>
            <div>
              <label className="label" htmlFor={`note-${shop.id}`}>
                What is missing or wrong? They will read this.
              </label>
              <textarea id={`note-${shop.id}`} name="note" className="input" rows={2} maxLength={500} />
            </div>
          </SupportForm>
        )}
      </div>
    </div>
  );
}
