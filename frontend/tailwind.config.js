/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        canvas: "#070B12",
        surface: "#0F172A",
        risk: {
          low: "#10B981",
          moderate: "#F59E0B",
          high: "#F97316",
          severe: "#EF4444",
          notravel: "#A855F7",
        },
      },
    },
  },
  plugins: [],
};
