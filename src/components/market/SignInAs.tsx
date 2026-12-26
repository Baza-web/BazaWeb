import Link from "next/link";

/** One "Sign in" on the marketplace, two kinds of account behind it. Links, so each side has an address of its own and works without a script. */
export function SignInAs({ as, buying = "/my-orders/sign-in" }: { as: "BUYER" | "SELLER"; /** Keeps where a buyer was going. */ buying?: string }) {
  const side = (on: boolean) => `flex min-h-[48px] flex-1 items-center justify-center rounded-lg px-4 text-base font-semibold ${on ? "bg-paper-ink text-paper-page" : "text-paper-muted hover:text-paper-ink"}`;
  return (
    <nav aria-label="Sign in as" className="flex gap-1 rounded-xl border border-paper-line bg-paper-field p-1">
      <Link href={buying} aria-current={as === "BUYER" ? "page" : undefined} className={side(as === "BUYER")}>I&apos;m buying</Link>
      <Link href="/login" aria-current={as === "SELLER" ? "page" : undefined} className={side(as === "SELLER")}>I&apos;m selling</Link>
    </nav>
  );
}
