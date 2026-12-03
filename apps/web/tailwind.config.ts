import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        ink: '#17211b',
        muted: '#647169',
        canvas: '#f5f7f4',
        forest: '#1f6b4c',
        lime: '#d8ef9f',
      },
      boxShadow: {
        card: '0 12px 40px rgba(31, 51, 40, 0.06)',
      },
    },
  },
  plugins: [],
} satisfies Config;
