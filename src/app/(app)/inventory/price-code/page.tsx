import Link from "next/link";
import { Tag, CheckCircle, MinusCircle, Info } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManagePriceCode } from "@/lib/rbac";
import { formatMoney } from "@/lib/utils";
import { encodePriceCode } from "@/lib/priceCode";
import { PriceCodeForm, PriceCodeKey } from "@/components/custody/PriceCodeForm";
import { removePriceCodeWord, savePriceCodeWord } from "./actions";

const EXAMPLE_AMOUNT = 250000;

/**
 * The business's price code word. Owner and Admin only: whoever knows the
 * word can read every coded cost, so the word is never sent to anyone else's
 * browser — other roles only ever receive the already-coded letters.
 */
export default async function PriceCodePage() {
  const session = await requireSessionOrRedirect();
  if (!canManagePriceCode(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const business = await db.business.findUnique({ where: { id: session.businessId }, select: { priceCodeWord: true } });
  const word = business?.priceCodeWord ?? null;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">Price code</h1>
          <p className="text-sm text-stone-500">Write a stone&apos;s cost on its tag in letters only your team can read.</p>
        </div>
        <Link href="/inventory" className="btn-secondary">
          All inventory
        </Link>
      </div>

      <section className="card space-y-3" aria-labelledby="pc-status">
        <h2 id="pc-status" className="section-title flex items-center gap-2">
          <Tag size={18} aria-hidden="true" />
          Your price code
        </h2>
        {word ? (
          <>
            <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-800">
              <CheckCircle size={16} weight="bold" aria-hidden="true" />
              On — the coded cost shows on every item.
            </p>
            <p className="text-sm text-stone-600">
              Code word: <span className="font-mono text-base font-semibold tracking-widest text-ink-900">{word}</span>
            </p>
            <PriceCodeKey word={word} />
            <p className="text-sm text-stone-600">
              Example: a cost of {formatMoney(EXAMPLE_AMOUNT, session.currency)} is written as{" "}
              <span className="font-mono font-semibold text-ink-900">{encodePriceCode(EXAMPLE_AMOUNT, word)}</span>. Cents are left out — the cost
              is rounded to the nearest whole amount.
            </p>
          </>
        ) : (
          <>
            <p className="flex items-center gap-1.5 text-sm font-medium text-stone-700">
              <MinusCircle size={16} weight="bold" aria-hidden="true" />
              Not set — no coded cost is shown on any item.
            </p>
            <p className="text-sm text-stone-600">
              Choose a word of ten different letters below. Each letter then stands for a digit: the first letter is 1, the second is 2, and so on
              up to the ninth letter for 9; the tenth letter is 0. Once it is saved, every item shows its cost written in those letters, ready to
              copy onto a tag or packet.
            </p>
          </>
        )}
      </section>

      <section className="card space-y-3" aria-labelledby="pc-set">
        <h2 id="pc-set" className="section-title">
          {word ? "Change the code word" : "Set a code word"}
        </h2>
        <PriceCodeForm action={savePriceCodeWord} removeAction={removePriceCodeWord} currentWord={word} exampleLabel={formatMoney(EXAMPLE_AMOUNT, session.currency)} />
      </section>

      <section className="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-600">
        <Info size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div className="space-y-1">
          <p>
            <span className="font-medium text-ink-900">Who sees what.</span> Everyone who can open an item sees its coded cost. Only the Owner and
            Admins can see or change the word on this page.
          </p>
          <p>
            Anyone who learns the word can work out the cost from the code, so share it only with the people who should be able to read your tags.
            For a stone you hold on consignment, the code is the price agreed with its owner.
          </p>
        </div>
      </section>
    </div>
  );
}
