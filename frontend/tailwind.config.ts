import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // VoiceSakhi — Warm neutral ramp (Unslop warm light)
        canvas: {
          ground: '#f7f4ee',    // Page background — warm paper
          card: '#fdfbf7',      // Card / surface
          raised: '#efe9df',    // Raised / active row / input bg
          border: 'rgba(31, 27, 22, 0.08)', // Hairline — primary text at 8%
        },
        // Forest green — the accent from a health register binding
        forest: {
          50: '#f0f7f4',
          100: '#dceee5',
          200: '#bcdccb',
          600: '#1b7858',
          700: '#156147',
          800: '#0f4c37',   // Brand primary / accent
          900: '#0a3627',
        },
        // Warm earth text roles — three roles only
        earth: {
          primary: '#1f1b16',   // Primary text
          secondary: '#5e554a', // Secondary text / labels
          muted: '#7b7266',     // Muted / meta / captions
        },
        // Semantic — toned to sit inside warm ramp
        positive: '#16a34a',
        negative: '#dc2626',
        warning: '#d97706',
      },
      borderRadius: {
        'xs': '4px',
        'sm': '6px',
        'DEFAULT': '8px',
        'md': '10px',
        'lg': '14px',
        'xl': '16px',
        '2xl': '20px',
      },
      fontFamily: {
        sans: [
          '"DM Sans"',
          '"Noto Sans Telugu"',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          '"SF Mono"',
          'Menlo',
          'monospace',
        ],
      },
      fontSize: {
        // Unslop type scale
        'xs': ['0.75rem', { lineHeight: '1rem' }],       // 12/16
        'sm': ['0.8125rem', { lineHeight: '1.25rem' }],   // 13/20
        'base': ['0.875rem', { lineHeight: '1.375rem' }], // 14/22
        'lg': ['1rem', { lineHeight: '1.5rem' }],         // 16/24
        'xl': ['1.125rem', { lineHeight: '1.75rem' }],    // 18/28
        '2xl': ['1.5rem', { lineHeight: '1.15' }],        // 24 — page title mobile
        '3xl': ['1.875rem', { lineHeight: '1.15' }],      // 30 — page title
        '4xl': ['2.5rem', { lineHeight: '1.06' }],        // 40 — hero mobile
        '5xl': ['3.5rem', { lineHeight: '1.04' }],        // 56 — hero desktop
      },
      boxShadow: {
        'xs': '0 1px 2px rgba(0,0,0,0.05)',
        'sm': '0 2px 8px rgba(0,0,0,0.06)',
        'md': '0 8px 24px rgba(0,0,0,0.06)',
      },
      transitionTimingFunction: {
        'smooth': 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      transitionDuration: {
        '120': '120ms',
        '160': '160ms',
        '300': '300ms',
      },
    },
  },
  plugins: [],
};

export default config;
