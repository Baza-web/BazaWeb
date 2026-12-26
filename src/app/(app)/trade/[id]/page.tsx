import Link from "next/link";
import { photoAt } from "@/lib/shopifyStones";
import { notFound } from "next/navigation";
import { requireSessionOrRedirect } from "@/lib/auth";
import { getTradeStone, tradeAccess } from "@/lib/trade";
import { buildWhatsAppLink } from "@/lib/storefront";
import { formatMoney } from "@/lib/utils";
import { PRICE_ON_REQUEST } from "@/lib/itemVisibility";
import { GemflowMark } from "@/components/GemflowLogo";
import { ArrowLeft, WhatsappLogo } from "@/components/icons";
import { PublicCertificateList } from "@/components/certification/PublicCertificate";
import { SELLER_STATED, tradeGemDetailRows } from "@/lib/gemDetails";

export default async function TradeStonePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if ((await tradeAccess(session)) !== "ok") return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  // Private, sold, unapproved-seller and made-up ids all end here the same way.
  const stone = await getTradeStone(session, (await params).id);
  if (!stone) notFound();

  const whatsappLink = buildWhatsAppLink(stone.business.whatsappContactNumber, stone.name, stone.sku, "the trade room");
  const specs = [
    ["Gemstone", stone.gemstoneType],
    ["Carat weight", stone.caratWeight ? `${stone.caratWeight} ct` : null],
    ["Clarity", stone.clarity],
    ["Shape / cut", stone.cut],
    ...tradeGemDetailRows(stone).map((r) => [r.label, r.value]),
    ["Metal", [stone.metalType, stone.metalPurity].filter(Boolean).join(" ")],
    ["Certification", stone.certification],
    ["Item code", stone.sku],
  ].filter(([, value]) => value);

  return (
    <div className="max-w-4xl">
      <Link href="/trade" className="mb-3 inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
        <ArrowLeft size={14} aria-hidden="true" />
        Trade room
      </Link>
      <div className="grid gap-8 sm:grid-cols-2">
        <div className="space-y-2">
          <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-stone-100 text-stone-300">
            {stone.images[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoAt(stone.images[0], 1000)} alt={stone.name} className="h-full w-full object-cover" />
            ) : (
              <GemflowMark size={64} />
            )}
          </div>
          {stone.images.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {stone.images.slice(1, 5).map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={photoAt(src, 300)} alt="" className="aspect-square rounded-lg object-cover" />
              ))}
            </div>
          )}
        </div>
        <div>
          <p className="text-sm text-stone-600">{stone.business.name}</p>
          <h1 className="page-title [overflow-wrap:anywhere]">{stone.name}</h1>
          <p className="mt-2 text-xl font-semibold text-brand-700">
            {stone.price ? formatMoney(stone.price.amount, stone.price.currency) : PRICE_ON_REQUEST}
            {stone.price?.kind === "trade" && <span className="ml-2 text-sm font-medium text-stone-600">trade price</span>}
          </p>
          {stone.onlineDescription && <p className="mt-3 text-base text-stone-700">{stone.onlineDescription}</p>}
          <dl className="mt-4 divide-y divide-stone-100 border-y border-stone-100">
            {specs.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 py-2 text-sm">
                <dt className="text-stone-600">{label}</dt>
                <dd className="text-right font-medium text-ink-900 [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-sm text-stone-600">{SELLER_STATED}</p>
          <PublicCertificateList certificates={stone.certificates} />
          {whatsappLink ? (
            <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="btn-primary mt-5 inline-flex min-h-[44px] items-center gap-2">
              <WhatsappLogo size={18} aria-hidden="true" />
              Ask {stone.business.name}
            </a>
          ) : (
            <p className="mt-5 text-sm text-stone-600">{stone.business.name} hasn&apos;t added a WhatsApp number yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
