import Link from "next/link";
import { HEADING, MARKET_PAGE, PRIMARY } from "@/components/market/look";

export const metadata = { title: "Page not found" };

/**
 * Every address leads here when nothing is at it, for strangers and staff alike: "/" sends each to their own front page.
 * In the look of the public pages, but with no name on it, as a shop's visitors land here too.
 */
export default function NotFound() {
  return (
    <div className={MARKET_PAGE}>
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 py-16 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/market/gem/sapphire.webp" alt="" width={176} height={176} className="h-44 w-44 object-contain" />
        <h1 className={`${HEADING} mt-6`}>We can&apos;t find that page</h1>
        <p className="mt-3 text-paper-muted">The link may be old or mistyped, or what it showed has been taken down.</p>
        <Link href="/" className={`${PRIMARY} mt-8`}>Go to the front page</Link>
      </main>
    </div>
  );
}
