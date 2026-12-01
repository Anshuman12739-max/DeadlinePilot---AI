/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#060916",
          900: "#0a0f24",
          800: "#101736",
          700: "#18224d",
        },
        brand: {
          purple: "#8b5cf6",
          blue: "#3b82f6",
          cyan: "#06b6d4",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      boxShadow: {
        glow: "0 0 30px -5px rgba(99, 102, 241, 0.35)",
      },
    },
  },
  plugins: [],
};

