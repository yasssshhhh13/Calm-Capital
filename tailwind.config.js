/** @type {import('tailwindcss').Config} */

// Semantic colour tokens are CSS variables (see src/index.css :root / .dark),
// so one class such as `bg-panel` or `text-ink` themes itself in light and dark.
const v = (name) => `rgb(var(--cc-${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica", "Arial", "sans-serif"],
        display: ['"Inter Tight"', "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        // Numbers use Inter with tabular figures (see .font-mono in index.css)
        mono: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        // ── Semantic tokens (theme-aware) ──
        canvas: v("canvas"),     // app background
        panel: v("panel"),       // cards / surfaces
        "panel-2": v("panel-2"), // raised / hover surface
        line: v("line"),         // hairline borders
        ink: v("ink"),           // primary text
        muted: v("muted"),       // secondary text
        subtle: v("subtle"),     // tertiary text / captions
        brand: { DEFAULT: v("brand"), soft: v("brand-soft") },
        up: v("up"),             // gains / positive
        down: v("down"),         // losses / negative
        warn: v("warn"),

        // ── Slate half-steps used across the codebase that Tailwind lacks ──
        // (classes like text-slate-455 / border-slate-150 previously rendered
        //  with NO colour at all)
        slate: {
          150: "#eaeff5",
          205: "#e0e7ef",
          250: "#d7dee8",
          350: "#b0bccb",
          405: "#91a0b5",
          450: "#7d8aa1",
          455: "#7a879e",
          550: "#566377",
          555: "#546175",
          605: "#465366",
          650: "#3c4a5e",
          655: "#3e4a5d",
          750: "#283548",
          805: "#1d283a",
          850: "#172033",
          855: "#162032",
        },
      },
      borderRadius: {
        // Calmer, more institutional corners (were 16px / 24px)
        "2xl": "0.875rem",
        "3xl": "1.125rem",
      },
      boxShadow: {
        card: "0 1px 2px rgb(16 24 40 / 0.04), 0 1px 3px rgb(16 24 40 / 0.06)",
        "card-hover": "0 4px 12px rgb(16 24 40 / 0.08), 0 2px 4px rgb(16 24 40 / 0.04)",
        pop: "0 12px 32px rgb(16 24 40 / 0.14)",
      },
      letterSpacing: {
        tightest: "-0.035em",
      },
    },
  },
  plugins: [],
};
