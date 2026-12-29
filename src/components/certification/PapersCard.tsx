"use client";

import { useRef, useState, useTransition } from "react";
import { addPrintedCertificate, removePrintedCertificate, removeStoneReport, saveStoneReport } from "@/app/(app)/certificates/actions";
import { CameraScan } from "@/components/CameraScan";
import { FieldError, FieldForm, type FieldFormResult } from "@/components/FieldForm";
import { ready } from "@/components/PhotoField";
import { CheckCircle, SealCheck } from "@/components/icons";
import { KNOWN_LABS, MOST_REPORTS } from "@/lib/stoneReportRules";

export type PaperCertificate = { id: string; number: string; lab: string; typeLabel: string; url: string | null; standing: "valid" | "amended" | "replaced" | "revoked" | "missing"; /** Why buyers don't see it on this piece. */ hiddenBecause: string | null };
export type PaperReport = { id: string; labName: string; reportNumber: string; showCopy: boolean; hasCopy: boolean; checkedOn: string | null; refusedNote: string | null };

const STANDING = { valid: "Valid", amended: "Valid, amended by the lab", replaced: "Replaced by a newer one", revoked: "Withdrawn by the lab", missing: "The lab no longer lists it" };

/** The papers of one piece: certificates of GemLog's partner labs by their QR, and reports of any other lab with their soft copy. */
export function PapersCard({ itemId, certificates, reports, labsOn, canChange }: { itemId: string; certificates: PaperCertificate[]; reports: PaperReport[]; labsOn: boolean; canChange: boolean }) {
  return (
    <section className="card space-y-5" aria-labelledby="papers">
      <div>
        <h2 id="papers" className="section-title">
          Certificates and lab reports
        </h2>
        <p className="mt-1 text-sm text-stone-600">Keep the papers of this piece here. Buyers trust a stone more when they can check its report.</p>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-ink-900">GemLog partner labs</h3>
        {certificates.map((c) => {
          const good = (c.standing === "valid" || c.standing === "amended") && !c.hiddenBecause;
          return (
            <div key={c.id} className="rounded-xl border border-stone-200 p-4 text-sm">
              <p className={`flex items-start gap-2 font-semibold ${good ? "text-green-800" : "text-red-700"}`}>
                <SealCheck size={18} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
                {good ? "Certified by a GemLog partner lab" : (c.hiddenBecause ?? STANDING[c.standing])}
              </p>
              <p className="mt-1 text-stone-700 [overflow-wrap:anywhere]">
                {c.lab}, {c.typeLabel}, No. {c.number}
              </p>
              <p className="text-stone-600">{good ? "Buyers see this on your piece." : "Buyers don't see it on your piece."}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {c.url && (
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-[44px]">
                    Open it at the lab
                  </a>
                )}
                {canChange && <Remove label="Take it off" what={`certificate ${c.number}`} act={() => removePrintedCertificate(itemId, c.id)} />}
              </div>
            </div>
          );
        })}
        {!labsOn ? (
          <p className="text-sm text-stone-600">Opening soon. When a partner lab has certified your stone, you will scan the QR on the certificate here.</p>
        ) : canChange ? (
          <AddCertificate itemId={itemId} key={certificates.length} />
        ) : (
          certificates.length === 0 && <p className="text-sm text-stone-600">None yet.</p>
        )}
      </div>

      <div className="space-y-3 border-t border-stone-100 pt-5">
        <h3 className="text-sm font-semibold text-ink-900">Reports from other labs</h3>
        {reports.map((r) => (
          <div key={r.id} className="rounded-xl border border-stone-200 p-4 text-sm">
            <p className="font-semibold text-ink-900 [overflow-wrap:anywhere]">
              {r.labName} report, No. {r.reportNumber}
            </p>
            {r.checkedOn ? (
              <p className="mt-1 flex items-start gap-1.5 text-green-800">
                <CheckCircle size={18} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
                We found it at the lab on {r.checkedOn}. Buyers read “Verified by {r.labName}”.
              </p>
            ) : r.refusedNote !== null ? (
              <p className="mt-1 text-red-700 [overflow-wrap:anywhere]">Buyers don&apos;t see it: {r.refusedNote} Change it, and we look again.</p>
            ) : (
              <p className="mt-1 text-stone-600">Buyers read “{r.labName} report, says the seller”. Our team looks the number up with the lab.</p>
            )}
            <p className="text-stone-600">{!r.hasCopy ? "No soft copy yet." : r.showCopy ? "Buyers can open the soft copy." : "Only your business sees the soft copy."}</p>
            <div className="mt-2 flex flex-wrap items-start gap-2">
              {r.hasCopy && (
                <a href={`/api/stone-report/${r.id}`} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-[44px]">
                  Open the soft copy
                </a>
              )}
              {canChange && <Remove label="Take it off" what={`${r.labName} report ${r.reportNumber}`} act={() => removeStoneReport(itemId, r.id)} />}
            </div>
            {canChange && (
              <details className="mt-2">
                <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-brand-700">Change it</summary>
                <ReportForm key={`${r.reportNumber}${r.showCopy}${r.hasCopy}`} itemId={itemId} report={r} />
              </details>
            )}
          </div>
        ))}
        {canChange && reports.length < MOST_REPORTS && (
          <details open={reports.length === 0 && !labsOn}>
            <summary className="min-h-[44px] cursor-pointer py-2.5 text-sm font-medium text-brand-700">{reports.length === 0 ? "Add a report, for example from GRS or GIA" : "Add another report"}</summary>
            <ReportForm key={reports.length} itemId={itemId} report={null} />
          </details>
        )}
        {!canChange && reports.length === 0 && <p className="text-sm text-stone-600">None yet.</p>}
      </div>
    </section>
  );
}

function AddCertificate({ itemId }: { itemId: string }) {
  const box = useRef<HTMLInputElement>(null);
  return (
    <FieldForm action={addPrintedCertificate.bind(null, itemId)} submit="Check it and put it on the piece" pending="Asking the lab…" buttonClassName="btn-primary min-h-[44px]" className="space-y-3">
      <CameraScan
        label="Scan the QR on the certificate"
        hint="Point the camera at the QR code on the certificate."
        instead="paste the certificate's link instead"
        once
        onScan={(text) => {
          if (box.current) box.current.value = text;
          box.current?.form?.requestSubmit();
          return { ok: true, message: "Read." };
        }}
      />
      <div>
        <label className="label" htmlFor="paper-code">
          Or paste the link the QR opens
        </label>
        <input ref={box} id="paper-code" name="code" className="input" maxLength={500} autoComplete="off" aria-describedby="code-problem" />
        <FieldError name="code" />
      </div>
    </FieldForm>
  );
}

function ReportForm({ itemId, report }: { itemId: string; report: PaperReport | null }) {
  const id = report?.id ?? "new";
  const [saved, setSaved] = useState(false);
  async function save(data: FormData): Promise<FieldFormResult> {
    setSaved(false);
    const file = data.get("copy");
    if (file instanceof File && file.type.startsWith("image/")) {
      try {
        data.set("copy", await ready(file, 2200));
      } catch {
        return { error: "That picture couldn't be opened. Try a JPG, a PNG or a PDF.", field: "copy" };
      }
    }
    const result = await saveStoneReport(itemId, report?.id ?? null, data);
    if (!result) setSaved(true);
    return result;
  }
  return (
    <FieldForm action={save} submit={report ? "Save" : "Add the report"} pending="Saving…" buttonClassName="btn-primary min-h-[44px]" className="space-y-4 pt-1">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`labName-${id}`}>
            Which lab
          </label>
          <input id={`labName-${id}`} name="labName" className="input" required maxLength={60} defaultValue={report?.labName} list={`labs-${id}`} placeholder="GRS" autoComplete="off" aria-describedby={`labName-${id}-problem`} />
          <datalist id={`labs-${id}`}>
            {KNOWN_LABS.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
          <FieldError name="labName" id={`labName-${id}-problem`} />
        </div>
        <div>
          <label className="label" htmlFor={`reportNumber-${id}`}>
            Report number
          </label>
          <input id={`reportNumber-${id}`} name="reportNumber" className="input" required maxLength={60} defaultValue={report?.reportNumber} autoComplete="off" aria-describedby={`reportNumber-${id}-problem`} />
          <FieldError name="reportNumber" id={`reportNumber-${id}-problem`} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`copy-${id}`}>
          {report?.hasCopy ? "Put another soft copy in its place" : "Soft copy: a photo or PDF"}
        </label>
        <input id={`copy-${id}`} name="copy" type="file" accept="image/*,application/pdf" className="input min-h-[44px]" aria-describedby={`copy-${id}-help copy-${id}-problem`} />
        <p id={`copy-${id}-help`} className="mt-1 text-sm text-stone-600">
          Up to 3 MB. It stays private unless you tick the box below.
        </p>
        <FieldError name="copy" id={`copy-${id}-problem`} />
      </div>
      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-ink-900">
        <input type="checkbox" name="showCopy" defaultChecked={report?.showCopy ?? false} className="h-5 w-5 shrink-0 rounded border-stone-300" />
        Buyers may open the soft copy
      </label>
      {saved && (
        <p role="status" className="text-sm text-green-800">
          Saved.
        </p>
      )}
    </FieldForm>
  );
}

/** Asks once more in place: a paper taken off by a slip has to be scanned again. */
function Remove({ label, what, act }: { label: string; what: string; act: () => Promise<FieldFormResult> }) {
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState("");
  const [pending, start] = useTransition();
  if (!sure)
    return (
      <button type="button" className="btn-secondary min-h-[44px]" onClick={() => setSure(true)}>
        {label}
        <span className="sr-only">: {what}</span>
      </button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        autoFocus
        className="btn-danger min-h-[44px]"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await act().catch(() => ({ error: "That didn't go through. Try again." }));
            if (result && "error" in result) setProblem(result.error);
          })
        }
      >
        {pending ? "Taking it off…" : "Yes, take it off"}
      </button>
      <button type="button" className="btn-secondary min-h-[44px]" disabled={pending} onClick={() => setSure(false)}>
        Keep it
      </button>
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
    </div>
  );
}
