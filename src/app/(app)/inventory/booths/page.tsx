import Link from "next/link";
import { CaretRight } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { branchScope, canManageInventory, canViewBooths, isCompanyWide } from "@/lib/rbac";
import { BoothForm } from "@/components/booths/BoothForm";
import { createBooth } from "./actions";
import { BoothBadge, boothDays, NO_ACCESS } from "./shared";

/** Show booths: the open ones first, and a form to open another. */
export default async function BoothsPage() {
  const session = await requireSessionOrRedirect();
  if (!canViewBooths(session.roles)) return NO_ACCESS;
  const canManage = canManageInventory(session.roles);

  const [booths, branches] = await Promise.all([
    db.booth.findMany({
      where: branchScope(session),
      include: { branch: { select: { name: true } }, stones: { select: { status: true } } },
      orderBy: [{ closedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
      take: 100,
    }),
    canManage
      ? db.branch.findMany({ where: isCompanyWide(session.roles) ? {} : { id: session.branchId ?? "" }, select: { id: true, name: true }, orderBy: [{ isMain: "desc" }, { name: "asc" }] })
      : Promise.resolve([]),
  ]);

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="page-title">Booths</h1>
        <p className="text-sm text-stone-600">Take stones to a gem or jewellery show, sell them there, and count them back in.</p>
      </div>

      {booths.length > 0 && (
        <ul className="space-y-3">
          {booths.map((b) => {
            const count = (status: string) => b.stones.filter((s) => s.status === status).length;
            return (
              <li key={b.id}>
                <Link href={`/inventory/booths/${b.id}`} className="card !p-4 flex items-center justify-between gap-3 transition-colors hover:border-brand-300">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink-900">{b.name}</span>
                      <BoothBadge closed={b.closedAt !== null} />
                    </p>
                    <p className="text-sm text-stone-600">{[b.place, boothDays(b), branches.length > 1 ? b.branch.name : null].filter(Boolean).join(" · ") || "No place or dates yet"}</p>
                    <p className="mt-1 text-sm text-ink-900">{b.closedAt ? `${count("SOLD")} sold, ${count("RETURNED")} brought back` : `${count("OUT")} at the booth, ${count("SOLD")} sold`}</p>
                  </div>
                  <CaretRight size={18} className="shrink-0 text-stone-500" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {canManage ? (
        <details className="card" open={booths.length === 0}>
          <summary className="flex min-h-[44px] cursor-pointer items-center text-base font-semibold text-ink-900">Open a booth</summary>
          <div className="pt-3">
            <BoothForm action={createBooth} branches={branches} />
          </div>
        </details>
      ) : (
        booths.length === 0 && <p className="card text-sm text-stone-600">No booths yet.</p>
      )}
    </div>
  );
}
