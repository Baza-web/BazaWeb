import Link from "next/link";
import type { ItemStatus } from "@prisma/client";
import { Scissors, ArrowUDownLeft, XCircle, Flask } from "@phosphor-icons/react/ssr";
import { db } from "@/lib/db";
import type { ActiveSession } from "@/lib/auth";
import { canManageInventory, canViewCost, isCompanyWide } from "@/lib/rbac";
import { dayInputValue, formatCarats } from "@/lib/custodyLabels";
import { connectedLabHolding } from "@/lib/gemlabCustody";
import { formatDate, formatMoney } from "@/lib/utils";
import { cancelRecutJob, markRecutFeePaid, receiveFromCutter, recordRecutFee, sendToCutter } from "@/app/(app)/inventory/recutting/actions";
import { receiveStoneFromConnectedLab } from "@/app/(app)/certification/actions";
import { cancelLabTrip, receiveFromLab, recordLabFee, sendToLab } from "@/app/(app)/inventory/lab-trips/actions";
import {
  ActionDisclosure,
  ConfirmButton,
  ConfirmNoteForm,
  FeeForm,
  ReceiveFromConnectedLabForm,
  ReceiveFromCutterForm,
  ReceiveFromLabForm,
  SendToCutterForm,
  SendToLabForm,
} from "./CustodyForms";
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
export async function ItemCustodyActions({ item, session }: { item: Item; session: ActiveSession }) {
  const canManage = canManageInventory(session.roles) && (isCompanyWide(session.roles) || item.branchId === session.branchId);
  const showCost = canViewCost(session.roles);

  const [jobs, parties, trips, holding] = await Promise.all([
    db.recutJob.findMany({
      where: { itemId: item.id },
      include: { cutter: { select: { name: true } } },
      orderBy: { sentAt: "desc" },
      take: 20,
    }),
    canManage && item.status === "IN_STOCK"
      ? db.serviceParty.findMany({ where: { active: true }, select: { id: true, name: true, kind: true }, orderBy: { name: "asc" } })
      : Promise.resolve([]),
    db.labTrip.findMany({ where: { itemId: item.id }, include: { lab: { select: { name: true } } }, orderBy: { sentAt: "desc" }, take: 20 }),
    canManage ? connectedLabHolding({ id: item.id, businessId: session.businessId, status: item.status }) : null,
  ]);
  const cutters = parties.filter((p) => p.kind === "CUTTER");
  const labs = parties.filter((p) => p.kind === "LAB");
  const openJob = jobs.find((j) => j.status === "OUT");
  const openTrip = trips.find((t) => t.status === "OUT");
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
  if (canManage && item.status === "IN_STOCK") {
    actions.push(
      <ActionDisclosure key="send-lab" label="Send to an outside lab" icon={<Flask size={16} aria-hidden="true" />}>
        {item.quantity !== 1 ? (
          <p className="text-sm text-stone-600">Sending to a lab works one piece at a time — this stock number holds {item.quantity} pieces.</p>
        ) : labs.length === 0 ? (
          <p className="text-sm text-stone-600">
            No labs yet.{" "}
            <Link href="/inventory/directory?kind=lab" className="font-medium text-brand-700 underline">
              Add your first lab
            </Link>{" "}
            and come back here.
          </p>
        ) : (
          <SendToLabForm action={sendToLab.bind(null, item.id)} labs={labs} today={today} />
        )}
      </ActionDisclosure>,
    );
  }
  if (canManage && item.status === "AT_LAB" && openTrip) {
    actions.push(
      <ActionDisclosure key="receive-lab" label={`Back from ${openTrip.lab.name}`} icon={<ArrowUDownLeft size={16} aria-hidden="true" />}>
        <ReceiveFromLabForm action={receiveFromLab.bind(null, openTrip.id)} today={today} sentDay={dayInputValue(openTrip.sentAt)} canEnterFee={showCost} />
      </ActionDisclosure>,
      <ActionDisclosure key="cancel-lab" label={`Cancel ${openTrip.tripNumber} — came back without a certificate`} icon={<XCircle size={16} aria-hidden="true" />} tone="danger">
        <ConfirmNoteForm
          action={cancelLabTrip.bind(null, openTrip.id)}
          help="Use this when the lab returns the stone without examining it. The stone goes back into stock."
          confirmMessage={`Cancel ${openTrip.tripNumber}? ${item.sku} goes back into stock.`}
          submitLabel="Cancel trip and return to stock"
        />
      </ActionDisclosure>,
    );
  }
  if (holding) {
    const finished = holding.request.status !== "RECEIVED";
    actions.push(
      <ActionDisclosure key="back-connected-lab" label={`Stone is back from ${holding.labName}`} icon={<ArrowUDownLeft size={16} aria-hidden="true" />}>
        <ReceiveFromConnectedLabForm
          action={receiveStoneFromConnectedLab.bind(null, item.id)}
          today={today}
          warning={finished ? null : `${holding.labName} hasn't finished with this stone yet. Only confirm if you really have it back.`}
        />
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

  if (actions.length === 0 && jobs.length === 0 && trips.length === 0) return null;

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
                    Fee {formatMoney(job.fee, session.currency)}
                    {job.costBefore !== null && job.costAfter !== null && (
                      <>
                        {" "}
                        · cost {formatMoney(job.costBefore, session.currency)} → {formatMoney(job.costAfter, session.currency)}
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
                      confirmMessage={`Mark the ${formatMoney(job.fee, session.currency)} fee for ${job.jobNumber} as paid to ${job.cutter.name}?`}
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
      {trips.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium text-stone-500">Lab record</h3>
          <ul className="space-y-2">
            {trips.map((trip) => (
              <li key={trip.id} className="rounded-lg border border-stone-200 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-ink-900">
                    {trip.tripNumber} · {trip.lab.name}
                  </p>
                  <JobStatusBadge status={trip.status} outLabel="At lab" />
                </div>
                <p className="mt-1 text-stone-600">
                  Sent {formatDate(trip.sentAt)}
                  {trip.status === "RECEIVED" && trip.returnedAt && <> · back {formatDate(trip.returnedAt)}</>}
                  {trip.status === "CANCELLED" && trip.cancelledAt && <> · cancelled {formatDate(trip.cancelledAt)}</>}
                </p>
                {trip.certificateNumber && (
                  <p className="text-stone-600">
                    Certificate no. <span className="font-medium text-ink-900">{trip.certificateNumber}</span>
                  </p>
                )}
                {showCost && trip.fee !== null && trip.fee > 0 && <p className="text-stone-600">Lab&apos;s fee {formatMoney(trip.fee, session.currency)} (for reference)</p>}
                {showCost && trip.status === "RECEIVED" && trip.fee === null && (
                  <div className="mt-2">
                    <ActionDisclosure label="Enter the lab's fee">
                      <FeeForm action={recordLabFee.bind(null, trip.id)} partyWord="lab" referenceOnly />
                    </ActionDisclosure>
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
