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
          bg: '#F7F8FC',
          card: '#FFFFFF',
          text: '#172033',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
