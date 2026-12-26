import { ShieldCheck, Star } from "@/components/icons";
import { CHECK_LIMIT, checksForBuyers, ratingWords, returnWords, STAR_WORDS, starFill, type Rating, type ReturnRules } from "@/lib/marketTrustRules";
import type { PublicReview } from "@/lib/marketTrust";
import { formatDate } from "@/lib/utils";

/** Five stars, the last one filled only as far as the rating goes. Always next to the same thing in words. */
export function Stars({ of, size = 18 }: { of: number; size?: number }) {
  return (
    <span className="inline-flex shrink-0 gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className="relative">
          <Star size={size} />
          <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${starFill(of, n)}%` }}>
            <Star size={size} weight="fill" className="max-w-none" />
          </span>
        </span>
      ))}
    </span>
  );
}

export const RatingLine = ({ rating, none = "No reviews yet" }: { rating: Rating | null; none?: string }) =>
  rating ? (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <Stars of={rating.average} size={16} />
      {ratingWords(rating)}
    </span>
  ) : (
    <span>{none}</span>
  );

/** The badge with exactly what was checked under it. Nothing at all for a shop that isn't checked. */
export function CheckedSeller({ checks }: { checks: readonly string[] }) {
  const seen = checksForBuyers(checks);
  if (seen.length === 0) return null;
  return (
    <details className="group">
      <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center gap-1.5 font-bold underline decoration-dotted underline-offset-4 [&::-webkit-details-marker]:hidden">
        <ShieldCheck size={20} weight="fill" aria-hidden="true" />
        Checked seller
      </summary>
      <ul className="mb-2 list-disc space-y-1 pl-5 text-[15px] leading-relaxed">
        {seen.map((words) => (
          <li key={words}>{words}</li>
        ))}
        <li>{CHECK_LIMIT}</li>
      </ul>
    </details>
  );
}

export function ReturnPromise({ rules, muted }: { rules: ReturnRules; muted: string }) {
  return (
    <>
      <p className="leading-relaxed">{returnWords(rules)}</p>
      {rules.returnNote && <p className="mt-2 whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{rules.returnNote}</p>}
      {rules.returnDays !== null && <p className={`mt-2 text-[15px] leading-relaxed ${muted}`}>This is the shop&apos;s promise. If the piece isn&apos;t what the shop described, tell the shop and tell us, whatever is written here.</p>}
    </>
  );
}

/** What buyers said. Their country and the piece, never their name. */
export function ReviewList({ reviews, shopName, muted }: { reviews: PublicReview[]; shopName: string; muted: string }) {
  return (
    <ul className="divide-y divide-paper-line">
      {reviews.map((r) => (
        <li key={r.id} className="py-5">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Stars of={r.stars} />
            <strong>
              {STAR_WORDS[r.stars]}
              <span className="sr-only">, {r.stars} of 5</span>
            </strong>
          </p>
          {r.body && <p className="mt-2 max-w-3xl whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{r.body}</p>}
          <p className={`mt-2 text-[15px] [overflow-wrap:anywhere] ${muted}`}>
            A buyer from {r.order.buyerCountry}, {formatDate(r.createdAt)}. Bought: {r.order.itemName}
          </p>
          {r.answer && (
            <div className="mt-3 max-w-3xl border-l-4 border-paper-blue pl-4">
              <p className="text-[15px] font-bold [overflow-wrap:anywhere]">{shopName} answered</p>
              <p className="mt-1 whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">{r.answer}</p>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
