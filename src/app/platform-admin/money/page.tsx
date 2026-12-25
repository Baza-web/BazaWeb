import Link from "next/link";
import { CaretDown, DownloadSimple } from "@/components/icons";
import { requireSessionOrRedirect } from "@/lib/auth";
import { clientName, listClients } from "@/lib/clientAccess";
import { listFees, summary, type Fee } from "@/lib/clientMoney";
import { firstBusiness, isPlatformSuperadmin } from "@/lib/platformAdmin";
import { NoAccess, PlatformFrame } from "../PlatformFrame";
import { Remind } from "./Remind";
import { price, showTotals, standing } from "./words";

export const metadata = { title: "Money from clients" };

const month = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

function Figure({ label, values, tone = "text-ink-900" }: { label: string; values: string[]; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className="text-stone-600">{label}</dt>
      <dd className={`text-right text-lg font-semibold tabular-nums ${tone}`}>
        {values.map((v) => (
          <span key={v} className="block">
            {v}
          </span>
        ))}
      </dd>
    </div>
  );
}

function FeeList({ fees, from }: { fees: Fee[]; from?: string }) {
  return (
    <ul className="divide-y divide-stone-100">
      {fees.map((f) => {
        const { label, tone } = standing(f);
        return (
          <li key={f.id} className="space-y-3 px-5 py-4">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <Link href={`/platform-admin/clients/${f.clientId}#pays`} className="inline-block font-medium text-brand-700 underline [overflow-wrap:anywhere]">
                  {f.clientLabel}
                </Link>
                <p className="text-sm text-stone-600 [overflow-wrap:anywhere]">
                  {f.what}, {price(f)}
                </p>
              </div>
              <span className={`badge ${tone}`}>{label}</span>
            </div>
            {from && <Remind fee={f} from={from} />}
          </li>
        );
      })}
    </ul>
  );
}

const Block = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
  <section className="card overflow-hidden !p-0" aria-labelledby={id}>
    <h2 id={id} className="section-title px-5 pt-5">
      {title}
    </h2>
    {children}
  </section>
);

export default async function MoneyPage() {
  const session = await requireSessionOrRedirect();
  if (!(await isPlatformSuperadmin(session))) return <NoAccess />;

  const [fees, clients, own] = await Promise.all([listFees(), listClients(), firstBusiness()]);
  const sums = summary(fees);
  const by = (...states: Fee["state"][]) => fees.filter((f) => states.includes(f.state));
  const [late, soon, fine, over] = [by("late"), by("soon"), by("ok"), by("paid", "ended")];
  const priced = new Set(fees.map((f) => f.clientId));
  const unpriced = clients.filter((c) => !priced.has(c.id) && c.businessId !== own?.id && (c.business ? c.business.active : true));

  return (
    <PlatformFrame title="Platform Admin: money">
      <div>
        <h1 className="page-title">Money from clients</h1>
        <p className="text-sm text-stone-600">What your clients pay you, who is late, and what has arrived. You write payments down here; nobody is charged and nobody is switched off by it.</p>
      </div>

      <dl className="card divide-y divide-stone-100 !py-2">
        <Figure label="Clients who pay" values={[String(sums.payingClients)]} />
        <Figure label="Agreed for each month" values={showTotals(sums.agreedPerMonth)} />
        <Figure label="Arrived this month" values={showTotals(sums.thisMonth)} />
        <Figure label="Late now" values={showTotals(sums.late)} tone={late.length ? "text-red-700" : undefined} />
      </dl>

      {fees.length === 0 && (
        <div className="card space-y-2">
          <h2 className="section-title">Write down your first price</h2>
          <p className="text-sm text-stone-600">
            Open a client in{" "}
            <Link href="/platform-admin/clients" className="font-medium text-brand-700 underline">
              Clients
            </Link>
            , go to <strong>What they pay</strong>, and write the price you agreed and the day the first payment is due.
          </p>
        </div>
      )}
      {late.length > 0 && (
        <Block id="late" title="Late">
          <FeeList fees={late} from={own?.name} />
        </Block>
      )}
      {soon.length > 0 && (
        <Block id="soon" title="Due in the next 7 days">
          <FeeList fees={soon} from={own?.name} />
        </Block>
      )}
      {fine.length > 0 && (
        <Block id="fine" title="Nothing due yet">
          <FeeList fees={fine} />
        </Block>
      )}
      {over.length > 0 && (
        <details className="group card overflow-hidden !p-0">
          <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-5 py-3 font-medium text-ink-900">
            Ended, or paid one time ({over.length})
            <CaretDown size={18} aria-hidden="true" className="shrink-0 text-stone-500 group-open:rotate-180" />
          </summary>
          <FeeList fees={over} />
        </details>
      )}

      {unpriced.length > 0 && (
        <details className="group card !py-3">
          <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 font-medium text-ink-900">
            Clients with no price written down ({unpriced.length})
            <CaretDown size={18} aria-hidden="true" className="shrink-0 text-stone-500 group-open:rotate-180" />
          </summary>
          <ul className="pt-2 text-sm">
            {unpriced.map((c) => (
              <li key={c.id}>
                <Link href={`/platform-admin/clients/${c.id}#pays`} className="inline-flex min-h-[44px] items-center text-brand-700 underline [overflow-wrap:anywhere]">
                  {clientName(c)}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      {sums.ever.length > 0 && (
        <section className="card space-y-4" aria-labelledby="months">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="months" className="section-title">
              What arrived, month by month
            </h2>
            <a href="/platform-admin/money/download" className="btn-secondary min-h-[44px]">
              <DownloadSimple size={16} aria-hidden="true" />
              Download for Excel
            </a>
          </div>
          <table className="table-base">
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col" className="!text-right">
                  Arrived
                </th>
              </tr>
            </thead>
            <tbody>
              {sums.byMonth.map((m) => (
                <tr key={m.first.toISOString()}>
                  <th scope="row" className="!text-sm !font-normal !normal-case !tracking-normal !text-ink-900">
                    {month.format(m.first)}
                  </th>
                  <td className="text-right tabular-nums">
                    {showTotals(m.totals).map((t) => (
                      <span key={t} className="block">
                        {t}
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="!text-sm !font-semibold !normal-case !tracking-normal !text-ink-900">Since the start</th>
                <td className="text-right font-semibold tabular-nums">
                  {showTotals(sums.ever).map((t) => (
                    <span key={t} className="block">
                      {t}
                    </span>
                  ))}
                </td>
              </tr>
            </tfoot>
          </table>
          <p className="text-sm text-stone-600">Different currencies are never added together. Cancelled payments don&apos;t count. This isn&apos;t in your shop&apos;s Accounting; add it there yourself if you want it in those books.</p>
        </section>
      )}
    </PlatformFrame>
  );
}
