import localFont from "next/font/local";

/**
 * The marketplace's own look, on every page a stranger sees (the marketplace
 * and a shop's own address), and nowhere in the ERP: white pages, an English
 * book face for what is large, and one flat colour, the stone's own
 * (src/lib/gemField.ts). Both fonts are vendored like the others in
 * app/layout.tsx (SIL Open Font License 1.1).
 */
const sans = localFont({ src: "../../app/fonts/instrument-sans-variable.woff2", weight: "400 700", variable: "--font-market", display: "swap" });
const caslon = localFont({ src: "../../app/fonts/libre-caslon-display-400.woff2", weight: "400", variable: "--font-caslon", display: "swap" });

/** On the outermost element of a public page. */
export const MARKET_PAGE = `${sans.variable} ${caslon.variable} min-h-screen bg-white font-market text-paper-ink`;

/** The first line of a page. */
export const TITLE = "font-caslon text-[2.6rem] font-normal leading-none tracking-[-0.015em] [text-wrap:balance] sm:text-6xl";
export const HEADING = "font-caslon text-4xl font-normal leading-none tracking-[-0.015em] [text-wrap:balance] sm:text-5xl";
const PILL = "inline-flex items-center justify-center gap-2 rounded-full transition-[background-color,transform] active:scale-[0.98]";
/** The one thing to do on a page. */
export const PRIMARY = `${PILL} min-h-[52px] bg-paper-ink px-7 text-base font-semibold text-white hover:bg-black`;
export const SECONDARY = `${PILL} min-h-[46px] border border-paper-ink bg-white px-5 text-[15px] font-semibold text-paper-ink hover:bg-paper-pale`;
/** The same two on a stone's colour. */
export const ON_GEM = `${PILL} min-h-[52px] bg-gem-ink px-7 text-base font-semibold text-gem hover:opacity-90`;
export const ON_GEM_QUIET = `${PILL} min-h-[52px] border border-current px-7 text-base font-semibold hover:bg-gem-ink hover:text-gem`;
/** A box to type or choose in. */
export const FIELD = "h-12 w-full rounded-xl border border-[#8b93a1] bg-white px-3.5 text-base text-paper-ink focus:border-paper-blue focus:outline-none focus:ring-2 focus:ring-paper-blue";
/** Something set apart on a page. */
export const BOX = "rounded-3xl border border-paper-line";
/** Behind a picture. */
export const LINER = "bg-gem text-gem-ink";
