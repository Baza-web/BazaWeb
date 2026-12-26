import Link from "next/link";
import { notFound } from "next/navigation";
import { Papers } from "@/components/certification/Papers";
import { SubmitButton } from "@/components/SubmitButton";
import { askingPrice } from "@/lib/currency";
import { itemPriceRates } from "@/lib/itemPriceForm";
import { helpFor } from "@/lib/listingHelp";
import { findPiece, shopSession } from "@/lib/myShop";
import { deletePiece } from "../actions";
import { NotForYou } from "../NotForYou";
import { PieceForm } from "../PieceForm";

export const metadata = { title: "Change a piece" };

export default async function EditPiecePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await shopSession();
  if (!session) return <NotForYou />;
  const [item, rates] = await Promise.all([findPiece(session, (await params).id), itemPriceRates(session)]);
  if (!item) notFound();
  const help = await helpFor(session, { itemId: item.id });
  const { id, category, name, gemstoneType, caratWeight, cut, clarity, certification, metalType, metalPurity, grossWeightG, quantity, images, spinFiles, spinFull, publicShowPrice, onlineDescription, color, origin, treatment, dimensionsMm } = item;
  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Link href="/my-shop" className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline">
          Back to my shop
        </Link>
        <h1 className="page-title [overflow-wrap:anywhere]">{name}</h1>
        <Link href={`/listing-help/${id}`} className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline">
          Posts for Instagram and WhatsApp
        </Link>
      </div>
      <PieceForm
        rates={rates}
        help={help}
        piece={{ id, category, name, gemstoneType, caratWeight, cut, clarity, certification, metalType, metalPurity, grossWeightG, quantity, images, publicShowPrice, onlineDescription, color, origin, treatment, dimensionsMm, spin: spinFiles.length > 0 ? { files: spinFiles, full: spinFull } : null, sold: item.status === "SOLD", price: askingPrice(item, session.currency) }}
      />
      <Papers session={session} item={item} />
      <details className="card">
        <summary className="min-h-[44px] cursor-pointer py-2.5 text-sm font-medium text-red-700">Delete this piece</summary>
        <form action={deletePiece.bind(null, id)} className="space-y-3 pt-2">
          <p className="text-sm text-stone-600">It is gone for good. If you sold it, mark it as sold instead.</p>
          <SubmitButton className="btn-danger min-h-[44px]" pending="Deleting…">
            Yes, delete it
          </SubmitButton>
        </form>
      </details>
    </div>
  );
}
