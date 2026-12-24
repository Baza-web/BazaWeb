"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SupportForm } from "@/components/support/SupportForm";
import { finishPhoneCode, newRecovery, startPhoneCode, stopPhoneCode } from "./actions";

type Setup = { secret: string; link: string; qr: string };

const CodeField = ({ id }: { id: string }) => (
  <div>
    <label className="label" htmlFor={id}>
      6-digit code from your phone
    </label>
    <input className="input min-h-[44px]" id={id} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={16} required />
  </div>
);
const PasswordField = ({ id }: { id: string }) => (
  <div>
    <label className="label" htmlFor={id}>
      Your password
    </label>
    <input className="input min-h-[44px]" id={id} name="password" type="password" autoComplete="current-password" required />
  </div>
);

/** The phone code on the account page: set it up, make new recovery codes, switch it off. */
export function PhoneCode({ on, since, recoveryLeft }: { on: boolean; since: string; recoveryLeft: number }) {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [copied, setCopied] = useState("");

  const copy = (text: string, what: string) => navigator.clipboard.writeText(text).then(() => setCopied(what), () => setCopied("Copying didn't work. Write it down."));

  if (recovery) {
    return (
      <div className="space-y-4">
        <p role="status" className="text-sm text-stone-700">
          Save these 8 recovery codes now. They are shown only this once. If you lose your phone, each one lets you in one time. Keep them away from your phone.
        </p>
        <ul className="grid grid-cols-1 gap-2 rounded-lg bg-stone-50 p-4 font-mono text-base text-ink-900 min-[420px]:grid-cols-2" data-testid="recovery-codes">
          {recovery.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-secondary min-h-[44px]" onClick={() => copy(recovery.join("\n"), "Copied")}>
            Copy them
          </button>
          <button
            type="button"
            className="btn-primary min-h-[44px]"
            onClick={() => {
              setRecovery(null);
              setSetup(null);
              setCopied("");
              router.refresh();
            }}
          >
            I have saved them
          </button>
          <span role="status" className="text-sm text-stone-600">
            {copied}
          </span>
        </div>
      </div>
    );
  }

  if (setup && !on) {
    return (
      <div className="space-y-4">
        <ol className="list-decimal space-y-4 pl-5 text-sm text-stone-700">
          <li>Install an authenticator app on your phone, for example Google Authenticator.</li>
          <li className="space-y-3">
            <p>On this same phone, press the button. On a computer, scan the square with the app.</p>
            <a href={setup.link} className="btn-secondary min-h-[44px]">
              Open my authenticator app
            </a>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="Square code to scan with your authenticator app" width={200} height={200} className="rounded-lg border border-stone-200" />
            <details>
              <summary className="flex min-h-[44px] cursor-pointer items-center font-medium text-brand-700">Neither works? Type this key into the app</summary>
              <code className="block rounded bg-stone-50 p-2 text-sm [overflow-wrap:anywhere]" data-testid="phone-code-key">
                {setup.secret.match(/.{1,4}/g)?.join(" ")}
              </code>
              <button type="button" className="btn-secondary mt-2 min-h-[44px]" onClick={() => copy(setup.secret, "Copied")}>
                Copy the key
              </button>
              <span role="status" className="ml-3">
                {copied}
              </span>
            </details>
          </li>
          <li>Type the 6 numbers the app shows now.</li>
        </ol>
        <SupportForm
          action={async (data) => {
            const result = await finishPhoneCode(data);
            if (result.recovery) setRecovery(result.recovery);
            return { error: result.error };
          }}
          submit="Switch it on"
          pending="Checking…"
        >
          <CodeField id="setup-code" />
        </SupportForm>
      </div>
    );
  }

  if (!on) {
    return (
      <>
        <p className="text-sm text-stone-600">After your password, sign-in also asks for a 6-digit code from an app on your phone. Someone who knows your password still can&apos;t get in.</p>
        <SupportForm
          action={async (data) => {
            const result = await startPhoneCode(data);
            if (result.setup) setSetup(result.setup);
            return { error: result.error };
          }}
          submit="Set it up"
          pending="Preparing…"
        >
          <PasswordField id="setup-password" />
        </SupportForm>
      </>
    );
  }

  return (
    <>
      <p className="text-sm text-stone-700">
        <span className="badge mr-2 bg-green-50 text-green-800">On</span>
        Since {since}. {recoveryLeft} of 8 recovery codes left.
      </p>
      <details className="border-t border-stone-100">
        <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-brand-700">Make new recovery codes</summary>
        <div className="space-y-4 pb-2">
          <p className="text-sm text-stone-600">The old ones stop working.</p>
          <SupportForm
            action={async (data) => {
              const result = await newRecovery(data);
              if (result.recovery) setRecovery(result.recovery);
              return { error: result.error };
            }}
            submit="Make new ones"
            pending="Making…"
            secondary
          >
            <CodeField id="recovery-code" />
          </SupportForm>
        </div>
      </details>
      <details className="border-t border-stone-100">
        <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-brand-700">New phone, or switch it off</summary>
        <div className="space-y-4 pb-2">
          <p className="text-sm text-stone-600">For a new phone, switch it off here and set it up again. If you use one login, that goes off too, and you switch it on again on the Clients page.</p>
          <SupportForm
            action={async (data) => {
              const result = await stopPhoneCode(data);
              if (!result.error) setSetup(null);
              return result;
            }}
            submit="Switch it off"
            pending="Switching off…"
            secondary
          >
            <PasswordField id="stop-password" />
            <CodeField id="stop-code" />
          </SupportForm>
        </div>
      </details>
    </>
  );
}
