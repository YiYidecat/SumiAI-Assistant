/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{html,ts}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        neutral: {
          50:  '#FAF9F5',
          100: '#F4F2EC',
          200: '#ECE8DF',
          300: '#DED9CD',
          400: '#B2AA9C',
          500: '#8C8375',
          600: '#6E675B',
          700: '#4B463E',
          800: '#2E2B26',
          900: '#1F1E1B',
          950: '#141310',
        },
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
        'light-bg': 'hsl(var(--page-background))',
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'PingFang SC', 'Helvetica Neue', 'Arial', 'sans-serif'],
      },
      borderRadius: {
        lg:   'var(--radius)',
        xl:   'calc(var(--radius) + 0.25rem)',
        '2xl':'calc(var(--radius) + 0.5rem)',
        pill: '99rem',
      },
      boxShadow: {
        soft:  '0 10px 30px -20px hsl(var(--shadow-color) / 0.18)',
        input: '0 12px 28px -18px hsl(var(--shadow-color) / 0.22)',
      },
      spacing: {
        '4.5': '1.125rem',
        '13':  '3.25rem',
        '15':  '3.75rem',
        '18':  '4.5rem',
        '22':  '5.5rem',
        '36':  '9rem',
      },
      minHeight: {
        '14': '3.5rem',
        '15': '3.875rem',
      },
    },
  },
  plugins: [],
}
