/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        tm: {
          canvas: 'var(--bg-canvas)',
          sidebar: 'var(--bg-sidebar)',
          surface: 'var(--bg-surface)',
          elevated: 'var(--bg-elevated)',
          border: 'var(--border-subtle)',
          accent: 'var(--accent)',
          secondary: 'var(--accent-secondary)',
          bull: 'var(--bull)',
          bear: 'var(--bear)',
          warn: 'var(--warn)',
        },
      },
    },
  },
  plugins: [],
}
