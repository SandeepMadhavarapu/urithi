import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Calm ink-and-sand palette. Deliberately avoids any telecom brand colours.
        urithi: {
          50: "#f3f6fa",
          100: "#e4eaf2",
          200: "#c9d4e3",
          300: "#9fb1c9",
          400: "#6f86a6",
          500: "#4d6585",
          600: "#3a506e",
          700: "#2c3f59",
          800: "#1f2f45",
          900: "#132034",
          950: "#0b1422",
        },
        // Urithi Verify "night" palette (Stitch design system): indigo-black, frosted glass, gold for money.
        ug: {
          indigo: "#5B4BC4",
          deep: "#06051A",
          ink: "#F3F1FF",
          muted: "#A9A3D6",
          line: "#2B284D",
          lilac: "#1B1840",
          cotton: "#0C0A24",
          card: "#141233",
          turmeric: "#C9A54A",
          gold: "#E3C46F",
          leaf: "#D9B95C",
          kanga: "#D96B78",
          violet: "#6D5BD0",
        },
        uv: {
          navy: "#0E1626",
          ink: "#16213a",
          card: "#1c2944",
          sand: "#F4EDE1",
          gold: "#E8B44C",
          emerald: "#1FA971",
          coral: "#E7615A",
        },
        sand: {
          50: "#fbf9f5",
          100: "#f5f1e8",
          200: "#ebe3d2",
          300: "#dccfb3",
        },
      },
      fontFamily: {
        display: ['"Geist Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
        verify: ['"Geist Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
        proverb: ['"Newsreader"', "Georgia", "serif"],
        sans: [
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        serif: ["ui-serif", "Georgia", "Cambria", "Times New Roman", "serif"],
      },
    },
  },
  plugins: [],
};

export default config;
