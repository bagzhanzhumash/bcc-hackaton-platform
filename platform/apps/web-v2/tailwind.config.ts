import type { Config } from 'tailwindcss';

/** Цвет из CSS-переменной с поддержкой прозрачности: bg-ink/10 и т.п. Токены — в src/styles/index.css. */
const v = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: v('canvas'),
        surface: v('surface'),
        sunken: v('sunken'),
        line: { DEFAULT: v('line'), strong: v('line-strong') },
        ink: { DEFAULT: v('ink'), 2: v('ink-2'), 3: v('ink-3') },
        board: { DEFAULT: v('board'), 2: v('board-2'), 3: v('board-3'), ink: v('board-ink'), mute: v('board-mute') },
        cobalt: { DEFAULT: v('cobalt'), hover: v('cobalt-hover'), soft: v('cobalt-soft'), ink: v('cobalt-ink') },
        beacon: v('beacon'),
        critical: { DEFAULT: v('critical'), soft: v('critical-soft'), ink: v('critical-ink') },
        high: { DEFAULT: v('high'), soft: v('high-soft'), ink: v('high-ink') },
        medium: { DEFAULT: v('medium'), soft: v('medium-soft'), ink: v('medium-ink') },
        low: { DEFAULT: v('low'), soft: v('low-soft'), ink: v('low-ink') },
        ok: { DEFAULT: v('ok'), soft: v('ok-soft'), ink: v('ok-ink') },
      },
      fontFamily: {
        sans: ['"Onest Variable"', 'Onest', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        '2xs': ['11px', { lineHeight: '14px' }],
        xs: ['12px', { lineHeight: '16px' }],
        sm: ['13px', { lineHeight: '18px' }],
        base: ['14px', { lineHeight: '20px' }],
        md: ['15px', { lineHeight: '22px' }],
        lg: ['17px', { lineHeight: '24px' }],
        xl: ['20px', { lineHeight: '26px', letterSpacing: '-0.01em' }],
        '2xl': ['24px', { lineHeight: '30px', letterSpacing: '-0.015em' }],
        '3xl': ['30px', { lineHeight: '36px', letterSpacing: '-0.02em' }],
        '4xl': ['38px', { lineHeight: '44px', letterSpacing: '-0.025em' }],
      },
      borderRadius: {
        xs: '4px',
        sm: '6px',
        DEFAULT: '8px',
        md: '10px',
        lg: '12px',
        xl: '16px',
        '2xl': '22px',
      },
      boxShadow: {
        panel: '0 1px 2px rgb(14 34 56 / 0.05)',
        raised: '0 10px 28px -10px rgb(14 34 56 / 0.22)',
        overlay: '0 28px 72px -16px rgb(14 34 56 / 0.40)',
        lamp: '0 0 0 1px rgb(255 255 255 / 0.08) inset, 0 0 24px -4px var(--lamp-glow, transparent)',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        'lamp-on': {
          '0%': { opacity: '0.25', filter: 'saturate(0.2)' },
          '45%': { opacity: '1', filter: 'saturate(1.3)' },
          '100%': { opacity: '1', filter: 'saturate(1)' },
        },
        beat: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.35' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'pop-in': { from: { opacity: '0', transform: 'translate(-50%, -48%) scale(0.97)' }, to: { opacity: '1', transform: 'translate(-50%, -50%) scale(1)' } },
      },
      animation: {
        shimmer: 'shimmer 1.4s infinite',
        'lamp-on': 'lamp-on 520ms cubic-bezier(0.22, 1, 0.36, 1) both',
        beat: 'beat 1.4s ease-in-out infinite',
        'fade-in': 'fade-in 160ms ease-out both',
        'pop-in': 'pop-in 200ms cubic-bezier(0.22, 1, 0.36, 1) both',
      },
      maxWidth: { content: '1280px' },
    },
  },
  plugins: [],
} satisfies Config;
