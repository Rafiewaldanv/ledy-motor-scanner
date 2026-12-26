/** @type {import('tailwindcss').Config} */
// Token warna ada di src/index.css, satu kelas benar di tema terang dan gelap.
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Poppins', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      colors: {
        canvas: 'var(--canvas)',
        surface: 'var(--surface)',
        elevated: 'var(--elevated)',
        tint: 'var(--tint)',
        line: 'var(--border)',
        control: 'var(--control)',
        ink: 'var(--text)',
        sub: 'var(--text-sub)',
        pasti: 'var(--pasti)',
        waspada: 'var(--waspada)',
        bahaya: 'var(--bahaya)',
        brand: 'var(--brand)',
        brandText: 'var(--brand-text)',
        action: { DEFAULT: '#C2410C', hover: '#9A3412' },
        danger: { DEFAULT: '#B91C1C', hover: '#991B1B' },
        navy: '#1E293B',
        navySoft: '#334155',
      },
      borderRadius: { md: '10px', card: '14px' },
    },
  },
  plugins: [],
};
