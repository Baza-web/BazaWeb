import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/PrintButton";
import { requireSessionOrRedirect } from "@/lib/auth";
import { getReceipt } from "@/lib/clientMoney";
import { receiptNumber, showDay, whatsappDigits } from "@/lib/clientMoneyMath";
import { firstBusiness, isPlatformSuperadmin } from "@/lib/platformAdmin";
import { formatMoney } from "@/lib/utils";
import { NoAccess, PlatformFrame } from "../../../PlatformFrame";

export const metadata = { title: "Receipt" };

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSessionOrRedirect();
  if (!(await isPlatformSuperadmin(session))) return <NoAccess />;
  const found = await getReceipt((await params).id);
  if (!found) notFound();
  const { fee, payment } = found;
  const own = await firstBusiness();
  const from = own?.name ?? session.businessName;
  const number = receiptNumber(payment.number);
  const amount = formatMoney(payment.amount, fee.currency);
  const time = payment.covered && `${showDay(payment.covered.from)} to ${showDay(payment.covered.to)}`;
  const phone = whatsappDigits(fee.client.phone);
  const words = `Thank you${fee.client.contactName ? `, ${fee.client.contactName}` : ""}! ${from} received ${amount} on ${showDay(payment.receivedOn)} for ${fee.what}${time ? ` (${time})` : ""}. Receipt ${number}.`;

  return (
    <PlatformFrame title="Platform Admin: receipt">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/platform-admin/clients/${fee.clientId}#pays`} className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-700 underline">
          Back to {fee.clientLabel}
        </Link>
        {!payment.cancelledAt && (
          <div className="flex flex-wrap gap-2">
            {phone && (
              <a href={`https://wa.me/${phone}?text=${encodeURIComponent(words)}`} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-[44px]">
                Thank them on WhatsApp
              </a>
            )}
            <PrintButton label="Print or save as PDF" />
          </div>
        )}
      </div>

      <article className="card space-y-8 !p-6 sm:!p-10 print:border-0 print:!p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 space-y-3">
            {own?.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={own.logoUrl} alt="" className="max-h-16 max-w-[200px] object-contain" />
            )}
            <p className="font-semibold text-ink-900 [overflow-wrap:anywhere]">{from}</p>
          </div>
          <div className="sm:text-right">
            <h1 className="page-title">Receipt</h1>
            <p className="text-sm text-stone-700">{number}</p>
          </div>
        </header>
        {payment.cancelledAt && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 font-medium text-red-700">
            Cancelled on {showDay(payment.cancelledAt)}. This is not a valid receipt.
          </p>
        )}
        <dl className="grid gap-x-8 gap-y-4 text-ink-900 sm:grid-cols-[10rem_1fr]">
          {[
            ["Received from", fee.clientLabel],
            ["On", showDay(payment.receivedOn)],
            ["For", fee.what],
            ...(time ? [["Time paid for", time]] : []),
            ["Paid by", payment.method],
          ].map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-sm text-stone-600">{label}</dt>
              <dd className="-mt-3 [overflow-wrap:anywhere] sm:mt-0">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="flex flex-wrap items-baseline justify-between gap-2 border-t border-stone-300 pt-4 text-ink-900">
          <span className="font-medium">Amount received</span>
          <span className="text-2xl font-semibold tabular-nums">{amount}</span>
        </p>
        <p className="text-sm text-stone-600">Thank you.</p>
      </article>
    </PlatformFrame>
  );
}
