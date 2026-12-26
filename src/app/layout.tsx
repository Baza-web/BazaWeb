import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Self-hosted (not next/font/google) so the Docker build never depends on reaching
// Google Fonts over the network. A pair made to go together (SIL Open Font License 1.1):
// Hubot Sans for titles, the typeface of the public pages (components/market/look.ts),
// and Mona Sans for everything that is read or counted. Hubot's zero has a bar and
// reads as an 8, so zeros always come from Mona. Mona's own lined-up figures (tabular-nums) have a
// slashed zero with the same fault: don't use that class.
const hubot = localFont({
  src: "./fonts/hubot-sans-variable.woff2",
  weight: "200 900",
  variable: "--font-display",
  display: "swap",
  // Otherwise an Arial made smaller for Hubot comes before Mona, and draws the zeros on every phone and computer that has Arial.
  adjustFontFallback: false,
  declarations: [{ prop: "font-stretch", value: "75% 125%" }, { prop: "unicode-range", value: "U+0-2F, U+31-10FFFF" }],
});

const mona = localFont({
  src: "./fonts/mona-sans-variable.woff2",
  weight: "200 900",
  variable: "--font-sans",
  display: "swap",
});

// Only for what a customer is handed (.customer-paper in globals.css), so fetched only there.
const paperTitle = localFont({ src: "./fonts/cormorant-garamond-variable.woff2", weight: "500 700", variable: "--font-paper-display", display: "swap", preload: false });
const paper = localFont({ src: "./fonts/montserrat-variable.woff2", weight: "400 700", variable: "--font-paper", display: "swap", preload: false });

/**
 * No page is made while the app is being built: the server builds it without a
 * database or settings (Dockerfile), and a page that asks for either would stop
 * the whole update. scripts/check-build-without-settings.sh builds the same way.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // Signed-in pages carry the business's own name and icon: src/app/(app)/layout.tsx.
  title: "GemLog OS",
  description: "Stock, sales and certificates for gem traders, jewellers and gem labs",
  icons: {
    icon: [
      { url: "/icons/gemlog-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/gemlog-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/gemlog-180.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "GemLog OS",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#080b11",
  // The app only has a light theme — without this, some phones (notably
  // Android's "Force dark"/"Darken web pages" setting) auto-invert the
  // colors instead of leaving them alone, producing a washed-out dashboard.
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${hubot.variable} ${mona.variable} ${paperTitle.variable} ${paper.variable}`}>
      <body className="min-h-screen overflow-x-hidden bg-stone-50 font-sans text-stone-900">{children}</body>
    </html>
  );
}
