import { redirect } from "next/navigation";
import { getPendingLogin } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/rbac";
import { chooseBusinessAtLogin } from "../actions";
import { BAND_TEXT, GemBand, PublicFrame } from "@/components/market/PublicFrame";

export default async function ChooseBusinessPage() {
  const accounts = (await getPendingLogin())?.accounts;
  if (!accounts) {
    redirect("/login");
  }

  return (
    <PublicFrame stone="sapphire" signingIn>
      <GemBand stone="sapphire" title="Which business do you want to open?">
        <p className={BAND_TEXT}>You can switch between them anytime from the menu once you&apos;re signed in.</p>
      </GemBand>
      <div className="mx-auto w-full max-w-xl px-4 pt-8 sm:px-6">
        <div className="space-y-3">
          {accounts.map((account) => (
            <form key={account.staffId} action={chooseBusinessAtLogin.bind(null, account.staffId)}>
              <button
                type="submit"
                className="flex min-h-[60px] w-full items-center justify-between gap-4 rounded-2xl border border-paper-line px-5 py-3 text-left text-lg transition-colors hover:border-paper-ink hover:bg-paper-pale"
              >
                <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{account.businessName}</span>
                <span className="shrink-0 text-[15px] text-paper-muted">{ROLE_LABELS[account.role]}</span>
              </button>
            </form>
          ))}
        </div>
      </div>
    </PublicFrame>
  );
}
