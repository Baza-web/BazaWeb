import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "ui-sans-serif", "sans-serif"],
        // The public marketplace only (src/components/market/look.ts).
        market: ["var(--font-market)", "var(--font-sans)", "Arial", "sans-serif"],
        gem: ["var(--font-market)", "var(--font-sans)", "Arial", "sans-serif"],
      },
      colors: {
        // The marketplace: a dark stage and light in the colour of a stone (--gem), like the group's own website. The values
        // are in globals.css, because one section of a page can be in daylight.
        paper: { ink: "var(--p-ink)", muted: "var(--p-muted)", line: "var(--p-line)", pale: "var(--p-pale)", page: "var(--p-page)", field: "var(--p-field)", blue: "var(--p-blue)", red: "var(--p-red)" },
        gem: { DEFAULT: "var(--gem)", ink: "var(--gem-ink)" },
        // The system itself. `brand` is the sapphire of the GemLog sign: the one colour for what can be done or
        // is chosen. `ink` is its midnight, for the menu and for writing. `stone` is a plain grey with no tint, because
        // a tinted ground changes how the colour of a gem in a photo looks.
        brand: {
          50: "#eff4ff",
          100: "#dfe8ff",
          200: "#c3d3ff",
          300: "#9dbbff",
          400: "#6c9bff",
          500: "#3f6ff0",
          600: "#2450d8",
          700: "#1e40ad",
          800: "#1b3488",
          900: "#1a2d6b",
        },
        ink: {
          50: "#f4f6f9",
          100: "#e4e9f0",
          200: "#c6cfdb",
          300: "#a0adbd",
          400: "#7d8b9e",
          500: "#5a687b",
          600: "#414d5e",
          700: "#2e3846",
          800: "#1c2430",
          900: "#10161f",
          950: "#080b11",
        },
        stone: {
          50: "#f7f7f8",
          100: "#efeff1",
          200: "#e1e1e4",
          300: "#c8c8cd",
          400: "#76767e",
          500: "#5e5e66",
          600: "#48484f",
          700: "#35353b",
          800: "#202025",
          900: "#121217",
          950: "#08080c",
        },
      },
      boxShadow: {
        soft: "0 1px 2px rgba(8,11,17,0.04), 0 4px 16px -4px rgba(8,11,17,0.08)",
        card: "0 1px 2px rgba(8,11,17,0.05)",
        "card-hover": "0 2px 6px rgba(8,11,17,0.06), 0 16px 32px -14px rgba(8,11,17,0.22)",
        action: "0 1px 2px rgba(8,11,17,0.18)",
      },
      keyframes: { "gem-in": { from: { opacity: "0", transform: "scale(1.12) rotate(9deg)" } } },
      animation: { "gem-in": "gem-in .6s cubic-bezier(.2,.8,.2,1)" },
      backgroundImage: {
        "sidebar-sheen": "radial-gradient(130% 34% at 12% 0%, rgba(63,111,240,0.30), rgba(8,11,17,0) 72%)",
      },
    },
  },
  plugins: [],
};

export default config;
