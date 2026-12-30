/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        rg: {
          canvas: "#F4F8FF",
          surface: "#FFFFFF",
          primary: "#2563EB",
          blue: "#E0F2FE",
          "blue-soft": "#F0F9FF",
          "blue-accent": "#2563EB",
          lavender: "#EDE9FE",
          "lavender-soft": "#F5F3FF",
          "lavender-accent": "#6D28D9",
          mint: "#DCFCE7",
          "mint-soft": "#F0FDF4",
          "mint-accent": "#15803D",
          ink: "#1E293B",
          muted: "#64748B",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      boxShadow: {
        glass: "0 10px 32px rgba(30, 41, 59, 0.055), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
        "glass-strong":
          "0 16px 42px rgba(30, 41, 59, 0.085), inset 0 1px 0 rgba(255, 255, 255, 0.95)",
        "glass-hover":
          "0 14px 36px rgba(37, 99, 235, 0.085), inset 0 1px 0 rgba(255, 255, 255, 0.95)",
      },
      borderRadius: {
        "2xl": "1rem",
        "3xl": "1.35rem",
      },
    },
  },
  plugins: [],
};
