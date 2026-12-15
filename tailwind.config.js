/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Sora"', 'Inter', 'ui-sans-serif', 'sans-serif'],
      },
      colors: {
        ink: { DEFAULT: '#111113', 2: '#2b2b2f', muted: '#6b6b76', subtle: '#9a9aa5' },
        charcoal: { DEFAULT: '#141416', 2: '#1c1c20', 3: '#26262b', 4: '#34343a' },
        flame: { DEFAULT: '#FF5A1F', 2: '#FF7A45', dark: '#E2470F' },
        line: { DEFAULT: '#ececf0', strong: '#dcdce3' },
        canvas: '#f7f7f9',
        indigo: { brand: '#3A31D5' },
        orange: { brand: '#D0370E' },
        success: { DEFAULT: '#20C139', soft: '#e7f8ea', ink: '#13802a' },
        danger: { DEFAULT: '#e5484d', soft: '#fdecec', ink: '#b42318' },
        warning: { DEFAULT: '#f5a524', soft: '#fff4e0', ink: '#9a5b00' },
        accent: {
          DEFAULT: 'rgb(var(--accent) / <alpha-value>)',
          soft: 'rgb(var(--accent) / 0.08)',
          ink: 'rgb(var(--accent-ink) / <alpha-value>)',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,16,24,0.04), 0 1px 3px rgba(16,16,24,0.03)',
        pop: '0 12px 32px -8px rgba(16,16,24,0.18), 0 2px 6px rgba(16,16,24,0.06)',
        ring: '0 0 0 4px rgb(var(--accent) / 0.12)',
      },
      borderRadius: { xl: '14px', '2xl': '18px' },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'scale-in': { from: { opacity: '0', transform: 'scale(.97) translateY(4px)' }, to: { opacity: '1', transform: 'scale(1) translateY(0)' } },
        'slide-in-right': { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
        'slide-in-left': { from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(0)' } },
        'toast-in': { from: { opacity: '0', transform: 'translateY(8px) scale(.98)' }, to: { opacity: '1', transform: 'translateY(0) scale(1)' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        'fade-up': { from: { opacity: '0', transform: 'translateY(14px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        pulseRing: { '0%': { transform: 'scale(.9)', opacity: '.7' }, '100%': { transform: 'scale(1.6)', opacity: '0' } },
      },
      animation: {
        'fade-in': 'fade-in .18s ease-out',
        'scale-in': 'scale-in .18s cubic-bezier(.2,.8,.2,1)',
        'slide-in-right': 'slide-in-right .25s cubic-bezier(.2,.8,.2,1)',
        'slide-in-left': 'slide-in-left .25s cubic-bezier(.2,.8,.2,1)',
        'toast-in': 'toast-in .22s cubic-bezier(.2,.8,.2,1)',
        'fade-up': 'fade-up .6s cubic-bezier(.2,.8,.2,1) both',
        float: 'float 5s ease-in-out infinite',
        'pulse-ring': 'pulseRing 1.8s ease-out infinite',
      },
    },
  },
  plugins: [],
};
