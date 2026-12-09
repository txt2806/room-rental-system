import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eaf4f0",
          100: "#d1e8df",
          200: "#a5d3c2",
          300: "#72b79f",
          400: "#42967c",
          500: "#267a62",
          600: "#1b5e4b",
          700: "#164d3e",
          800: "#134034",
          900: "#0f3229",
          DEFAULT: "#1b5e4b",
        },
        surface: {
          50: "#fafaf8",
          100: "#f8f7f4",
          200: "#e6e3dc",
          800: "#28302d",
          900: "#161b19",
          950: "#0d1110",
        },
      },
      borderRadius: {
        lg: "0.875rem",
        xl: "1.125rem",
        "2xl": "1.5rem",
        "3xl": "2rem",
      },
      fontFamily: {
        sans: ["var(--font-body)", "Arial", "sans-serif"],
        display: ["var(--font-display)", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
