# Urithi site and 16-screen prototype

Designed in Figma Make ("Night & Brass"), adapted here to build as one self-contained HTML file
(hash routes, inlined fonts and images). Synthetic data only; nothing contacts a registry or a payment system.

```
cd site
npm install
npm run dev
npm run build   # dist/index.html
```

The full rules-engine demo (claims, fraud checks, two-person approval, payout state machine) lives in the main app; its single-file build is `npm run build:demo` at the repo root.
