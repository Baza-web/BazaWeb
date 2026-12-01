import { redirect } from "next/navigation";
import { getPendingLoginAccounts } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/rbac";
import { chooseBusinessAtLogin } from "../actions";

export default async function ChooseBusinessPage() {
  const accounts = await getPendingLoginAccounts();
  if (!accounts) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-950 bg-[radial-gradient(circle_at_50%_0%,rgba(234,184,104,0.12),transparent_60%)] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-full.png" alt="Baza Boutique" className="mx-auto h-40 w-auto" />
          <p className="mt-1 text-sm text-ink-300">Which business do you want to open?</p>
        </div>
        <div className="card space-y-2">
          {accounts.map((account) => (
            <form key={account.staffId} action={chooseBusinessAtLogin.bind(null, account.staffId)}>
              <button
                type="submit"
                className="flex w-full items-center justify-between rounded-lg border border-stone-200 px-4 py-3 text-left transition-colors hover:border-brand-400 hover:bg-brand-50"
              >
                <span className="font-medium text-stone-900">{account.businessName}</span>
                <span className="badge">{ROLE_LABELS[account.role]}</span>
              </button>
            </form>
          ))}
        </div>
        <p className="mt-4 text-center text-xs text-ink-400">
          You can switch between these businesses anytime from the menu once you&apos;re signed in.
        </p>
      </div>
    </div>
  );
}
