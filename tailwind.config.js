/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html'],
  theme: {
    extend: {
      colors: {
        sunlit: {
          gold: '#FFD53D',
          goldDeep: '#F7C325',
          butter: '#FFF6D6',
          cream: '#FDFBF3',
          ink: '#141414',
          obsidian: '#13120F',
          obsidianCard: '#1D1C17',
          obsidianElev: '#26241E',
          border: '#EFE8D5',
          borderDark: '#2F2C23'
        }
      },
      fontFamily: {
        sans: ['var(--app-font, "Google Sans", "Plus Jakarta Sans", system-ui, sans-serif)'],
        mono: ['"IBM Plex Mono"', 'monospace']
      }
    }
  },
  plugins: []
};
