import Link from "next/link";
import { photoAt } from "@/lib/shopifyStones";
import { requireSessionOrRedirect } from "@/lib/auth";
import { TRADE_LIST_LIMIT, listTradeStones, tradeAccess } from "@/lib/trade";
import { formatMoney } from "@/lib/utils";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { GemflowMark } from "@/components/GemflowLogo";
import { SealCheck } from "@/components/icons";
import { gemDetailLine } from "@/lib/gemDetails";

export default async function TradeRoomPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const session = await requireSessionOrRedirect();
  const access = await tradeAccess(session);
  if (access === "role") return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  if (access === "not_approved") {
    return (
      <div className="card max-w-xl">
        <h1 className="page-title">Trade room</h1>
        <p className="mt-2 text-sm text-stone-700">
          Approved gem dealers see each other&apos;s trade stones here. Your business isn&apos;t approved yet. Ask the platform team to approve it.
        </p>
      </div>
    );
  }

  const q = (await searchParams).q?.trim().slice(0, 80) || undefined;
  const stones = await listTradeStones(session, q);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Trade room</h1>
        <p className="mt-1 text-sm text-stone-600">Stones other approved dealers have chosen to show the trade.</p>
      </div>
      <form action="/trade" className="flex flex-wrap gap-2">
        <input className="input min-h-[44px] max-w-xs" name="q" aria-label="Search by stone, colour, origin, treatment, cut or dealer" placeholder="Stone, colour, origin or dealer" defaultValue={q} />
        <button type="submit" className="btn-secondary min-h-[44px]">Search</button>
      </form>
      {stones.length === 0 ? (
        <p className="card text-sm text-stone-600">{q ? "No stones match that search." : "No dealer is showing a stone right now."}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {stones.map((stone) => (
            <li key={stone.id}>
              <Link href={`/trade/${stone.id}`} className="card block h-full overflow-hidden !p-0 transition hover:shadow-card-hover">
                <span className="flex aspect-square items-center justify-center bg-stone-100 text-stone-300">
                  {stone.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photoAt(stone.images[0], 500)} alt={stone.name} loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <GemflowMark size={40} />
                  )}
                </span>
                <span className="block p-3">
                  <span className="block font-medium text-ink-900 [overflow-wrap:anywhere]">{stone.name}</span>
                  <span className="block text-sm text-stone-600">
                    {[stone.gemstoneType, stone.caratWeight ? `${stone.caratWeight} ct` : null].filter(Boolean).join(" · ")}
                  </span>
                  {gemDetailLine(stone) && <span className="block text-sm text-stone-600 [overflow-wrap:anywhere]">{gemDetailLine(stone)}</span>}
                  <span className="mt-1 block text-sm font-semibold text-brand-700">{stone.price ? formatMoney(stone.price.amount, stone.price.currency) : PRICE_ON_REQUEST}</span>
                  <span className="mt-1 block text-sm text-stone-600">{stone.business.name}</span>
                  {stone.certificates.length > 0 && (
                    <span className="mt-1 flex items-center gap-1 text-sm font-medium text-stone-700">
                      <SealCheck size={16} weight="fill" className="shrink-0 text-brand-600" aria-hidden="true" />
                      Lab certified
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {stones.length === TRADE_LIST_LIMIT && <p className="text-sm text-stone-600">Showing the newest {TRADE_LIST_LIMIT}. Search to find more.</p>}
    </div>
  );
}
