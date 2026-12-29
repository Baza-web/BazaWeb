import { Prisma } from "@prisma/client";
import { SupportForm } from "@/components/support/SupportForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { askingPrice, asCurrency } from "@/lib/currency";
import { unscopedDb } from "@/lib/db";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { formatDateTime, formatMoney } from "@/lib/utils";
import { NoAccess, PlatformFrame } from "../PlatformFrame";
import { SELLER_CHECKS, STAR_WORDS, isCheckedSeller, reportReason } from "@/lib/marketTrustRules";
import { marketUrl } from "@/lib/externalApp";
import { PLAN_DETAILS } from "@/lib/stripe";
import { EXTRA_STONES, monthOf } from "@/lib/listingHelpRules";
import { SELLER_KINDS, WAITING_SHOPS, type SellerKind } from "@/lib/sellerDetails";
import { REPORTS_TO_LOOK_UP } from "@/lib/labReportQueue";
import { endTrials } from "@/lib/upgrade";
import { onTrial } from "@/lib/upgradeRules";
import { addStones, closeOrder, closeReport, closeStoneOrder, decideLabReport, decideShop, hideReview, putBack, saveSellerChecks, switchPlanOn, takeOff } from "./actions";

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
  tools: true,
  trialPlan: true,
  trialEndsAt: true,
  marketChecks: true,
  marketCheckedAt: true,
  sellerKind: true,
  sellerLegalName: true,
  sellerRegNumber: true,
  sellerAddress: true,
  sellerCountry: true,
  sellerDetailsAt: true,
  marketReviews: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, stars: true, body: true, answer: true, hiddenAt: true, createdAt: true, order: { select: { number: true } } } },
  staffs: { where: { role: "OWNER" }, orderBy: { createdAt: "asc" }, take: 1, select: { name: true, email: true } },
  inventoryItems: {
    where: { OR: [{ visibility: "PUBLIC", status: "IN_STOCK" }, { marketBlockedNote: { not: null } }] },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, name: true, images: true, marketBlockedNote: true, gemstoneType: true, caratWeight: true, treatment: true, certification: true, sellingPrice: true, sellingPriceCurrency: true, priceCurrency: true },
  },
} as const satisfies Prisma.BusinessSelect;
type Shop = Prisma.BusinessGetPayload<{ select: typeof SHOP }>;

const ORDER = { id: true, name: true, askedPlan: true, askedPlanAt: true, tools: true, trialPlan: true, trialEndsAt: true, whatsappContactNumber: true, staffs: SHOP.staffs } as const satisfies Prisma.BusinessSelect;

const STONE_ORDER = { id: true, name: true, helpAskedAt: true, helpExtra: true, whatsappContactNumber: true, staffs: SHOP.staffs } as const satisfies Prisma.BusinessSelect;

const LAB_REPORT = {
  id: true,
  labName: true,
  reportNumber: true,
  createdAt: true,
  copy: { select: { id: true } },
  business: { select: { name: true } },
  inventoryItem: { select: { id: true, name: true, caratWeight: true, gemstoneType: true, color: true, origin: true, treatment: true, dimensionsMm: true, images: true } },
} as const satisfies Prisma.StoneReportSelect;

const MOST = 100;

/** Every shop buyers can see, will see, or may not see, with the ones waiting for a yes first. */
export default async function ShopsPage() {
  if (!(await isPlatformSuperadmin(await requireSessionOrRedirect()))) return <NoAccess />;
  await endTrials();
  const find = (where: Prisma.BusinessWhereInput, orderBy: Prisma.BusinessOrderByWithRelationInput) => unscopedDb.business.findMany({ where: { practiceFilledAt: null, ...where }, select: SHOP, orderBy, take: MOST });
  const [waiting, hidden, open, reports, orders, labReports, stoneOrders, helped] = await Promise.all([
    find(WAITING_SHOPS, { createdAt: "asc" }),
    find({ marketStatus: "HIDDEN" }, { marketDecidedAt: "desc" }),
    find({ marketStatus: "APPROVED", storefrontEnabled: true }, { createdAt: "desc" }),
    unscopedDb.marketReport.findMany({ where: { closedAt: null }, include: { business: { select: { name: true, whatsappContactNumber: true } }, item: { select: { id: true, images: true, marketBlockedNote: true } } }, orderBy: { createdAt: "asc" }, take: MOST }),
    unscopedDb.business.findMany({ where: { askedPlan: { not: null } }, select: ORDER, orderBy: { askedPlanAt: "asc" }, take: MOST }),
    unscopedDb.stoneReport.findMany({ where: REPORTS_TO_LOOK_UP, select: LAB_REPORT, orderBy: { createdAt: "asc" }, take: MOST }),
    unscopedDb.business.findMany({ where: { helpAskedAt: { not: null } }, select: STONE_ORDER, orderBy: { helpAskedAt: "asc" }, take: MOST }),
    unscopedDb.listingHelp.aggregate({ where: { month: monthOf(new Date()) }, _count: { _all: true }, _sum: { tries: true, tokensIn: true, tokensOut: true } }),
  ]);
  return (
    <PlatformFrame title="Platform Admin: shops on the marketplace">
      <div>
        <h1 className="page-title">Shops</h1>
        <p className="text-sm text-stone-600">Anyone can open a free shop on the marketplace. Buyers see it only after you say yes here.</p>
      </div>
      {reports.length > 0 && <Reports reports={reports} />}
      {orders.length > 0 && <Orders orders={orders} />}
      {stoneOrders.length > 0 && <StoneOrders orders={stoneOrders} />}
      {labReports.length > 0 && <LabReports reports={labReports} />}
      <List title="Waiting for you" shops={waiting} empty="No shop is waiting." open />
      <List title="Buyers can see these" shops={open} empty="No shop is open yet." />
      <List title="Held back" shops={hidden} empty="None." />
      {helped._count._all > 0 && (
        <p className="text-sm text-stone-600">
          Listing helper this month, all shops: {helped._count._all} {helped._count._all === 1 ? "stone" : "stones"}, words written {helped._sum.tries ?? 0} times. The AI read {(helped._sum.tokensIn ?? 0).toLocaleString("en")} tokens and wrote {(helped._sum.tokensOut ?? 0).toLocaleString("en")}; its price list says what that costs.
        </p>
      )}
    </PlatformFrame>
  );
}

/** Free shops that ordered the whole system. Nothing has been paid yet: that is agreed with them outside the system. */
function Orders({ orders }: { orders: Prisma.BusinessGetPayload<{ select: typeof ORDER }>[] }) {
  return (
    <section className="space-y-3">
      <h2 className="section-title">Want the full system ({orders.length === MOST ? `${MOST} or more` : orders.length})</h2>
      {orders.map((o) => {
        const plan = PLAN_DETAILS[o.askedPlan!];
        const owner = o.staffs[0];
        return (
          <article key={o.id} className="card space-y-3">
            <div className="text-sm">
              <h3 className="text-base font-semibold text-ink-900 [overflow-wrap:anywhere]">{o.name}</h3>
              <p className="font-medium text-ink-900">
                {plan.label}, {plan.priceLabel}
              </p>
              <p className="text-stone-600">
                Ordered {formatDateTime(o.askedPlanAt!)}. {onTrial(o) ? `Free days until ${formatDateTime(o.trialEndsAt!)}.` : o.trialEndsAt ? "The free days are over." : "Has not tried it."}
              </p>
              <p className="text-stone-600 [overflow-wrap:anywhere]">
                {owner?.name}, {owner?.email}
                {o.whatsappContactNumber && (
                  <a href={`https://wa.me/${o.whatsappContactNumber}`} target="_blank" rel="noreferrer" className="ml-3 font-medium text-brand-700 underline">
                    Write about paying
                  </a>
                )}
              </p>
            </div>
            <div className="grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
              <SupportForm action={switchPlanOn.bind(null, o.id, o.askedPlan!)} submit={`Paid, switch ${plan.label} on`} pending="Switching on…">
                <p className="text-sm text-stone-600">Press this when the money has arrived. The shop then joins Clients, where you write down its payments.</p>
              </SupportForm>
              <SupportForm action={closeOrder.bind(null, o.id)} submit="Close the order" pending="Saving…" secondary>
                <div>
                  <label className="label" htmlFor={`close-${o.id}`}>
                    Or say why not. The shop will read this.
                  </label>
                  <textarea id={`close-${o.id}`} name="note" className="input" rows={2} maxLength={500} />
                </div>
              </SupportForm>
            </div>
          </article>
        );
      })}
    </section>
  );
}

/** Shops that ordered more stones for the listing helper. Paid outside the system too. */
function StoneOrders({ orders }: { orders: Prisma.BusinessGetPayload<{ select: typeof STONE_ORDER }>[] }) {
  return (
    <section id="more-stones" className="space-y-3">
      <h2 className="section-title">Want more listing help ({orders.length === MOST ? `${MOST} or more` : orders.length})</h2>
      {orders.map((o) => (
        <article key={o.id} className="card space-y-3">
          <div className="text-sm">
            <h3 className="text-base font-semibold text-ink-900 [overflow-wrap:anywhere]">{o.name}</h3>
            <p className="font-medium text-ink-900">
              {EXTRA_STONES.stones} stones, {EXTRA_STONES.price}
            </p>
            <p className="text-stone-600">
              Ordered {formatDateTime(o.helpAskedAt!)}. {o.helpExtra > 0 && `${o.helpExtra} from before are left.`}
            </p>
            <p className="text-stone-600 [overflow-wrap:anywhere]">
              {o.staffs[0]?.name}, {o.staffs[0]?.email}
              {o.whatsappContactNumber && (
                <a href={`https://wa.me/${o.whatsappContactNumber}`} target="_blank" rel="noreferrer" className="ml-3 font-medium text-brand-700 underline">
                  Write about paying
                </a>
              )}
            </p>
          </div>
          <div className="grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
            <SupportForm action={addStones.bind(null, o.id, o.helpAskedAt!.toISOString())} submit={`Paid, add ${EXTRA_STONES.stones} stones`} pending="Adding…">
              <p className="text-sm text-stone-600">Press this when the money has arrived.</p>
            </SupportForm>
            <SupportForm action={closeStoneOrder.bind(null, o.id)} submit="Close the order" pending="Saving…" secondary>
              <div>
                <label className="label" htmlFor={`stones-${o.id}`}>
                  Or say why not. The shop will read this.
                </label>
                <textarea id={`stones-${o.id}`} name="note" className="input" rows={2} maxLength={500} />
              </div>
            </SupportForm>
          </div>
        </article>
      ))}
    </section>
  );
}

/** Reports of GRS, GIA and others on pieces buyers can see, to look up on the lab's own website. */
function LabReports({ reports }: { reports: Prisma.StoneReportGetPayload<{ select: typeof LAB_REPORT }>[] }) {
  return (
    <section className="space-y-3">
      <h2 className="section-title">Lab reports to look up ({reports.length === MOST ? `${MOST} or more` : reports.length})</h2>
      <p className="text-sm text-stone-600">Buyers read “says the seller” until you decide. Look the number up on the lab&apos;s own website, and compare the weight and the stone.</p>
      {reports.map((r) => {
        const item = r.inventoryItem;
        const seen = { labName: r.labName, reportNumber: r.reportNumber, caratWeight: item.caratWeight };
        return (
          <article key={r.id} className="card space-y-3">
            <div className="flex gap-4">
              <span className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-stone-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {item.images[0] && <img src={item.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />}
              </span>
              <div className="min-w-0 text-sm">
                <h3 className="font-semibold text-ink-900 [overflow-wrap:anywhere]">
                  {r.labName}, No. {r.reportNumber}
                </h3>
                <p className="text-stone-600 [overflow-wrap:anywhere]">
                  {item.name}, {r.business.name}
                </p>
                <p className="mt-1 text-ink-900 [overflow-wrap:anywhere]">{[item.caratWeight ? `${item.caratWeight} ct` : "No weight written", item.gemstoneType, item.color, item.dimensionsMm && `${item.dimensionsMm} mm`, item.treatment, item.origin].filter(Boolean).join(", ")}</p>
                {r.copy ? (
                  <a href={`/api/stone-report/${r.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center font-medium text-brand-700 underline">
                    Open the soft copy
                  </a>
                ) : (
                  <p className="text-stone-600">The shop put no soft copy in.</p>
                )}
              </div>
            </div>
            <div className="grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
              <SupportForm action={decideLabReport.bind(null, r.id, seen, "FOUND")} submit={`Found it: “Verified by ${r.labName}”`} pending="Saving…">
                <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900">
                  <input type="checkbox" name="looked" className="h-5 w-5 shrink-0 rounded border-stone-300" />
                  I looked it up on the lab&apos;s own website, and the weight and the stone agree.
                </label>
              </SupportForm>
              <SupportForm action={decideLabReport.bind(null, r.id, seen, "NOT_FOUND")} submit="Don't show it" pending="Saving…" secondary>
                <div>
                  <label className="label" htmlFor={`lab-${r.id}`}>
                    What is wrong? The shop will read this.
                  </label>
                  <textarea id={`lab-${r.id}`} name="note" className="input" rows={2} maxLength={300} />
                </div>
              </SupportForm>
            </div>
          </article>
        );
      })}
    </section>
  );
}

type Report = Prisma.MarketReportGetPayload<{ include: { business: { select: { name: true; whatsappContactNumber: true } }; item: { select: { id: true; images: true; marketBlockedNote: true } } } }>;

/** What people reported about pieces, oldest first. The shop never sees who wrote. */
function Reports({ reports }: { reports: Report[] }) {
  const market = marketUrl()?.replace(/\/$/, "");
  return (
    <section className="space-y-3">
      <h2 className="section-title">Reported pieces ({reports.length === MOST ? `${MOST} or more` : reports.length})</h2>
      {reports.map((r) => (
        <article key={r.id} className="card space-y-3">
          <div className="flex gap-4">
            <span className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-stone-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.item?.images[0] && <img src={r.item.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" />}
            </span>
            <div className="min-w-0 text-sm">
              <h3 className="font-semibold text-ink-900 [overflow-wrap:anywhere]">{r.itemName}</h3>
              <p className="text-stone-600 [overflow-wrap:anywhere]">
                No. {r.itemSku}, {r.business.name}, {formatDateTime(r.createdAt)}
              </p>
              <p className="mt-1 font-medium text-ink-900">{reportReason(r.reason)?.label ?? r.reason}</p>
            </div>
          </div>
          {r.body && <p className="whitespace-pre-line text-sm text-stone-700 [overflow-wrap:anywhere]">“{r.body}”</p>}
          <p className="text-sm text-stone-600 [overflow-wrap:anywhere]">
            {r.email ? `From ${r.email}` : "They left no email address."}
            {market && r.item && r.item.marketBlockedNote === null && (
              <a href={`${market}/listing/${r.item.id}`} target="_blank" rel="noreferrer" className="ml-3 font-medium text-brand-700 underline">
                Look at the piece
              </a>
            )}
            {r.business.whatsappContactNumber && (
              <a href={`https://wa.me/${r.business.whatsappContactNumber}`} target="_blank" rel="noreferrer" className="ml-3 font-medium text-brand-700 underline">
                Ask the shop
              </a>
            )}
          </p>
          <div className="grid gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
            {r.item && (
              <SupportForm action={takeOff.bind(null, r.item.id)} submit="Take the piece off" pending="Saving…">
                <div>
                  <label className="label" htmlFor={`off-${r.id}`}>
                    What is wrong? The shop will read this.
                  </label>
                  <textarea id={`off-${r.id}`} name="note" className="input" rows={2} maxLength={500} />
                </div>
              </SupportForm>
            )}
            <SupportForm action={closeReport.bind(null, r.id)} submit="Nothing wrong, close it" pending="Saving…" secondary>
              <p className="text-sm text-stone-600">The piece stays on the marketplace. The shop isn&apos;t told about the report.</p>
            </SupportForm>
          </div>
        </article>
      ))}
    </section>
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
            {onTrial(shop) && <span className="text-sm text-blue-800">Trying {PLAN_DETAILS[shop.trialPlan!].label} until {formatDateTime(shop.trialEndsAt!)}</span>}
            {isCheckedSeller(shop.marketChecks) && <span className="text-sm font-medium text-green-700">Checked seller</span>}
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
    ["Business details", shop.sellerDetailsAt ? `Sent on ${formatDateTime(shop.sellerDetailsAt)}` : "Not sent yet"],
    ["Who sells", shop.sellerKind && SELLER_KINDS[shop.sellerKind as SellerKind]],
    ["Registered or full name", shop.sellerLegalName],
    ["Registration number", shop.sellerRegNumber],
    ["Address", [shop.sellerAddress, shop.sellerCountry].filter(Boolean).join(", ")],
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
                {item.marketBlockedNote !== null && (
                  <div className="mt-2 space-y-2">
                    <p className="text-red-700 [overflow-wrap:anywhere]">Taken off: {item.marketBlockedNote}</p>
                    <SupportForm action={putBack.bind(null, item.id)} submit="Put it back" pending="Saving…" secondary>
                      {null}
                    </SupportForm>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="border-t border-stone-100 pt-4">
        <SupportForm key={`${shop.marketCheckedAt?.getTime()}-${shop.whatsappContactNumber}`} action={saveSellerChecks.bind(null, shop.id, shop.whatsappContactNumber)} submit="Save what I have seen" pending="Saving…" done="Saved." secondary>
          <fieldset>
            <legend className="font-semibold text-ink-900">Checked seller</legend>
            <p className="mb-2 mt-1 text-sm text-stone-600">Tick only what you have really done: buyers read it. The badge shows when the first two are ticked. If the shop changes its WhatsApp number, the second one goes away by itself.</p>
            {SELLER_CHECKS.map((c) => (
              <label key={c.key} className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900">
                <input type="checkbox" name={c.key} defaultChecked={shop.marketChecks.includes(c.key)} className="h-5 w-5 shrink-0 rounded border-stone-300" />
                {c.mine}
              </label>
            ))}
          </fieldset>
        </SupportForm>
      </div>
      {shop.marketReviews.length > 0 && (
        <details className="border-t border-stone-100 pt-2">
          <summary className="min-h-[44px] cursor-pointer py-2.5 font-semibold text-ink-900">Reviews ({shop.marketReviews.length === 20 ? "the newest 20" : shop.marketReviews.length})</summary>
          <p className="text-sm text-stone-600">Hide a review only for insults, private details, or when it isn&apos;t about the order. Never because the stars are low: buyers trust the marketplace because the bad ones stay.</p>
          <ul className="divide-y divide-stone-100">
            {shop.marketReviews.map((r) => (
              <li key={r.id} className="space-y-2 py-3 text-sm">
                <p className="font-medium text-ink-900">
                  {r.stars} of 5, {STAR_WORDS[r.stars].toLowerCase()}. Order {r.order.number}, {formatDateTime(r.createdAt)}
                  {r.hiddenAt && <span className="ml-2 text-red-700">Hidden</span>}
                </p>
                {r.body && <p className="whitespace-pre-line text-stone-700 [overflow-wrap:anywhere]">{r.body}</p>}
                {r.answer && <p className="whitespace-pre-line text-stone-600 [overflow-wrap:anywhere]">The shop answered: {r.answer}</p>}
                <SupportForm action={hideReview.bind(null, r.id, !r.hiddenAt)} submit={r.hiddenAt ? "Show it again" : "Hide this review"} pending="Saving…" secondary>
                  {null}
                </SupportForm>
              </li>
            ))}
          </ul>
        </details>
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
