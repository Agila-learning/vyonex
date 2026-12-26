/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        vyonex: {
          navy: '#14213D',
          blue: '#356DF3',
          violet: '#8055E8',
          cyan: '#35C9D0',
          bg: '#F5F7FC',
          card: '#FFFFFF',
          text: '#172033',
          muted: '#64748B',
          border: '#E5EAF3',
          success: '#16A34A',
          warning: '#F59E0B',
          error: '#DC2626',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          'Inter',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          '"Noto Sans Tamil"',
          '"Noto Sans Devanagari"',
          'sans-serif',
        ],
        heading: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Plus Jakarta Sans"',
          '"Segoe UI"',
          'Roboto',
          '"Noto Sans Tamil"',
          'sans-serif',
        ],
        display: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Plus Jakarta Sans"',
          'Inter',
          '"Segoe UI"',
          'Roboto',
          '"Noto Sans Tamil"',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
