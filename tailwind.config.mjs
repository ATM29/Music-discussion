/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0a0612',
        panel: '#171028',
        edge: '#33235a',
        neon: '#c6ff4a',
        grape: '#a855f7',
        hot: '#ff3d8b',
        aqua: '#2de2e6',
        sun: '#ffb020',
      },
      fontFamily: {
        display: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 44px -8px rgba(198,255,74,0.5)',
        'glow-hot': '0 0 44px -8px rgba(255,61,139,0.5)',
        'glow-violet': '0 0 44px -8px rgba(168,85,247,0.55)',
        vinyl: '0 30px 60px -20px rgba(0,0,0,0.9)',
      },
      keyframes: {
        spinSlow: { from: { transform: 'rotate(0deg)' }, to: { transform: 'rotate(360deg)' } },
        pulseSoft: {
          '0%,100%': { opacity: '0.55', transform: 'scale(1)' },
          '50%': { opacity: '1', transform: 'scale(1.06)' },
        },
        riseIn: {
          from: { opacity: '0', transform: 'translateY(14px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        ticker: {
          from: { transform: 'translateX(0)' },
          to: { transform: 'translateX(-50%)' },
        },
        aurora: {
          '0%,100%': { transform: 'translate3d(0,0,0) scale(1)' },
          '33%': { transform: 'translate3d(4%,-3%,0) scale(1.12)' },
          '66%': { transform: 'translate3d(-3%,2%,0) scale(1.05)' },
        },
        gradientShift: {
          '0%,100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        floatY: {
          '0%,100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        popIn: {
          from: { opacity: '0', transform: 'scale(0.94) translateY(8px)' },
          to: { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
      },
      animation: {
        'spin-slow': 'spinSlow 8s linear infinite',
        'spin-slow-paused': 'spinSlow 8s linear infinite',
        'pulse-soft': 'pulseSoft 2.4s ease-in-out infinite',
        'rise-in': 'riseIn 0.55s cubic-bezier(0.22,1,0.36,1) both',
        ticker: 'ticker 26s linear infinite',
        aurora: 'aurora 22s ease-in-out infinite',
        'gradient-x': 'gradientShift 7s ease infinite',
        'float-y': 'floatY 6s ease-in-out infinite',
        'pop-in': 'popIn 0.45s cubic-bezier(0.22,1,0.36,1) both',
      },
    },
  },
  plugins: [],
};
