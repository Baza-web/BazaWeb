import Link from "next/link";
import { notFound } from "next/navigation";
import { SupportForm } from "@/components/support/SupportForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { clientName, connections, getClient } from "@/lib/clientAccess";
import { CLIENT_SYSTEMS, connectionState } from "@/lib/clientSystems";
import { listFees } from "@/lib/clientMoney";
import { firstBusiness, isPlatformSuperadmin } from "@/lib/platformAdmin";
import { PLAN_DETAILS } from "@/lib/stripe";
import { TOOLS } from "@/lib/tools";
import { formatDateTime } from "@/lib/utils";
import { NoAccess, PlatformFrame } from "../../PlatformFrame";
import { FeeCard, NewFee } from "../../money/FeeForms";
import { deleteClient, editClient, saveClientAccess } from "../actions";
import { ClientFields } from "../ClientFields";

export const metadata = { title: "Client" };

const BOX = "h-5 w-5 shrink-0 rounded border-stone-300 disabled:opacity-60";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!(await isPlatformSuperadmin(session))) return <NoAccess />;

  const client = await getClient((await params).id);
  if (!client) notFound();
  const [connected, first, fees] = await Promise.all([connections(), firstBusiness(), listFees(client.id)]);
  const { business } = client;
  const own = business?.id === first?.id;

  return (
    <PlatformFrame title="Platform Admin: client">
      <div>
        <Link href="/platform-admin/clients" className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 underline">
          All clients
        </Link>
        <h1 className="page-title [overflow-wrap:anywhere]">{clientName(client)}</h1>
      </div>

      <section className="card space-y-4" aria-labelledby="systems">
        <h2 id="systems" className="section-title">
          What they may use
        </h2>
        <p className="text-sm text-stone-600">Take a tick away and nobody of this client can sign in to that system. Their records stay, and a tick lets them back in.</p>
        <SupportForm action={saveClientAccess.bind(null, client.id, Boolean(business))} submit="Save" pending="Saving…" done="Saved.">
          <ul className="divide-y divide-stone-100 border-y border-stone-100">
            <li className="py-3">
              {business ? (
                <label className="flex min-h-[44px] items-center gap-3">
                  {own && <input type="hidden" name="use:gemlog-os" value="on" />}
                  <input type="checkbox" name="use:gemlog-os" defaultChecked={business.active} disabled={own} className={BOX} />
                  <span>
                    <span className="block text-sm font-medium text-ink-900">GemLog OS</span>
                    <span className="block text-sm text-stone-600">
                      {own ? "Your own business. It is always on." : `${business.tools.length > 0 ? `Only ${TOOLS.filter((t) => business.tools.includes(t.key)).map((t) => t.name).join(", ")}. ` : ""}${PLAN_DETAILS[business.plan].label} plan${business.grantedFree ? ", free for life" : ""}. Works at once.`}
                    </span>
                  </span>
                </label>
              ) : (
                <p className="text-sm text-stone-600">
                  <span className="block font-medium text-ink-900">GemLog OS</span>
                  They have no business in it.
                </p>
              )}
            </li>
            {CLIENT_SYSTEMS.map((s) => {
              const access = client.access.find((a) => a.system === s.key);
              const works = ["working", "silent"].includes(connectionState(connected.get(s.key)));
              return (
                <li key={s.key} className="space-y-2 py-3">
                  <label className="flex min-h-[44px] items-center gap-3">
                    <input type="checkbox" name={`use:${s.key}`} defaultChecked={access?.active ?? false} className={BOX} />
                    <span>
                      <span className="block text-sm font-medium text-ink-900">{s.label}</span>
                      <span className="block text-sm text-stone-600">
                        {works ? "Works within 5 minutes." : "Not connected yet: this tick is only a note."}
                        {access?.changedAt && ` Changed ${formatDateTime(access.changedAt)}.`}
                      </span>
                    </span>
                  </label>
                  <div className="sm:pl-8">
                    <label className="label" htmlFor={`account-${s.key}`}>
                      Their account in {s.label}
                    </label>
                    <input className="input" id={`account-${s.key}`} name={`account:${s.key}`} defaultValue={access?.account ?? ""} aria-describedby={`hint-${s.key}`} autoComplete="off" autoCapitalize="none" spellCheck={false} />
                    <p id={`hint-${s.key}`} className="mt-1 text-xs text-stone-600">
                      {s.accountHint}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </SupportForm>
      </section>

      {!own && (
        <section id="pays" className="card scroll-mt-4 space-y-4" aria-labelledby="pays-title">
          <h2 id="pays-title" className="section-title">
            What they pay
          </h2>
          <p className="text-sm text-stone-600">
            The price you agreed and what has arrived. It charges nobody.{" "}
            <Link href="/platform-admin/money" className="font-medium text-brand-700 underline">
              See everyone
            </Link>
          </p>
          {fees.map((f) => (
            <FeeCard key={f.id} fee={f} from={first?.name ?? session.businessName} />
          ))}
          <NewFee clientId={client.id} first={fees.length === 0} />
        </section>
      )}

      <section className="card space-y-4" aria-labelledby="details">
        <h2 id="details" className="section-title">
          Details
        </h2>
        {business && (
          <p className="text-sm text-stone-600">
            The name and plan of their GemLog OS business are changed in{" "}
            <Link href="/platform-admin" className="font-medium text-brand-700 underline">
              Platform Admin
            </Link>
            .
          </p>
        )}
        <SupportForm action={editClient.bind(null, client.id)} submit="Save details" pending="Saving…" done="Saved." secondary>
          <ClientFields prefix="edit" client={client} lockedName={business?.name} />
        </SupportForm>
      </section>

      {!business && client.access.length === 0 && fees.length === 0 && (
        <SupportForm action={deleteClient.bind(null, client.id)} submit="Remove from the list" pending="Removing…" secondary>
          <p className="text-sm text-stone-600">This client has no system. You can take them off the list.</p>
        </SupportForm>
      )}
    </PlatformFrame>
  );
}
