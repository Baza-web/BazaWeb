import Link from "next/link";
import { CaretDown } from "@/components/icons";
import { SupportForm } from "@/components/support/SupportForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { clientName, connections, listClients, unlistedAccounts } from "@/lib/clientAccess";
import { CLIENT_SYSTEMS, clientSystem, connectionState } from "@/lib/clientSystems";
import { hasOneLogin, oneLoginSystems } from "@/lib/oneLogin";
import { phoneCodeState } from "@/lib/phoneCode";
import { platformSuperadminAccount } from "@/lib/platformAdmin";
import { formatDateTime } from "@/lib/utils";
import { NoAccess, PlatformFrame } from "../PlatformFrame";
import { addClient, putOnList, saveOneLogin, saveOnlyListed } from "./actions";
import { ClientFields } from "./ClientFields";
import { ConnectionKey } from "./ConnectionKey";

export const metadata = { title: "Clients" };

const Chip = ({ label, on }: { label: string; on: boolean }) => (
  <span className={`badge ${on ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}>
    {label}: {on ? "on" : "off"}
  </span>
);

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const session = await requireSessionOrRedirect();
  const me = await platformSuperadminAccount(session);
  if (!me) return <NoAccess />;

  const q = String((await searchParams).q ?? "").trim().slice(0, 100);
  const [clients, unlisted, connected, everyone, phoneCode, oneLogin] = await Promise.all([
    listClients(q),
    unlistedAccounts(),
    connections(),
    listClients(),
    phoneCodeState(me),
    oneLoginSystems(session),
  ]);

  return (
    <PlatformFrame title="Platform Admin: clients">
      <div>
        <h1 className="page-title">Clients</h1>
        <p className="text-sm text-stone-600">Everyone who uses one of your systems, and which ones they may use. Open a client to switch a system on or off.</p>
      </div>

      {unlisted.length > 0 && (
        <section className="card space-y-3" aria-labelledby="unlisted">
          <h2 id="unlisted" className="section-title">
            Not on the list yet
          </h2>
          <p className="text-sm text-stone-600">Your systems asked about these accounts, and no client has them. Choose whose they are.</p>
          <ul className="divide-y divide-stone-100">
            {unlisted.map((a) => (
              <li key={a.id} className="space-y-2 py-3">
                <p className="text-sm font-medium text-ink-900 [overflow-wrap:anywhere]">
                  {a.accountName ?? a.account}
                  <span className="block text-xs font-normal text-stone-600">
                    {clientSystem(a.system)?.label ?? a.system}: {a.account}
                    {a.active ? "" : " (switched off)"}
                  </span>
                </p>
                <SupportForm action={putOnList.bind(null, a.id)} submit="Put on the list" pending="Saving…" secondary>
                  <label className="sr-only" htmlFor={`owner-${a.id}`}>
                    Client of {a.account}
                  </label>
                  <select className="input min-h-[44px]" id={`owner-${a.id}`} name="clientId" defaultValue="">
                    <option value="">A new client: {a.accountName ?? a.account}</option>
                    {everyone.map((c) => (
                      <option key={c.id} value={c.id}>
                        {clientName(c)}
                      </option>
                    ))}
                  </select>
                </SupportForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form role="search" className="flex gap-2">
        <label className="sr-only" htmlFor="client-search">
          Search clients
        </label>
        <input className="input min-h-[44px]" id="client-search" name="q" type="search" defaultValue={q} placeholder="Name, email or account" />
        <button type="submit" className="btn-secondary min-h-[44px]">
          Search
        </button>
      </form>

      <div className="card overflow-hidden !p-0">
        {clients.length === 0 ? (
          <p className="p-5 text-sm text-stone-600">{q ? `No client found for "${q}".` : "No clients yet."}</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {clients.map((c) => (
              <li key={c.id}>
                <Link href={`/platform-admin/clients/${c.id}`} className="block px-5 py-4 hover:bg-stone-50">
                  <span className="font-medium text-ink-900 [overflow-wrap:anywhere]">{clientName(c)}</span>
                  {c.contactName && <span className="block text-sm text-stone-600">{c.contactName}</span>}
                  <span className="mt-2 flex flex-wrap gap-2">
                    {c.business && <Chip label="GemLog OS" on={c.business.active} />}
                    {CLIENT_SYSTEMS.map((s) => {
                      const a = c.access.find((x) => x.system === s.key);
                      return a && <Chip key={s.key} label={s.label} on={a.active} />;
                    })}
                    {!c.business && c.access.length === 0 && <span className="text-sm text-stone-600">No system yet</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <details className="group card">
        <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 font-medium text-ink-900">
          Add a client
          <CaretDown size={18} aria-hidden="true" className="shrink-0 text-stone-500 group-open:rotate-180" />
        </summary>
        <div className="space-y-4 pt-4">
          <p className="text-sm text-stone-600">
            For a client of your other systems. A shop or trader for GemLog OS is created in{" "}
            <Link href="/platform-admin" className="font-medium text-brand-700 underline">
              Platform Admin
            </Link>{" "}
            and comes onto this list by itself.
          </p>
          <SupportForm action={addClient} submit="Add client" pending="Adding…">
            <ClientFields prefix="new" />
          </SupportForm>
        </div>
      </details>

      <section className="card space-y-3" aria-labelledby="connections">
        <h2 id="connections" className="section-title">
          Which systems obey this list
        </h2>
        <p className="text-sm text-stone-600">
          GemLog OS always does. Each other system does once it is connected. Until then, your tick for it is only a note and stops nobody.
        </p>
        {CLIENT_SYSTEMS.map((s) => {
          const connection = connected.get(s.key);
          const state = connectionState(connection);
          const when = connection?.lastUsedAt ? formatDateTime(connection.lastUsedAt) : "";
          return (
            <details key={s.key} className="group rounded-lg border border-stone-200">
              <summary className="flex min-h-[44px] cursor-pointer items-center gap-3 px-4 py-2 text-sm">
                <span className="flex-1 font-medium text-ink-900">{s.label}</span>
                <span className={state === "working" ? "text-green-700" : state === "none" ? "text-stone-600" : "text-amber-800"}>
                  {{ none: "Not connected yet", waiting: "Key made, hasn't asked yet", working: "Connected", silent: `Silent since ${when}` }[state]}
                </span>
                <CaretDown size={16} aria-hidden="true" className="shrink-0 text-stone-500 group-open:rotate-180" />
              </summary>
              <div className="space-y-4 border-t border-stone-100 p-4">
                {state === "working" && <p className="text-sm text-stone-600">Last asked: {when}</p>}
                <ConnectionKey system={s.key} label={s.label} exists={Boolean(connection)} />
                {connection && (
                  <SupportForm action={saveOnlyListed.bind(null, s.key)} submit="Save" pending="Saving…" done="Saved." secondary>
                    <label className="flex min-h-[44px] items-center gap-3 text-sm text-stone-700">
                      <input type="checkbox" name="onlyListed" defaultChecked={connection.onlyListed} className="h-5 w-5 shrink-0 rounded border-stone-300" />
                      <span>
                        Only let in clients on this list
                        {unlisted.some((a) => a.system === s.key) && (
                          <span className="block text-amber-800">{unlisted.filter((a) => a.system === s.key).length} not on the list yet would be locked out.</span>
                        )}
                      </span>
                    </label>
                  </SupportForm>
                )}
                {connection && hasOneLogin(s.key) && (
                  <SupportForm action={saveOneLogin.bind(null, s.key)} submit="Save one login" pending="Checking…" done="Saved." secondary>
                    <label className="flex min-h-[44px] items-center gap-3 text-sm text-stone-700">
                      <input type="checkbox" name="oneLogin" defaultChecked={oneLogin.has(s.key)} disabled={!phoneCode.on} className="h-5 w-5 shrink-0 rounded border-stone-300 disabled:opacity-60" />
                      <span>
                        One login for me
                        <span className="block text-stone-600">
                          Sign in from the SaaS Business menu opens {s.label} without its password. Only for {session.email}.
                          {connection.ownerLastAt && ` Last used: ${formatDateTime(connection.ownerLastAt)}.`}
                        </span>
                      </span>
                    </label>
                    {!phoneCode.on && (
                      <p className="text-sm text-amber-800">
                        First switch on your phone code in{" "}
                        <Link href="/account#phone-code" className="font-medium underline">
                          Your account
                        </Link>
                        .
                      </p>
                    )}
                  </SupportForm>
                )}
              </div>
            </details>
          );
        })}
      </section>
    </PlatformFrame>
  );
}
