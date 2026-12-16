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
        // Urithi "Night & Brass" palette (Stitch design system): warm black, forest-ink surfaces, brass for money.
        ug: {
          indigo: "#F2EDE4",
          deep: "#070605",
          ink: "#F2EDE4",
          muted: "#A79F92",
          line: "#262B28",
          lilac: "#1C2421",
          cotton: "#0E0C0A",
          card: "#1C2421",
          turmeric: "#B8925A",
          gold: "#D3B482",
          leaf: "#B8925A",
          kanga: "#C0614F",
          violet: "#B8925A",
          forest: "#1C2421",
        },
        // Night & Brass for the whole app (same tokens as the site, the prototype and the staff desk).
        nb: {
          night: "#0e0c0a",
          ink: "#141a17",
          forest: "#1c2421",
          line: "#262b28",
          edge: "#3a3f3b",
          ivory: "#f2ede4",
          mist: "#d6cfc3",
          sand: "#a79f92",
          brass: "#b8925a",
          "brass-hover": "#cba772",
          "brass-bg": "#261f15",
          "brass-text": "#e5cfa8",
          clay: "#c0614f",
          "clay-bg": "#2a1815",
          "clay-text": "#f0b6aa",
          sage: "#93b59a",
          "sage-bg": "#17221c",
          "sage-line": "#2f4a39",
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
