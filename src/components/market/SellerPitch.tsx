import Link from "next/link";
import { sellerCost, type PublicTerms } from "@/lib/marketPayRules";
import { FREE_SHOP_PIECES } from "@/lib/tools";
import { PRIMARY, TITLE } from "./look";

const reasons = (terms: PublicTerms | null) => [
  { title: "Keep your stones in one place", text: "Photo, weight, colour, treatment and price of each piece, on your phone. Show the ones you want to sell and hide the rest." },
  { title: "Let buyers come to you", text: "They search by colour, weight and origin, find your piece and write to you on WhatsApp." },
  terms
    ? { title: "Pay only when you sell", text: `No card and no monthly fee for a free shop. When a piece sells: ${sellerCost(terms)}. Your money goes to your bank after you send the piece, and later while your shop is new.` }
    : { title: "Keep the whole price", text: "The buyer pays you directly. No commission, no card, no monthly fee for a free shop." },
];

/** Why a gem owner should open a shop. High on the page while the marketplace is still empty: sellers come before buyers. */
export function SellerPitch({ terms, first = false }: { /** What a sale costs the shop; null while buyers pay the shop itself. */ terms: PublicTerms | null; first?: boolean }) {
  return (
    <section id="sell" className={`scroll-mt-4 gem-glow overflow-hidden border-y border-paper-line ${first ? "mt-14 lg:mt-20" : "mt-20 lg:mt-32"}`}>
      <div className="mx-auto grid max-w-7xl gap-x-20 gap-y-14 px-4 py-20 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center lg:py-28">
        <div className="min-w-0">
          <h2 className={TITLE}>{first ? "Your stones could be the first ones here" : "Your stones belong here too"}</h2>
          <p className="mt-4 max-w-lg text-lg leading-relaxed text-paper-muted">Open a shop in a few minutes. It is free for up to {FREE_SHOP_PIECES} pieces, for a trader with one good stone or a whole showcase.</p>
          <ul className="mt-9">
            {reasons(terms).map((r) => (
              <li key={r.title} className="border-t border-paper-line py-5">
                <h3 className="font-gem text-2xl leading-tight">{r.title}</h3>
                <p className="mt-1.5 max-w-lg text-[17px] leading-relaxed text-paper-muted">{r.text}</p>
              </li>
            ))}
          </ul>
          <Link href="/open-shop" className={`${PRIMARY} mt-4 min-h-[56px] w-full px-8 text-lg sm:w-auto`}>Open a free shop</Link>
          <p className="mt-4 text-[15px] leading-relaxed text-paper-muted">
            More than {FREE_SHOP_PIECES} pieces, or staff and branches? <Link href="/pricing" className="inline-flex min-h-[44px] items-center font-semibold text-paper-ink underline underline-offset-4 hover:no-underline">See the full stock system</Link>
          </p>
        </div>
        <figure className="mx-auto w-full max-w-[520px]">
          <div className="relative pb-[18%]" aria-hidden="true">
            <Phone src="/market/sell-shop.webp" className="w-[56%]" />
            <Phone src="/market/sell-listing.webp" className="absolute bottom-0 right-0 w-[50%]" />
          </div>
          <figcaption className="mt-6 text-center text-[15px] text-paper-muted">Your shop on your phone, and what buyers see. The pieces are samples.</figcaption>
        </figure>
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
