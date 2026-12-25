import Link from "next/link";
import { itemPriceRates } from "@/lib/itemPriceForm";
import { countPieces, pieceLimit, shopSession } from "@/lib/myShop";
import { PieceForm } from "../PieceForm";
import { NotForYou } from "../NotForYou";

export const metadata = { title: "Add a piece" };

export default async function NewPiecePage() {
  const session = await shopSession();
  if (!session) return <NotForYou />;
  const limit = pieceLimit(session);
  const [rates, count] = await Promise.all([itemPriceRates(session), countPieces()]);
  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Link href="/my-shop" className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 hover:underline">
          Back to my shop
        </Link>
        <h1 className="page-title">Add a piece</h1>
      </div>
      {limit !== null && count >= limit ? (
        <p className="card text-sm text-stone-700">
          Your free shop is full: {limit} pieces. Mark one as sold or delete one first, or{" "}
          <Link href="/help?product=gemlog-os" className="font-medium text-brand-700 underline">
            write to us
          </Link>{" "}
          to have more.
        </p>
      ) : (
        <PieceForm rates={rates} />
      )}
    </div>
  );
}
