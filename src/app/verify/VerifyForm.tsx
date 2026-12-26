"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CameraScan } from "@/components/CameraScan";
import { ArrowSquareOut, SealCheck, WarningCircle } from "@/components/icons";
import { LABEL, PROBLEM } from "@/components/market/form";
import { FIELD, PRIMARY, SECONDARY } from "@/components/market/look";
import { verifyCertificate, type VerifyAnswer } from "./actions";

const SAID = {
  valid: { title: "Certified by a GemLog partner lab", text: null },
  amended: { title: "Certified by a GemLog partner lab", text: "The lab has corrected something on it since it was first printed. Compare your copy with the lab's page." },
  replaced: { title: "This certificate was replaced", text: "The lab has issued a newer one for this stone. Ask the seller for that one." },
  withdrawn: { title: "The lab has withdrawn this certificate", text: "It no longer counts. Don't buy on the strength of it, and ask the lab if you have questions." },
};

export function VerifyForm() {
  const [answer, setAnswer] = useState<VerifyAnswer | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLInputElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const found = answer && answer.state !== "problem" ? answer : null;

  useEffect(() => {
    if (found) result.current?.focus();
  }, [found]);

  function ask(code: string) {
    start(async () => {
      setAnswer(await verifyCertificate(code).catch((): VerifyAnswer => ({ state: "problem", text: "That didn't go through. Check your connection and try again." })));
    });
  }

  return (
    <div className="mt-8 space-y-6">
      <CameraScan
        label="Scan the QR"
        className={`${PRIMARY} w-full`}
        hint="Point the camera at the QR code on the certificate."
        instead="type the certificate's number instead"
        once
        onScan={(text) => {
          ask(text);
          return { ok: true, message: "Read." };
        }}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(box.current?.value ?? "");
        }}
      >
        <label className={LABEL} htmlFor="code">
          Or type the certificate&apos;s number
        </label>
        <div className="flex gap-2">
          <input ref={box} id="code" name="code" className={FIELD} maxLength={500} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="code-problem" aria-invalid={answer?.state === "problem" || undefined} />
          <button type="submit" className={`${SECONDARY} shrink-0`} disabled={pending}>
            {pending ? "Asking…" : "Check"}
          </button>
        </div>
        <p id="code-problem" role="alert" className={answer?.state === "problem" ? PROBLEM : ""}>
          {answer?.state === "problem" ? answer.text : ""}
        </p>
      </form>
      <p role="status" className="sr-only">
        {pending ? "Asking the lab" : ""}
      </p>

      {found && (
        <div ref={result} tabIndex={-1} className={`rounded-2xl bg-paper-pale p-5 outline-none sm:p-6 ${pending ? "opacity-50" : ""}`}>
          {found.state === "unknown" ? (
            <>
              <h2 className="flex items-start gap-2 text-xl font-bold leading-tight">
                <WarningCircle size={24} weight="fill" className="mt-0.5 shrink-0 text-paper-red" aria-hidden="true" />
                No partner lab knows this certificate
              </h2>
              <p className="mt-3 leading-relaxed">It may be from a lab outside GemLog. Then look it up on that lab&apos;s own website. If it says it is from a GemLog partner lab, don&apos;t rely on it, and tell us.</p>
            </>
          ) : (
            <Found {...found} />
          )}
        </div>
      )}
    </div>
  );
}

function Found({ standing, number, lab, typeLabel, issuedOn, facts, url }: Extract<VerifyAnswer, { state: "found" }>) {
  const good = standing === "valid" || standing === "amended";
  const Icon = good ? SealCheck : WarningCircle;
  const rows: [string, string][] = [["Certificate", number], ...(typeLabel ? [["Kind", typeLabel] as [string, string]] : []), ...(issuedOn ? [["Issued", issuedOn] as [string, string]] : []), ...facts];
  return (
    <>
      <h2 className="flex items-start gap-2 text-xl font-bold leading-tight">
        <Icon size={24} weight="fill" className={`mt-0.5 shrink-0 ${good ? "text-paper-blue" : "text-paper-red"}`} aria-hidden="true" />
        {SAID[standing].title}
      </h2>
      <p className="mt-2 text-lg font-semibold [overflow-wrap:anywhere]">{lab}</p>
      {SAID[standing].text && <p className="mt-2 leading-relaxed">{SAID[standing].text}</p>}
      <dl className="mt-4 text-[17px]">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-4 border-t border-paper-line py-2.5">
            <dt className="text-paper-muted">{label}</dt>
            <dd className="ml-auto text-right font-semibold [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
      {good && <p className="mt-3 text-[15px] leading-relaxed text-paper-muted">Now compare the weight and the colour with the stone in front of you.</p>}
      {url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className={`${SECONDARY} mt-4`}>
          See it at the lab
          <ArrowSquareOut size={16} aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </>
  );
}
