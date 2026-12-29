import { ANSWER_DAYS } from "@/lib/marketOrderRules";
import { sellerCost, type PublicTerms } from "@/lib/marketPayRules";
import { FREE_SHOP_PIECES } from "@/lib/tools";
import { HEADING, ON_GEM, ON_GEM_QUIET, TITLE } from "./look";

const reasons = (terms: PublicTerms | null) => [
  { title: "Keep your stones in one place", text: "Photo, weight, colour, treatment and price of each piece, on your phone. Show the ones you want to sell and hide the rest." },
  { title: "Let buyers come to you", text: "They search by colour, weight and origin, find your piece and write to you on WhatsApp." },
  terms
    ? { title: "Pay only when you sell", text: `No card and no monthly fee for a free shop. When a piece sells: ${sellerCost(terms)}. Your money goes to your bank after you send the piece, and later while your shop is new.` }
    : { title: "Keep the whole price", text: "The buyer pays you directly. No commission, no card, no monthly fee for a free shop." },
];

const buying = (throughUs: boolean) => [
  { title: "Choose your seller", text: "“Checked seller” means we have seen the owner's ID or company papers and spoken with them. It is about the seller: we don't test the pieces." },
  { title: "Buy it, or make an offer", text: `You pay nothing until the shop answers, within ${ANSWER_DAYS} days. A few pieces can be paid for straight away: their page says so.` },
  { title: "Check the report", text: "When a piece shows a lab certificate, you can open it on the lab's own page before you pay." },
  throughUs
    ? { title: "Pay here", text: "We keep the money until the piece is on its way, and longer when the shop is new. If something is wrong, tell us at once." }
    : { title: "Pay the shop directly", text: "You deal with the seller themselves, and we take no commission. Only people who ordered there can leave a review." },
];

/** What the marketplace is, for sellers and for buyers. It stands on GemLog OS's page: the marketplace itself shows only what is for sale. */
export function MarketExplained({ terms, market }: { /** What a sale costs the shop; null while buyers pay the shop itself. */ terms: PublicTerms | null; market: string }) {
  const at = (path: string) => new URL(path, market).toString();
  return (
    <section id="marketplace" className="gem-glow mt-20 scroll-mt-4 overflow-hidden border-y border-paper-line lg:mt-32">
      <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:py-28">
        <div className="grid gap-x-20 gap-y-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center">
          <div className="min-w-0">
            <h2 className={TITLE}>And buyers can find your stones</h2>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-paper-muted">
              Mark a stone as public and it is also on GemLog Marketplace, where anyone can search without an account. You choose which ones; the rest of your stock stays private. It is one account and one stock. Without the system you can open a shop of up to {FREE_SHOP_PIECES} pieces, free.
            </p>
            <ul className="mt-9">
              {reasons(terms).map((r) => (
                <li key={r.title} className="border-t border-paper-line py-5">
                  <h3 className="font-gem text-2xl leading-tight">{r.title}</h3>
                  <p className="mt-1.5 max-w-lg text-[17px] leading-relaxed text-paper-muted">{r.text}</p>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-3">
              <a href={market} className={ON_GEM}>Go to GemLog Marketplace</a>
              <a href={at("/open-shop")} className={ON_GEM_QUIET}>Open a free shop</a>
            </div>
          </div>
          <figure className="mx-auto w-full max-w-[520px]">
            <div className="relative pb-[18%]" aria-hidden="true">
              <Phone src="/market/sell-shop.webp" className="w-[56%]" />
              <Phone src="/market/sell-listing.webp" className="absolute bottom-0 right-0 w-[50%]" />
            </div>
            <figcaption className="mt-6 text-center text-[15px] text-paper-muted">Your shop on your phone, and what buyers see. The pieces are samples.</figcaption>
          </figure>
        </div>

        <h2 className={`${HEADING} mt-20`}>How buying works</h2>
        <ol className="mt-6 border-t-2 border-paper-ink">
          {buying(terms !== null).map(({ title, text }) => (
            <li key={title} className="grid gap-x-14 gap-y-1.5 border-b border-paper-line py-5 md:grid-cols-2 md:items-baseline">
              <h3 className="font-gem text-2xl leading-tight">{title}</h3>
              <p className="max-w-xl text-[17px] leading-relaxed text-paper-muted">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Phone({ src, className }: { src: string; className: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={780} height={1600} loading="lazy" className={`rounded-[clamp(22px,4vw,38px)] border-[clamp(5px,.8vw,9px)] border-black shadow-[0_0_0_1.5px_#444b58,0_40px_70px_rgba(0,0,0,.55)] ${className}`} />
  );
}
