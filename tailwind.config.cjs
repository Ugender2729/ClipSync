/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["system-ui", "ui-sans-serif", "sans-serif"],
      },
      colors: {
        brand: {
          500: "#38bdf8",
          600: "#0ea5e9",
          700: "#0284c7",
        },
      },
    },
  },
  plugins: [],
};

