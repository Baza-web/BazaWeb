import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "@/components/icons";

export function NoAccess() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-950 px-4">
      <p className="text-sm text-ink-300">You don&apos;t have access to this page.</p>
    </div>
  );
}

/**
 * Deliberately styled nothing like AppShell's light content area or dark
 * sidebar: these pages span every business on the deployment, not just
 * session.businessId, so they must never be mistaken for a tenant's own page.
 */
export function PlatformFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-stone-50 print:min-h-0 print:bg-white">
      <div className="flex items-center justify-between gap-3 bg-ink-950 px-4 py-3 text-white print:hidden sm:px-8">
        <div className="flex items-center gap-2">
          <ShieldCheck size={20} className="text-amber-400" aria-hidden="true" />
          <span className="text-sm font-semibold tracking-wide">{title}</span>
        </div>
        <Link href="/dashboard" className="flex items-center gap-1.5 text-sm text-ink-300 hover:text-white">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to my business
        </Link>
      </div>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-8 print:max-w-none print:p-0">{children}</div>
    </div>
  );
}
