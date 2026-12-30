/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        rg: {
          canvas: "#F6F8FC",
          blue: "#DBEAFE",
          "blue-accent": "#2563EB",
          lavender: "#EDE9FE",
          "lavender-accent": "#6D28D9",
          mint: "#D1FAE5",
          "mint-accent": "#047857",
          ink: "#0F172A",
          muted: "#475569",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
    },
  },
  plugins: [],
};
