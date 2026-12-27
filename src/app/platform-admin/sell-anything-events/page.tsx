import Link from "next/link";
import { db } from "@/lib/db";
import { requireSessionOrRedirect } from "@/lib/auth";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { formatDateTime } from "@/lib/utils";
import { ArrowLeft, ShieldCheck } from "@/components/icons";

export const dynamic = "force-dynamic";

const statusStyles: Record<string, string> = {
  RECEIVED: "bg-blue-50 text-blue-700",
  VALIDATED: "bg-amber-50 text-amber-700",
  REJECTED: "bg-red-50 text-red-700",
  PROCESSED: "bg-green-50 text-green-700",
};

export default async function SellAnythingEventsPage() {
  const session = await requireSessionOrRedirect();
  if (!isPlatformSuperadmin(session.email)) {
    return <div className="flex min-h-screen items-center justify-center bg-ink-950 px-4"><p className="text-sm text-ink-300">You don&apos;t have access to this page.</p></div>;
  }

  const [businesses, events, grouped] = await Promise.all([
    db.business.findMany({ where: { sellAnythingEvents: { some: {} } }, select: { id: true, name: true, slug: true } }),
    db.sellAnythingEventInbox.findMany({
      orderBy: { receivedAt: "desc" },
      take: 100,
      include: { business: { select: { name: true, slug: true } } },
    }),
    db.sellAnythingEventInbox.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const counts = Object.fromEntries(grouped.map((item) => [item.status, item._count._all]));
  const total = grouped.reduce((sum, item) => sum + item._count._all, 0);

  return <div className="min-h-screen bg-stone-50">
    <div className="flex items-center justify-between gap-3 bg-ink-950 px-4 py-3 text-white sm:px-8">
      <div className="flex items-center gap-2"><ShieldCheck size={20} className="text-amber-400" /><span className="text-sm font-semibold tracking-wide">Platform Admin — Sell Anything event inbox</span></div>
      <div className="flex gap-3"><Link href="/platform-admin/sell-anything-mapping" className="text-sm text-ink-200 underline">Business mapping</Link><Link href="/platform-admin" className="flex items-center gap-1.5 text-sm text-ink-300 hover:text-white"><ArrowLeft size={16}/> Platform admin</Link></div>
    </div>
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-8">
      <div><h1 className="page-title">Sell Anything event inbox</h1><p className="text-sm text-stone-500">Signed marketplace events received by Baza ERP. This screen is read-only; no accounting journals are created in Phase 2M.</p></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="card"><p className="text-xs text-stone-500">Total receipts</p><p className="mt-2 text-2xl font-semibold">{total}</p></div>
        {(["RECEIVED", "VALIDATED", "REJECTED", "PROCESSED"] as const).map((status) => <div className="card" key={status}><p className="text-xs text-stone-500">{status}</p><p className="mt-2 text-2xl font-semibold">{counts[status] ?? 0}</p></div>)}
      </div>
      <section className="card space-y-4">
        <div><h2 className="section-title">Businesses receiving events</h2><p className="text-xs text-stone-500">Only businesses with at least one recorded Sell Anything receipt appear here.</p></div>
        {businesses.length ? <div className="space-y-2">{businesses.map((business) => <div key={business.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 px-3 py-2"><span className="text-sm font-medium">{business.name}</span><code className="text-xs text-stone-500">{business.slug}</code></div>)}</div> : <p className="text-sm text-stone-400">No events have been received yet.</p>}
      </section>
      <section className="card space-y-4">
        <div><h2 className="section-title">Latest 100 event receipts</h2><p className="text-xs text-stone-500">Duplicate deliveries do not create additional rows. Payloads and personal data are not displayed.</p></div>
        {events.length ? <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-xs">
          <thead><tr className="border-b border-stone-200 text-stone-500"><th className="px-2 py-3">Received</th><th className="px-2 py-3">Business</th><th className="px-2 py-3">Event</th><th className="px-2 py-3">Reference</th><th className="px-2 py-3">Amount</th><th className="px-2 py-3">Status</th><th className="px-2 py-3">Event ID</th></tr></thead>
          <tbody>{events.map((event) => <tr key={event.id} className="border-b border-stone-100"><td className="px-2 py-3 whitespace-nowrap">{formatDateTime(event.receivedAt)}</td><td className="px-2 py-3">{event.business.name}</td><td className="px-2 py-3">{event.eventType}</td><td className="px-2 py-3">{event.sourceReference}</td><td className="px-2 py-3 whitespace-nowrap">{event.currency} {(event.amountMinor / 100).toLocaleString("en-LK", { minimumFractionDigits: 2 })}</td><td className="px-2 py-3"><span className={`rounded-full px-2 py-1 font-semibold ${statusStyles[event.status] ?? "bg-stone-100 text-stone-600"}`}>{event.status}</span></td><td className="px-2 py-3 font-mono">{event.eventId}</td></tr>)}</tbody>
        </table></div> : <p className="text-sm text-stone-400">Inbox is empty. The signed endpoint is ready once the migration and mapping configuration are activated.</p>}
      </section>
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900"><b>Safety status:</b> journal posting, event processing and automatic retries are disabled. Receipts are stored for audit and idempotency only.</div>
    </main>
  </div>;
}
