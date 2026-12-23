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
function GemflowMark({ size = 40 }: { size?: number }) {
  const id = "gemflow-grad";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fdf7ed" />
          <stop offset="0.55" stopColor="#eab868" />
          <stop offset="1" stopColor="#a66316" />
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

export function GemflowLogo({ size = 40, wordmarkClassName = "" }: { size?: number; wordmarkClassName?: string }) {
  return (
    <div className="inline-flex items-center gap-2.5">
      <GemflowMark size={size} />
      <span
        className={`whitespace-nowrap font-sans font-semibold tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-[#fdf7ed] via-[#eab868] to-[#a66316] ${wordmarkClassName}`}
      >
        GemLog OS
      </span>
    </div>
  );
}

export { GemflowMark };
