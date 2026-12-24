/**
 * The SaaS platform's own brand — shown on surfaces that aren't about any
 * one tenant business (the generic cross-tenant /login, /login/choose-business,
 * /pricing, /signup) and as the fallback wherever a tenant hasn't uploaded
 * their own logo yet (AppShell sidebar, their branded subdomain login — see
 * Business.logoUrl). Deliberately distinct from any one tenant's own look
 * (e.g. Baza Boutique's ornate gold crest + Cormorant Garamond serif): a
 * clean geometric gem-and-flow mark in Montserrat, so "the platform" and "a
 * boutique on the platform" never look like the same brand by accident.
 */
/** `tone="light"`: the darker golds, for white pages, where the usual pale start of the gradient disappears. */
function GemflowMark({ size = 40, tone = "dark" }: { size?: number; tone?: "dark" | "light" }) {
  const id = tone === "light" ? "gemflow-grad-light" : "gemflow-grad";
  const [from, via, to] = tone === "light" ? ["#dd9a3c", "#a66316", "#6b3c17"] : ["#fdf7ed", "#eab868", "#a66316"];
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={from} />
          <stop offset="0.55" stopColor={via} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      <path
        d="M24 5 L39 19 L24 43 L9 19 Z"
        stroke={`url(#${id})`}
        strokeWidth="2"
        strokeLinejoin="round"
        fill="none"
      />
      <path d="M24 5 L17 19 M24 5 L31 19 M9 19 L39 19 M17 19 L24 43 M31 19 L24 43" stroke={`url(#${id})`} strokeWidth="1" strokeLinecap="round" opacity="0.85" />
      <path
        d="M3 33 C10 27 14 37 21 31 C28 25 32 35 45 29"
        stroke={`url(#${id})`}
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        opacity="0.9"
      />
    </svg>
  );
}

export function GemflowLogo({ size = 40, wordmarkClassName = "", tone = "dark" }: { size?: number; wordmarkClassName?: string; tone?: "dark" | "light" }) {
  return (
    <div className="inline-flex items-center gap-2.5">
      <GemflowMark size={size} tone={tone} />
      <span
        className={`whitespace-nowrap font-sans font-semibold tracking-wide ${
          tone === "light" ? "text-ink-900" : "bg-gradient-to-r from-[#fdf7ed] via-[#eab868] to-[#a66316] bg-clip-text text-transparent"
        } ${wordmarkClassName}`}
      >
        GemLog OS
      </span>
    </div>
  );
}

export { GemflowMark };
