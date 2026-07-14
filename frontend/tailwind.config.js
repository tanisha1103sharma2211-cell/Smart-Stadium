/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        darkBg: "#070b13",
        darkCard: "rgba(13, 20, 35, 0.75)",
        neonCyan: "#00f0ff",
        neonEmerald: "#10b981",
        neonAmber: "#f59e0b",
        neonRose: "#ef4444",
      },
      boxShadow: {
        glass: "0 8px 32px 0 rgba(0, 0, 0, 0.37)",
        neon: "0 0 15px rgba(0, 240, 255, 0.3)",
        alert: "0 0 15px rgba(239, 68, 68, 0.4)",
      },
      backdropBlur: {
        xs: "2px",
      }
    },
  },
  plugins: [],
}
