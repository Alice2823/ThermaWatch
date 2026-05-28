/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        "bg-primary": "var(--bg-primary)",
        "bg-secondary": "var(--bg-secondary)",
        "bg-card": "var(--bg-card)",
        "border-card": "var(--border-card)",
        "accent-primary": "var(--accent-primary)",
        "accent-safe": "var(--accent-safe)",
        "accent-warning": "var(--accent-warning)",
        "accent-critical": "var(--accent-critical)",
        "glass-bg": "var(--glass-bg)",
        "glass-border": "var(--glass-border)",
      },
      fontFamily: {
        sans: ["var(--font-primary)"],
        mono: ["var(--font-mono)"],
      },
      backdropBlur: {
        xs: "2px",
        glass: "var(--glass-blur)",
      },
      borderRadius: {
        card: "var(--card-radius)",
      },
      spacing: {
        sidebar: "var(--sidebar-width)",
        "card-gap": "var(--card-gap)",
      },
      boxShadow: {
        glass: "var(--glass-shadow)",
      },
      backgroundOpacity: {
        glass: "0.05",
      },
    },
  },
  plugins: [],
};
