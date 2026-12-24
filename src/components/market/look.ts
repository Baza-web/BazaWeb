import localFont from "next/font/local";

/**
 * The marketplace's own look, on every page a stranger sees (the marketplace
 * and a shop's own address), and nowhere in the ERP: a gem trader's folded
 * stone paper. White outside, blue inside, and what matters about the stone
 * written on the label. Both fonts are vendored like the others in app/layout.tsx
 * (SIL Open Font License 1.1).
 */
const archivo = localFont({
  src: "../../app/fonts/archivo-variable.woff2",
  weight: "100 900",
  variable: "--font-market",
  display: "swap",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});
const courier = localFont({
  src: [
    { path: "../../app/fonts/courier-prime-400.woff2", weight: "400" },
    { path: "../../app/fonts/courier-prime-700.woff2", weight: "700" },
  ],
  variable: "--font-label",
  display: "swap",
});

/** On the outermost element of a public page. */
export const MARKET_PAGE = `${archivo.variable} ${courier.variable} min-h-screen bg-white font-market text-paper-ink`;

export const HEADING = "text-2xl font-bold leading-tight tracking-tight sm:text-3xl";
/** The one thing to do on a page. */
export const PRIMARY = "inline-flex min-h-[48px] items-center justify-center gap-2 bg-paper-red px-6 text-base font-bold text-white transition-colors hover:bg-[#861d21]";
export const SECONDARY = "inline-flex min-h-[44px] items-center justify-center gap-2 border border-paper-ink bg-white px-5 text-sm font-semibold text-paper-ink transition-colors hover:bg-paper-pale";
/** A box to type or choose in. */
export const FIELD = "h-11 w-full border border-paper-ink bg-white px-3 text-base text-paper-ink focus:outline-none focus:ring-2 focus:ring-paper-blue";
/** The inside of a stone paper: pale blue, with the folds showing. */
export const LINER = "bg-[linear-gradient(90deg,#a9c6ec_0%,#c3d8f3_49.7%,#97b8e4_50%,#b7d0f0_100%)]";
