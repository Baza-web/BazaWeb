import localFont from "next/font/local";

/**
 * The marketplace's own look, on every page a stranger sees (the marketplace
 * and a shop's own address), and nowhere in the ERP. It is the look of the
 * group's website (sites/aura), as the owner asked on 25 December 2026: a dark
 * stage, one typeface, and light in the colour of a stone (src/lib/gemField.ts).
 * The font is vendored like the others in app/layout.tsx (Hubot Sans, SIL Open
 * Font License 1.1). Its zero has a bar and reads as an 8, which a price can't
 * have, so zeros come from the next font.
 */
const sans = localFont({
  src: "../../app/fonts/hubot-sans-variable.woff2",
  weight: "200 900",
  variable: "--font-market",
  display: "swap",
  // Without a stand-in of its own, which would draw the zeros in a small Arial (app/layout.tsx).
  adjustFontFallback: false,
  declarations: [{ prop: "font-stretch", value: "75% 125%" }, { prop: "unicode-range", value: "U+0-2F, U+31-10FFFF" }],
});

/** On the outermost element of a public page. */
export const MARKET_PAGE = `${sans.variable} min-h-screen bg-paper-page font-market text-paper-ink [color-scheme:dark]`;
/** A section in daylight: dark writing on a light ground. */
export const DAYLIGHT = "daylight bg-paper-page text-paper-ink [color-scheme:light]";

/** The first line of a page. */
export const TITLE = "font-gem text-[2.15rem] leading-[1.06] [text-wrap:balance] sm:text-5xl";
export const HEADING = "font-gem text-[1.75rem] leading-[1.08] [text-wrap:balance] sm:text-4xl";
const BUTTON = "inline-flex items-center justify-center gap-2 rounded-lg transition-[background-color,color,transform] active:scale-[0.98]";
/** The one thing to do on a page. It lights up in the stone's colour. */
export const PRIMARY = `${BUTTON} min-h-[52px] bg-paper-ink px-6 text-base font-semibold text-paper-page hover:bg-gem hover:text-gem-ink`;
export const SECONDARY = `${BUTTON} min-h-[46px] border border-[#7e8da1] px-5 text-[15px] font-semibold text-paper-ink hover:border-gem hover:bg-gem hover:text-gem-ink`;
/** The same two where a page opens, on the light of a stone. */
export const ON_GEM = PRIMARY;
export const ON_GEM_QUIET = `${BUTTON} min-h-[52px] border border-[#7e8da1] px-6 text-base font-semibold hover:border-gem hover:bg-gem hover:text-gem-ink`;
/** A box to type or choose in. */
export const FIELD = "h-12 w-full rounded-lg border border-[#7e8da1] bg-paper-field px-3.5 text-base text-paper-ink focus:border-paper-blue focus:outline-none focus:ring-2 focus:ring-paper-blue";
/** Something set apart on a page. */
export const BOX = "rounded-2xl border border-paper-line";
/** Behind a picture: the stone's own light. */
export const LINER = "gem-tile text-paper-ink";
