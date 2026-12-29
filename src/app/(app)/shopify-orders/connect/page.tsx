import Link from "next/link";
import { FieldError, FieldForm } from "@/components/FieldForm";
import { ArrowLeft } from "@/components/icons";
import { SupportForm } from "@/components/support/SupportForm";
import { requireSessionOrRedirect } from "@/lib/auth";
import { db } from "@/lib/db";
import { canConnectShopify } from "@/lib/rbac";
import { DAYS_BACK, linkOf, NEEDS } from "@/lib/shopifyOrders";
import { formatDate } from "@/lib/utils";
import { disconnect, saveConnection } from "../actions";

export const metadata = { title: "Connect your Shopify store" };
export const maxDuration = 120;

const HELP = "mt-1 text-sm leading-relaxed text-stone-600";
/** The day in Sri Lanka, as a date box wants it. */
const day = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

export default async function ConnectShopifyPage() {
  const session = await requireSessionOrRedirect();
  if (!canConnectShopify(session.roles)) return <p className="text-sm text-stone-600">You don&apos;t have access to this page.</p>;
  const [link, branches] = await Promise.all([linkOf(session.businessId), db.branch.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })]);
  const now = new Date();

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link href={link ? "/shopify-orders" : "/sales"} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          <ArrowLeft size={14} aria-hidden="true" />
          {link ? "Shopify orders" : "Sales"}
        </Link>
        <h1 className="page-title">Connect your Shopify store</h1>
        <p className={HELP}>
          {link
            ? `Connected to ${link.storeName}. Orders from ${formatDate(link.startAt)} on come in.`
            : "Orders from your Shopify store then come here by themselves, and you add each one to Sales with one button. We only read: nothing in your store is changed."}
        </p>
      </div>

      <section className="card space-y-3 text-sm leading-relaxed text-stone-700" aria-labelledby="steps">
        <h2 id="steps" className="section-title">1. Get the key in Shopify</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Sign in at <span className="font-medium text-ink-900">dev.shopify.com</span> with the account that owns the store, and press Create app. Name it &ldquo;GemLog OS&rdquo;.
          </li>
          <li>
            Under Access scopes write <span className="font-medium text-ink-900 [overflow-wrap:anywhere]">{NEEDS.join(",")}</span> and release the version.
          </li>
          <li id="names">
            In the app, open Settings, then Access requests, then Protected customer data access. Press Manage, choose customer data with name, phone and address, and save. Shopify gives buyers&apos; names from its Grow plan up. Without them everything else works, and you type the name.
          </li>
          <li>Install the app in your store.</li>
          <li>Open the app&apos;s Settings. There are the Client ID and the secret.</li>
        </ol>
        <p>Type the secret only in the box below. Don&apos;t send it to anybody, and don&apos;t put it in a chat or a picture.</p>
      </section>

      <section className="card" aria-labelledby="key">
        <h2 id="key" className="section-title">2. {link ? "Change the connection" : "Paste it here"}</h2>
        <FieldForm action={saveConnection} submit={link ? "Save" : "Connect"} pending="Asking Shopify…" className="mt-4 space-y-4" buttonClassName="btn-primary min-h-[44px]">
          <div>
            <label className="label" htmlFor="store">Shopify address of the store</label>
            <input id="store" name="store" className="input" defaultValue={link?.domain} placeholder="my-shop.myshopify.com" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="store-help store-problem" required />
            <p id="store-help" className={HELP}>In Shopify under Settings, then Domains. It ends in .myshopify.com.</p>
            <FieldError name="store" />
          </div>
          <div>
            <label className="label" htmlFor="clientId">Client ID</label>
            <input id="clientId" name="clientId" className="input" defaultValue={link?.clientId} autoComplete="off" spellCheck={false} aria-describedby="clientId-problem" required />
            <FieldError name="clientId" />
          </div>
          <div>
            <label className="label" htmlFor="clientSecret">Secret</label>
            <input id="clientSecret" name="clientSecret" type="password" className="input" autoComplete="new-password" placeholder={link ? "Saved. Leave empty to keep it" : undefined} aria-describedby="clientSecret-help clientSecret-problem" required={!link} />
            <p id="clientSecret-help" className={HELP}>We keep it encrypted and never show it again.</p>
            <FieldError name="clientSecret" />
          </div>
          <div>
            <label className="label" htmlFor="branchId">Which branch sells them?</label>
            <select id="branchId" name="branchId" className="input" defaultValue={link?.branchId ?? session.branchId ?? branches[0]?.id} aria-describedby="branchId-help branchId-problem">
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <p id="branchId-help" className={HELP}>Its staff see the orders. So do Owner, Admin and Accountant.</p>
            <FieldError name="branchId" />
          </div>
          <div>
            <label className="label" htmlFor="startDay">Orders from this day on</label>
            <input id="startDay" name="startDay" type="date" className="input" defaultValue={day(link?.startAt ?? now)} min={day(new Date(now.getTime() - DAYS_BACK * 86_400_000))} max={day(now)} aria-describedby="startDay-help startDay-problem" required />
            <p id="startDay-help" className={HELP}>Choose the first day that isn&apos;t in Sales yet, so that no order is counted twice. At most {DAYS_BACK} days back.</p>
            <FieldError name="startDay" />
          </div>
        </FieldForm>
      </section>

      {link && (
        <details className="card">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-ink-900">Disconnect the store</summary>
          <p className="mb-3 text-sm leading-relaxed text-stone-700">The key is deleted, and orders still waiting leave the list. Your invoices stay, and nothing changes in Shopify.</p>
          <SupportForm action={disconnect} submit="Disconnect" pending="Disconnecting…" secondary>
            {null}
          </SupportForm>
        </details>
      )}
    </div>
  );
}
