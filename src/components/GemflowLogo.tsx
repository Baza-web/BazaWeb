import { GemlogLogo, GemlogMark } from "@/components/GemlogSign";

/**
 * The SaaS platform's own brand — shown on surfaces that aren't about any
 * one tenant business (the generic cross-tenant /login, /login/choose-business,
 * /pricing, /signup) and as the fallback wherever a tenant hasn't uploaded
 * their own logo yet (AppShell sidebar, their branded subdomain login — see
 * Business.logoUrl). Deliberately distinct from any one tenant's own look
 * (e.g. Baza Boutique's ornate gold crest + Cormorant Garamond serif): a
 * blue gem on two lines, one of the group's family of product signs (GemlogSign.tsx), so "the platform" and "a
 * boutique on the platform" never look like the same brand by accident.
 */
export function GemflowMark({ size = 40 }: { size?: number; tone?: "dark" | "light" }) {
  return <GemlogMark size={size} />;
}

/** `tone="light"` is for white pages. */
export function GemflowLogo({ size = 40, tone = "dark" }: { size?: number; wordmarkClassName?: string; tone?: "dark" | "light" }) {
  return (
    <span className={tone === "light" ? "text-ink-900" : "text-white"}>
      <GemlogLogo size={size} light={tone === "light"} />
    </span>
  );
}
