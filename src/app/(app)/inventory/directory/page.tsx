import Link from "next/link";
import type { ServicePartyKind } from "@prisma/client";
import { Scissors, Flask, Phone, CheckCircle, MinusCircle } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canManageInventory } from "@/lib/rbac";
import { ActionDisclosure, ServicePartyForm } from "@/components/custody/CustodyForms";
import { saveServiceParty } from "./actions";

const KIND_COPY: Record<ServicePartyKind, { tab: string; one: string; emptyTitle: string; emptyBody: string }> = {
  CUTTER: {
    tab: "Cutters",
    one: "cutter",
    emptyTitle: "No cutters yet",
    emptyBody: "Add the cutters you send stones to. They then appear in the “Send to cutter” list on every stone.",
  },
  LAB: {
    tab: "Labs",
    one: "lab",
    emptyTitle: "No labs yet",
    emptyBody: "Add the outside labs you send stones to for certificates. They then appear in the “Send to lab” list on every stone.",
  },
};

/** Directory of the outside people stones are handed to. Managing it is part of managing inventory. */
export default async function DirectoryPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canManageInventory(session.roles)) {
    return <p className="text-sm text-stone-500">You don&apos;t have access to this page.</p>;
  }
  const { kind: kindParam } = await searchParams;
  const kind: ServicePartyKind = kindParam === "lab" ? "LAB" : "CUTTER";
  const copy = KIND_COPY[kind];

  const [parties, openJobs] = await Promise.all([
    db.serviceParty.findMany({ where: { kind }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    kind === "CUTTER"
      ? db.recutJob.groupBy({ by: ["cutterId"], where: { status: "OUT" }, _count: { _all: true } }).then((g) => g.map((r) => [r.cutterId, r._count._all] as const))
      : db.labTrip.groupBy({ by: ["labId"], where: { status: "OUT" }, _count: { _all: true } }).then((g) => g.map((r) => [r.labId, r._count._all] as const)),
  ]);
  const outByParty = new Map(openJobs);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">Cutters &amp; labs</h1>
          <p className="text-sm text-stone-500">The people outside the shop you hand stones to.</p>
        </div>
        <Link href={kind === "LAB" ? "/inventory/lab-trips" : "/inventory/recutting"} className="btn-secondary">
          {kind === "LAB" ? "Lab trips" : "Recutting jobs"}
        </Link>
      </div>

      <nav aria-label="Directory" className="flex gap-1">
        {(["CUTTER", "LAB"] as const).map((k) => {
          const active = k === kind;
          const Glyph = k === "CUTTER" ? Scissors : Flask;
          return (
            <Link
              key={k}
              href={`/inventory/directory${k === "LAB" ? "?kind=lab" : ""}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
                active ? "border-brand-600 bg-brand-600 text-white" : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
              }`}
            >
              <Glyph size={16} aria-hidden="true" />
              {KIND_COPY[k].tab}
            </Link>
          );
        })}
      </nav>

      <section className="card" aria-labelledby="add-party">
        <h2 id="add-party" className="mb-3 text-sm font-medium">
          Add a {copy.one}
        </h2>
        <ServicePartyForm action={saveServiceParty} kind={kind} />
      </section>

      {parties.length === 0 ? (
        <div className="card text-center">
          <p className="font-medium text-ink-900">{copy.emptyTitle}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-stone-600">{copy.emptyBody}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {parties.map((p) => {
            const out = outByParty.get(p.id) ?? 0;
            return (
              <li key={p.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-900">{p.name}</p>
                    {p.phone && (
                      <p className="mt-0.5 flex items-center gap-1.5 text-sm text-stone-600">
                        <Phone size={14} aria-hidden="true" />
                        <a href={`tel:${p.phone}`} className="hover:underline">
                          {p.phone}
                        </a>
                      </p>
                    )}
                    {p.notes && <p className="mt-0.5 text-sm text-stone-500">{p.notes}</p>}
                    {out > 0 && (
                      <p className="mt-1 text-sm text-stone-600">
                        Holding {out} {out === 1 ? "stone" : "stones"} now
                      </p>
                    )}
                  </div>
                  {p.active ? (
                    <span className="badge bg-emerald-100 text-emerald-800">
                      <CheckCircle size={13} weight="bold" aria-hidden="true" />
                      Active
                    </span>
                  ) : (
                    <span className="badge bg-stone-100 text-stone-700">
                      <MinusCircle size={13} weight="bold" aria-hidden="true" />
                      Not in use
                    </span>
                  )}
                </div>
                <div className="mt-3">
                  <ActionDisclosure label={`Edit ${p.name}`}>
                    <ServicePartyForm action={saveServiceParty} kind={kind} party={{ id: p.id, name: p.name, phone: p.phone, notes: p.notes, active: p.active }} />
                  </ActionDisclosure>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
