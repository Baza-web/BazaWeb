import Link from "next/link";
import { ArrowLeft } from "@/components/icons";
import { SubmitButton } from "@/components/SubmitButton";
import { requireSessionOrRedirect } from "@/lib/auth";
import { canRunShop } from "@/lib/myShop";
import { canManageBrands } from "@/lib/rbac";
import { INVITE_DAYS, shopLogins } from "@/lib/shopInvites";
import { formatDate } from "@/lib/utils";
import { LinkButtons } from "./LinkButtons";
import { dropLink, endLogin, linksForAll, newLink } from "./actions";

export const metadata = { title: "Shop logins", referrer: "no-referrer" };

/** Who runs which of the business's shops, and the links that let somebody start. */
export default async function ShopLoginsPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!canRunShop(session) || !canManageBrands(session.roles)) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const [shops, { message }] = await Promise.all([shopLogins(session.businessId), searchParams]);
  const without = shops.filter((s) => s.keepers.length === 0 && !s.invite).length;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/inventory/marketplace" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <ArrowLeft size={14} aria-hidden="true" />
          Marketplace
        </Link>
        <h1 className="page-title">Shop logins</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-stone-600">
          Let somebody else run one of your shops. You send them a link, and they choose their own password when they open it. They see only that shop: its pieces and its orders, not your customers, your costs or your other shops.
        </p>
      </div>
      {message && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{message.slice(0, 300)}</p>}

      {shops.length === 0 && (
        <p className="card text-sm text-stone-700">
          You have no brand shops yet. <Link href="/inventory/marketplace/brands" className="font-medium text-brand-700 underline">Open one first</Link>.
        </p>
      )}
      {without > 0 && (
        <form action={linksForAll} className="card">
          <p className="text-sm text-stone-700">{without === 1 ? "One shop has" : `${without} shops have`} no login and no link yet.</p>
          <SubmitButton pending="Making links…" className="btn-primary mt-3 min-h-[48px] w-full px-6 sm:w-auto">
            {without === 1 ? "Make its link" : `Make ${without} links`}
          </SubmitButton>
        </form>
      )}

      <ul className="space-y-4">
        {shops.map((s) => (
          <li key={s.brandId} className="card space-y-3">
            <h2 className="text-base font-semibold text-ink-900 [overflow-wrap:anywhere]">{s.name}</h2>
            {s.keepers.map((k) => (
              <div key={k.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                <p className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="font-medium text-ink-900">{k.name}</span> <span className="text-stone-600">signs in with {k.email}</span>
                </p>
                <details>
                  <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-medium text-red-700 underline">Take the login away</summary>
                  <form action={endLogin.bind(null, k.id)} className="mt-1">
                    <SubmitButton pending="One moment…" className="btn-danger min-h-[44px]">Yes, {k.name} can&apos;t sign in any more</SubmitButton>
                  </form>
                </details>
              </div>
            ))}
            {s.invite ? (
              <>
                <p className="text-sm text-stone-600">This link works once, until {formatDate(s.invite.expiresAt)}. Whoever opens it gets the shop, so send it only to the right person.</p>
                <p className="select-all rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-800 [overflow-wrap:anywhere]">{s.invite.link}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <LinkButtons link={s.invite.link} shop={s.name} message={`Your shop “${s.name}” on GemLog Marketplace is ready. Open this link, choose your own password and start adding pieces. It works once, for ${INVITE_DAYS} days: ${s.invite.link}`} />
                  <form action={dropLink.bind(null, s.brandId)}>
                    <SubmitButton pending="One moment…" className="inline-flex min-h-[44px] items-center px-2 text-sm font-medium text-stone-700 underline">Cancel this link</SubmitButton>
                  </form>
                </div>
              </>
            ) : (
              <form action={newLink.bind(null, s.brandId)}>
                {s.keepers.length === 0 && <p className="mb-2 text-sm text-stone-600">Nobody but you runs this shop.</p>}
                <SubmitButton pending="Making a link…" className="btn-secondary min-h-[44px]">{s.keepers.length > 0 ? "New link: another person, or a forgotten password" : "Make a link"}</SubmitButton>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
