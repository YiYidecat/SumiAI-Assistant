/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{html,ts}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      // ── Design token colours (from CSS variables) ──────────────────────────
      colors: {
        border:      'hsl(var(--border))',
        input:       'hsl(var(--input))',
        ring:        'hsl(var(--ring))',
        background:  'hsl(var(--background))',
        foreground:  'hsl(var(--foreground))',
        primary: {
          DEFAULT:    'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT:    'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT:    'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT:    'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        sidebar: {
          DEFAULT:    'hsl(var(--sidebar))',
          foreground: 'hsl(var(--sidebar-foreground))',
          active:     'hsl(var(--sidebar-active))',
          border:     'hsl(var(--sidebar-border))',
        },
        'accent-teal': 'hsl(var(--brand-teal))',
        'light-bg':    'hsl(var(--page-background))',
        // ── ITU brand colours (static, not theme-switched) ────────────────
        'itu-navy':    '#004d6b',
        'itu-blue':    '#009cd5',
        'itu-mid':     '#0076a1',
        'itu-dark':    '#07596f',
        'itu-teal':    '#0091b6',
        // ── Neutral palette used across components ────────────────────────
        'itu-muted':   '#AEBDC3',
        'itu-border':  '#d8e6eb',
        'itu-light':   '#d9edf5',
        'itu-panel':   '#D1EBF5',
        'itu-text':    '#1b2b32',
        'itu-caption': '#263b43',
      },

      // ── Font families ──────────────────────────────────────────────────────
      fontFamily: {
        gibson: ['Gibson', 'Arial', 'Helvetica Neue', 'Arial', 'sans-serif'],
      },

      // ── Border radius ──────────────────────────────────────────────────────
      borderRadius: {
        lg:   'var(--radius)',
        xl:   'calc(var(--radius) + 0.25rem)',
        '2xl':'calc(var(--radius) + 0.5rem)',
        pill: '99rem',
      },

      // ── Box shadows ────────────────────────────────────────────────────────
      boxShadow: {
        soft:    '0 10px 30px -20px hsl(var(--shadow-color) / 0.35)',
        input:   '0 12px 28px -18px hsl(var(--shadow-color) / 0.45)',
        'itu-sm':'0 0.2rem 0.55rem #00baff1f',
        'itu-md':'0 0.5rem 1.25rem hsl(var(--shadow-color) / 0.14)',
        'itu-send':'0 0.2rem 0.5rem rgb(0 145 182 / 0.32)',
        'itu-send-hover':'0 0.3rem 0.7rem rgb(0 145 182 / 0.42)',
      },

      // ── Spacing extras ─────────────────────────────────────────────────────
      spacing: {
        '4.5': '1.125rem',
        '13':  '3.25rem',
        '15':  '3.75rem',
        '18':  '4.5rem',
        '22':  '5.5rem',
        '36':  '9rem',
      },

      // ── Min/max heights ────────────────────────────────────────────────────
      minHeight: {
        '14': '3.5rem',
        '15': '3.875rem',
      },

      // ── Gradient stops for ITU AI logo text ───────────────────────────────
      backgroundImage: {
        'itu-ai-gradient': 'linear-gradient(90deg, #004d6b 0%, #009cd5 100%)',
      },
    },
  },
  plugins: [],
}
