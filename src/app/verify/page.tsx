import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketShell } from "@/components/market/MarketShell";
import { HEADING, LINER, TITLE } from "@/components/market/look";
import { GEM_FIELDS } from "@/lib/gemField";
import { gemLabApiConfigured } from "@/lib/gemlabApi";
import { isMarketplaceHost, marketplaceCategories } from "@/lib/storefront";
import { VerifyForm } from "./VerifyForm";

export const metadata: Metadata = {
  title: "Verify a gem certificate",
  description: "Scan the QR on a certificate from a GemLog partner lab and see at once whether the lab issued it.",
};

/** Anybody with a certificate in their hand can ask here whether its lab issued it. No account. */
export default async function VerifyPage() {
  if (!(await isMarketplaceHost())) notFound();
  const on = gemLabApiConfigured();
  return (
    <MarketShell stocked={await marketplaceCategories()} gem={GEM_FIELDS.blue}>
      <div className="mx-auto grid max-w-7xl gap-x-14 gap-y-10 px-4 pt-8 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:pt-12">
        <div className="min-w-0 max-w-xl">
          <h1 className={TITLE}>Verify a certificate</h1>
          <p className="mt-3 text-lg leading-relaxed text-paper-muted">Labs on GemLog issue their certificates in our system. Scan the QR on yours, and we ask the lab&apos;s own record.</p>
          {on ? (
            <VerifyForm />
          ) : (
            <p className="mt-8 rounded-2xl border border-paper-line p-5 text-[17px] leading-relaxed">
              <strong className="block">Opening soon</strong>
              Our first partner labs are getting ready. Until then, look a certificate up on its lab&apos;s own website.
            </p>
          )}
        </div>
        <aside className={`self-start rounded-2xl p-6 sm:p-8 ${LINER}`}>
          <h2 className={HEADING}>What the answer means</h2>
          <dl className="mt-5 space-y-4 leading-relaxed">
            <div>
              <dt className="font-bold">Certified by a GemLog partner lab</dt>
              <dd>The lab named there issued this certificate, and still stands by it.</dd>
            </div>
            <div>
              <dt className="font-bold">It is about the paper</dt>
              <dd>Always compare the weight, the size and the colour with the stone in front of you.</dd>
            </div>
            <div>
              <dt className="font-bold">A report from GRS, GIA or another lab?</dt>
              <dd>We can&apos;t confirm those here. Look the number up on that lab&apos;s own website.</dd>
            </div>
          </dl>
        </aside>
      </div>
    </MarketShell>
  );
}
