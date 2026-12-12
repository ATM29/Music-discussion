/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#08070c',
        panel: '#12101a',
        edge: '#241f33',
        neon: '#b6ff3f',
        grape: '#8b5cf6',
        hot: '#ff4d8d',
      },
      fontFamily: {
        display: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 40px -8px rgba(182,255,63,0.45)',
        vinyl: '0 30px 60px -20px rgba(0,0,0,0.9)',
      },
      keyframes: {
        spinSlow: { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } },
        pulseSoft: {
          '0%,100%': { opacity: '0.55', transform: 'scale(1)' },
          '50%': { opacity: '1', transform: 'scale(1.06)' },
        },
        riseIn: {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        ticker: {
          from: { transform: 'translateX(0)' },
          to: { transform: 'translateX(-50%)' },
        },
      },
      animation: {
        'spin-slow': 'spinSlow 8s linear infinite',
        'spin-slow-paused': 'spinSlow 8s linear infinite',
        'pulse-soft': 'pulseSoft 2.4s ease-in-out infinite',
        'rise-in': 'riseIn 0.4s ease-out both',
        ticker: 'ticker 26s linear infinite',
      },
    },
  },
  plugins: [],
};
