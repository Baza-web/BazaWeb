import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "ui-serif", "Georgia", "serif"],
        // The public marketplace only (src/components/market/look.ts).
        market: ["var(--font-market)", "Helvetica Neue", "Arial", "sans-serif"],
        caslon: ["var(--font-caslon)", "Georgia", "serif"],
      },
      colors: {
        // The marketplace: white pages, and the colour of the stone (--gem, set in globals.css) wherever there is colour.
        paper: { ink: "#101318", muted: "#555c68", line: "#d5d9e0", pale: "#f1f3f7", liner: "#e3e8f1", blue: "#2453f5", red: "#b0131f" },
        gem: { DEFAULT: "var(--gem)", ink: "var(--gem-ink)" },
        brand: {
          50: "#fdf7ed",
          100: "#faecd2",
          200: "#f3d49e",
          300: "#eab868",
          400: "#dd9a3c",
          500: "#c9801f",
          600: "#a66316",
          700: "#824a15",
          800: "#6b3c17",
          900: "#5a3217",
        },
        ink: {
          50: "#f7f6f5",
          100: "#e7e4e1",
          200: "#cfc9c3",
          300: "#a89e95",
          400: "#7d7268",
          500: "#5c5248",
          600: "#453c34",
          700: "#342c26",
          800: "#241e19",
          900: "#1c1917",
          950: "#13100e",
        },
      },
      boxShadow: {
        soft: "0 1px 2px rgba(28,25,23,0.04), 0 4px 16px -4px rgba(28,25,23,0.08)",
        card: "0 1px 3px rgba(28,25,23,0.06), 0 8px 24px -8px rgba(28,25,23,0.10)",
        "card-hover": "0 2px 6px rgba(28,25,23,0.08), 0 16px 32px -12px rgba(166,99,22,0.18)",
        gold: "0 4px 14px -4px rgba(166,99,22,0.35)",
      },
      keyframes: { "gem-in": { from: { opacity: "0", transform: "scale(1.12) rotate(9deg)" } } },
      animation: { "gem-in": "gem-in .6s cubic-bezier(.2,.8,.2,1)" },
      backgroundImage: {
        "sidebar-sheen": "linear-gradient(180deg, rgba(234,184,104,0.08) 0%, rgba(28,25,23,0) 30%)",
      },
    },
  },
  plugins: [],
};

export default config;
