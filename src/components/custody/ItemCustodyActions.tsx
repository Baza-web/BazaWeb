import Link from "next/link";
import type { ItemStatus } from "@prisma/client";
import { Scissors, ArrowUDownLeft, XCircle } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import type { SessionPayload } from "@/lib/auth";
import { canManageInventory, canViewCost, isCompanyWide } from "@/lib/rbac";
import { dayInputValue, formatCarats } from "@/lib/custodyLabels";
import { formatDate, formatMoney } from "@/lib/utils";
import { cancelRecutJob, markRecutFeePaid, receiveFromCutter, recordRecutFee, sendToCutter } from "@/app/(app)/inventory/recutting/actions";
import { ActionDisclosure, ConfirmButton, ConfirmNoteForm, FeeForm, ReceiveFromCutterForm, SendToCutterForm } from "./CustodyForms";
import { FeeStateBadge, JobStatusBadge } from "./MovementIcon";

type Item = {
  id: string;
  sku: string;
  status: ItemStatus;
  quantity: number;
  branchId: string;
  caratWeight: number | null;
  costPrice: number;
};

/**
 * What can be done with this stone right now, and its recutting record.
 * Buttons are a convenience — every action re-checks the role and the branch
 * on the server. Sending / receiving / cancelling: canManageInventory in the
 * item's branch. Anything about money (fee, cost): canViewCost.
 */
export async function ItemCustodyActions({ item, session }: { item: Item; session: SessionPayload }) {
  const canManage = canManageInventory(session.roles) && (isCompanyWide(session.roles) || item.branchId === session.branchId);
  const showCost = canViewCost(session.roles);

  const [jobs, cutters] = await Promise.all([
    db.recutJob.findMany({
      where: { itemId: item.id },
      include: { cutter: { select: { name: true } } },
      orderBy: { sentAt: "desc" },
      take: 20,
    }),
    canManage && item.status === "IN_STOCK"
      ? db.serviceParty.findMany({ where: { kind: "CUTTER", active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
  ]);
  const openJob = jobs.find((j) => j.status === "OUT");
  const today = dayInputValue();

  const actions: React.ReactNode[] = [];
  if (canManage && item.status === "IN_STOCK") {
    actions.push(
      <ActionDisclosure key="send-cutter" label="Send to cutter" icon={<Scissors size={16} aria-hidden="true" />}>
        {item.quantity !== 1 ? (
          <p className="text-sm text-stone-600">
            Sending to a cutter works one piece at a time — this stock number holds {item.quantity} pieces.
          </p>
        ) : cutters.length === 0 ? (
          <p className="text-sm text-stone-600">
            No cutters yet.{" "}
            <Link href="/inventory/directory" className="font-medium text-brand-700 underline">
              Add your first cutter
            </Link>{" "}
            and come back here.
          </p>
        ) : (
          <SendToCutterForm action={sendToCutter.bind(null, item.id)} cutters={cutters} defaultWeight={item.caratWeight} today={today} />
        )}
      </ActionDisclosure>,
    );
  }
  if (canManage && item.status === "WITH_CUTTER" && openJob) {
    actions.push(
      <ActionDisclosure key="receive-cutter" label={`Receive back from ${openJob.cutter.name}`} icon={<ArrowUDownLeft size={16} aria-hidden="true" />}>
        <ReceiveFromCutterForm
          action={receiveFromCutter.bind(null, openJob.id)}
          weightSent={openJob.weightSent}
          today={today}
          sentDay={dayInputValue(openJob.sentAt)}
          costBefore={showCost ? item.costPrice : null}
        />
      </ActionDisclosure>,
      <ActionDisclosure key="cancel-cutter" label={`Cancel ${openJob.jobNumber} — stone came back uncut`} icon={<XCircle size={16} aria-hidden="true" />} tone="danger">
        <ConfirmNoteForm
          action={cancelRecutJob.bind(null, openJob.id)}
          help="Use this when the cutter returns the stone without working on it. The stone goes back into stock exactly as it was — weight and cost unchanged."
          confirmMessage={`Cancel ${openJob.jobNumber}? ${item.sku} goes back into stock unchanged.`}
          submitLabel="Cancel job and return to stock"
        />
      </ActionDisclosure>,
    );
  }

  if (actions.length === 0 && jobs.length === 0) return null;

  return (
    <div className="mt-4 space-y-3 border-t border-stone-100 pt-4 print:hidden">
      {actions.length > 0 && <div className="space-y-2">{actions}</div>}

      {jobs.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium text-stone-500">Recutting record</h3>
          <ul className="space-y-2">
            {jobs.map((job) => (
              <li key={job.id} className="rounded-lg border border-stone-200 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-ink-900">
                    {job.jobNumber} · {job.cutter.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <JobStatusBadge status={job.status} outLabel="With cutter" />
                    {showCost && job.status === "RECEIVED" && <FeeStateBadge fee={job.fee} paid={job.feePaid} />}
                  </div>
                </div>
                <p className="mt-1 text-stone-600">
                  Sent {formatDate(job.sentAt)} at {formatCarats(job.weightSent)}
                  {job.status === "RECEIVED" && job.receivedAt && job.weightReceived !== null && (
                    <>
                      {" "}
                      · back {formatDate(job.receivedAt)} at {formatCarats(job.weightReceived)}
                      {job.weightLost !== null && job.weightLost > 0 && <> · lost {formatCarats(job.weightLost)}</>}
                      {job.weightLost !== null && job.weightLost < 0 && <> · {formatCarats(Math.abs(job.weightLost))} heavier</>}
                    </>
                  )}
                  {job.status === "CANCELLED" && job.cancelledAt && <> · cancelled {formatDate(job.cancelledAt)}</>}
                </p>
                {job.weightOverrideReason && <p className="text-stone-500">Weight above weight sent accepted: {job.weightOverrideReason}</p>}
                {showCost && job.fee !== null && job.fee > 0 && (
                  <p className="text-stone-600">
                    Fee {formatMoney(job.fee)}
                    {job.costBefore !== null && job.costAfter !== null && (
                      <>
                        {" "}
                        · cost {formatMoney(job.costBefore)} → {formatMoney(job.costAfter)}
                      </>
                    )}
                  </p>
                )}
                {showCost && job.status === "RECEIVED" && job.fee === null && (
                  <div className="mt-2">
                    <ActionDisclosure label="Enter the cutter's fee">
                      <FeeForm action={recordRecutFee.bind(null, job.id)} />
                    </ActionDisclosure>
                  </div>
                )}
                {showCost && job.fee !== null && job.fee > 0 && !job.feePaid && (
                  <div className="mt-2">
                    <ConfirmButton
                      action={markRecutFeePaid.bind(null, job.id)}
                      confirmMessage={`Mark the ${formatMoney(job.fee)} fee for ${job.jobNumber} as paid to ${job.cutter.name}?`}
                      label="Mark fee as paid"
                      pendingLabel="Saving…"
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
