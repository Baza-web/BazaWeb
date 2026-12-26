import Link from "next/link";
import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr";
import { marketUrl } from "@/lib/externalApp";
import { gemLabStaffAppUrl } from "@/lib/gemlab";

const DOOR = "flex h-full min-h-[84px] items-center gap-3 rounded-2xl border p-4 sm:flex-col sm:items-start sm:gap-2 sm:p-5";
const inside = (name: string, who: string, stone: string, away = false) => (
  <>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={`/market/gem/${stone}-s.webp`} alt="" width={44} height={44} className="h-11 w-11 shrink-0" />
    <span className="min-w-0 flex-1">
      <span className="block font-gem text-xl leading-tight">{name}</span>
      <span className="mt-1 block text-[15px] leading-snug text-paper-muted">{who}</span>
    </span>
    {away && <ArrowUpRight size={20} className="shrink-0 text-paper-muted sm:absolute sm:right-4 sm:top-4" aria-hidden="true" />}
  </>
);

/**
 * GemLog OS's sign-in is the front door for all three: the marketplace, the
 * traders' system and the labs' system. Only the door is shared. Each has its
 * own accounts and sign-in, and these are plain links that carry nothing about
 * the person: a lab must never be reachable with a trader's password.
 */
export function SignInDoors() {
  const market = marketUrl();
  const lab = gemLabStaffAppUrl();
  const other = `${DOOR} relative border-paper-line bg-paper-field transition-colors hover:border-gem hover:bg-paper-pale`;
  return (
    <nav aria-label="Where do you want to sign in?">
      <ul className="grid gap-3 sm:grid-cols-3">
        {market && (
          <li>
            <a href={new URL("/my-orders/sign-in", market).toString()} className={other}>
              {inside("Marketplace", "Buyers, and sellers with a free shop", "ruby", true)}
            </a>
          </li>
        )}
        <li>
          <Link href="/login" aria-current="page" className={`${DOOR} border-gem bg-paper-pale`}>
            {inside("Trader and business", "Stock, sales and accounts. Sign in below.", "sapphire")}
          </Link>
        </li>
        <li>
          {lab ? (
            <a href={new URL("/login", lab).toString()} className={other}>
              {inside("Gem lab", "Certificates and stones in the lab", "emerald", true)}
            </a>
          ) : (
            <Link href="/help?product=gemlab-os" className={other}>
              {inside("Gem lab", "Opening soon. Ask us for a place.", "emerald", true)}
            </Link>
          )}
        </li>
      </ul>
    </nav>
  );
}
