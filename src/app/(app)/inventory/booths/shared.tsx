import Link from "next/link";
import { notFound } from "next/navigation";
import { CaretLeft } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import type { ActiveSession } from "@/lib/auth";
import { branchScope } from "@/lib/rbac";
import { formatCarats } from "@/lib/custodyLabels";
import { formatDate } from "@/lib/utils";

export const NO_ACCESS = <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;

/** The booth, for someone who works in its branch or company-wide; anything else reads as not found. */
export async function boothOr404(session: ActiveSession, id: string) {
  const booth = await db.booth.findFirst({ where: { id, ...branchScope(session) }, include: { branch: { select: { name: true } } } });
  if (!booth) notFound();
  return booth;
}

export function boothDays(booth: { startsOn: Date | null; endsOn: Date | null }): string | null {
  if (booth.startsOn && booth.endsOn) return `${formatDate(booth.startsOn)} to ${formatDate(booth.endsOn)}`;
  if (booth.startsOn) return `From ${formatDate(booth.startsOn)}`;
  return booth.endsOn ? `Until ${formatDate(booth.endsOn)}` : null;
}

export const STONE_LINE_SELECT = { id: true, sku: true, name: true, gemstoneType: true, caratWeight: true, quantity: true, color: true, origin: true } as const;

/** "2.05 ct · Royal blue · Sri Lanka": enough to tell two stones apart on a phone. */
export function stoneLine(item: { caratWeight: number | null; quantity: number; color: string | null; origin: string | null }): string {
  return [item.caratWeight ? formatCarats(item.caratWeight) : null, item.color, item.origin, item.quantity > 1 ? `${item.quantity} pieces` : null].filter(Boolean).join(" · ");
}

export function BackToBooth({ id, name }: { id: string; name: string }) {
  return (
    <Link href={`/inventory/booths/${id}`} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
      <CaretLeft size={15} aria-hidden="true" />
      {name}
    </Link>
  );
}

export function BoothBadge({ closed }: { closed: boolean }) {
  return <span className={`badge ${closed ? "bg-stone-200 text-stone-700" : "bg-emerald-100 text-emerald-800"}`}>{closed ? "Closed" : "Open"}</span>;
}
