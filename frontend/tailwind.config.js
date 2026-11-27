/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        warm: {
          bg: '#F7F5F0',
          card: '#FFFFFF',
          border: '#E7E2D8',
          ink: '#1C1917',
          muted: '#78716C',
          accent: '#D97706',
        },
      },
    },
  },
  plugins: [],
}
