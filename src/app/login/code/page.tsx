import Link from "next/link";
import { redirect } from "next/navigation";
import { GemflowLogo } from "@/components/GemflowLogo";
import { SubmitButton } from "@/components/SubmitButton";
import { getAccountsWaitingForCode } from "@/lib/auth";
import { enterCode } from "../actions";

export const metadata = { title: "Phone code" };

export default async function CodePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!(await getAccountsWaitingForCode())) redirect("/login");
  const { error } = await searchParams;

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-950 bg-[radial-gradient(circle_at_50%_0%,rgba(234,184,104,0.12),transparent_60%)] px-4 py-10">
      <main className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <GemflowLogo size={56} wordmarkClassName="text-2xl" />
        </div>
        <div className="card space-y-4">
          <h1 className="section-title">Enter the code from your phone</h1>
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <form action={enterCode} className="space-y-4">
            <div>
              <label className="label" htmlFor="code">
                6-digit code
              </label>
              <input className="input min-h-[52px] text-center text-2xl tracking-[0.3em]" id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} aria-describedby="code-hint" required autoFocus />
              <p id="code-hint" className="mt-1 text-sm text-stone-600">
                Open your authenticator app. The code is under GemLog OS and changes every 30 seconds.
              </p>
            </div>
            <SubmitButton className="btn-primary min-h-[44px] w-full" pending="Checking…">
              Continue
            </SubmitButton>
          </form>
          <details className="border-t border-stone-100 pt-2">
            <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-medium text-brand-700">I don&apos;t have my phone</summary>
            <form action={enterCode} className="space-y-4 pt-2">
              <div>
                <label className="label" htmlFor="recovery">
                  Recovery code
                </label>
                <input className="input min-h-[44px]" id="recovery" name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="recovery-hint" required />
                <p id="recovery-hint" className="mt-1 text-sm text-stone-600">
                  One of the 8 codes you saved when you set this up. Each works once.
                </p>
              </div>
              <SubmitButton className="btn-secondary min-h-[44px] w-full" pending="Checking…">
                Use this recovery code
              </SubmitButton>
            </form>
          </details>
        </div>
        <p className="mt-4 text-center text-sm">
          <Link href="/login" className="inline-flex min-h-[44px] items-center text-ink-300 underline hover:text-white">
            Start again
          </Link>
        </p>
      </main>
    </div>
  );
}
