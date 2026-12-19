import type { NextConfig } from "next";

// Static security headers. The per-request nonce CSP lives in middleware.ts.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Self-hosting (Docker, a VM, Kubernetes): NEXT_OUTPUT=standalone builds a minimal server bundle in
  // .next/standalone. Left off for Vercel builds. See docs/SELF-HOSTING.md.
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
  // Put title, description and share previews in <head> for every visitor, not only known bots,
  // so WhatsApp, SMS apps and search engines all see them.
  htmlLimitedBots: /.*/,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
