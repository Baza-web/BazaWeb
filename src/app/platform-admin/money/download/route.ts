import { requireSession } from "@/lib/auth";
import { listFees, type Fee } from "@/lib/clientMoney";
import { EVERY, receiptNumber } from "@/lib/clientMoneyMath";
import { isPlatformSuperadmin } from "@/lib/platformAdmin";
import { buildExportSheet, timestampedFilename, xlsxResponse, type ExportColumn } from "@/lib/xlsxExport";

type Row = { fee: Fee; payment: Fee["payments"][number] };

const columns: ExportColumn<Row>[] = [
  { header: "Receipt", value: (r) => receiptNumber(r.payment.number), width: 12 },
  { header: "Arrived on", value: (r) => r.payment.receivedOn, format: "date", width: 14 },
  { header: "Client", value: (r) => r.fee.clientLabel, width: 30 },
  { header: "For", value: (r) => r.fee.what, width: 30 },
  { header: "How often", value: (r) => EVERY[r.fee.every], width: 14 },
  { header: "Currency", value: (r) => r.fee.currency, width: 10 },
  { header: "Amount", value: (r) => (r.payment.cancelledAt ? 0 : r.payment.amount), width: 14 },
  { header: "Pays from", value: (r) => r.payment.covered?.from, format: "date", width: 14 },
  { header: "Pays until", value: (r) => r.payment.covered?.to, format: "date", width: 14 },
  { header: "Paid by", value: (r) => r.payment.method, width: 16 },
  { header: "Note", value: (r) => (r.payment.cancelledAt ? `CANCELLED (was ${r.payment.amount}): ${r.payment.cancelReason}` : r.payment.note), width: 40 },
];

export async function GET() {
  let session;
  try {
    session = await requireSession();
  } catch {
    return new Response("Unauthenticated", { status: 401 });
  }
  if (!(await isPlatformSuperadmin(session))) return new Response("Forbidden", { status: 403 });

  const rows = (await listFees()).flatMap((fee) => fee.payments.map((payment) => ({ fee, payment }))).sort((a, b) => a.payment.number - b.payment.number);
  return xlsxResponse(await buildExportSheet("Money from clients", columns, rows, session.currency), timestampedFilename("money-from-clients"));
}
