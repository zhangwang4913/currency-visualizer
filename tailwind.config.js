/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        sand:   '#F7F5F0',
        forest: { DEFAULT: '#1D6B4E', mid: '#2E9B72', soft: '#E8F4EE' },
        ruby:   { DEFAULT: '#A0271F', mid: '#D94035', soft: '#FAECEB' },
        pitch:  { DEFAULT: '#1A1A18', muted: '#6B6B5E', faint: '#9E9D92' },
        gold:   '#C4873A',
        border: { soft: 'rgba(26,26,24,0.06)', mid: 'rgba(26,26,24,0.10)' },
      },
      fontFamily: {
        sans:  ['"DM Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['"DM Serif Display"', 'ui-serif', 'Georgia', 'serif'],
      },
      letterSpacing: {
        widest2: '0.12em',
      },
    },
  },
  plugins: [],
};
