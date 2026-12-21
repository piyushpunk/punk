/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      screens: {
        sm: '640px',
        md: '768px',
        nav: '920px', // full nav row fits from here up (compact spacing below lg)
        lg: '1024px',
        xl: '1280px',
      },
      colors: {
        // Palette is mirrored from CSS variables in src/index.css — keep both in sync.
        // ── Monochrome palette roles ───────────────────────────────────────
        // base (white, ~60%): page bg, cards, default sections
        'bg-primary': '#FFFFFF',
        // secondary (gray, ~25%): alt sections, borders, inputs, dividers
        'bg-secondary': '#E5E5E5',
        'bg-alt': '#E5E5E5',
        // primary (black, ~10-15%): headings, nav text, buttons, footer bg
        olive: {
          DEFAULT: '#111111',
          deep: '#000000',
          darkest: '#000000',
        },
        // highlight (black, ~5%): sale badges, new tags, active states ONLY.
        highlight: {
          DEFAULT: '#111111',
          deep: '#111111',
        },
        // ── Semantic aliases (historic names, now monochrome) ─────────────
        ink: '#000000', // black — the "text ink" of the palette
        'ink-soft': '#4D4D4D', // neutral gray ≥7:1 on white AND gray — safe body text everywhere
        accent: '#111111', // sale price/error text — black
        graphite: '#000000', // black, kept as alias
        'line-soft': '#CCCCCC',
        // one-off decorative tint (mega-menu arrow on light headers) — not for text
      },
      fontFamily: {
        // Wordmark font — swap here (and in index.css) when the final logo font arrives.
        wordmark: ['Anton', 'Archivo Black', 'Impact', 'sans-serif'],
        body: ['Sora', 'Inter', 'system-ui', 'sans-serif'],
      },
      maxWidth: {
        shell: '80rem',
      },
    },
  },
  plugins: [],
}
