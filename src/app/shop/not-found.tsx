import Link from "next/link";
import { HEADING, MARKET_PAGE, SECONDARY } from "@/components/market/look";

export const metadata = { title: "Not found" };

/** A piece that was sold, taken down or never here, on a shop's own address. */
export default function ShopNotFound() {
  return (
    <div className={MARKET_PAGE}>
      <main className="mx-auto max-w-md px-5 py-20 text-center">
        <h1 className={HEADING}>This piece isn&apos;t here any more</h1>
        <p className="mt-2 text-paper-muted">It may have been sold or taken down, or the link may be wrong.</p>
        <Link href="/shop" className={`${SECONDARY} mt-6`}>See the shop</Link>
      </main>
    </div>
  );
}
