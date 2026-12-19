import { NextResponse, type NextRequest } from "next/server";
import { MemoryRateLimitStore, clientIp, rateLimitConfig, rateLimitHeaders, type RateLimitConfig } from "@/lib/security/rate-limit";

// Per-visitor page limit, in Urithi's own code so it works on any host. Each server instance keeps its own
// buckets in memory: exact on a single server, a per-instance cap on serverless. The money routes use the
// shared database limiter as well (app/api/payouts). A family needs a few dozen page views for a whole claim.
let limits: RateLimitConfig;
try {
  limits = rateLimitConfig(process.env);
} catch (e) {
  console.error(JSON.stringify({ event: "rate_limit_config_invalid", message: (e as Error).message }));
  limits = rateLimitConfig();
}
const pageBuckets = new MemoryRateLimitStore();

const TOO_MANY = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Please wait</title>
<body style="font-family:system-ui,sans-serif;background:#0e0c0a;color:#f2ede4;max-width:32rem;margin:15vh auto;padding:0 1.5rem;line-height:1.5">
<h1 style="font-weight:500">Please wait a moment</h1><p>Too many requests came from this connection. Try again in a minute.</p>
<p lang="sw">Maombi mengi sana yametoka kwenye muunganisho huu. Jaribu tena baada ya dakika moja.</p></body></html>`;

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/**
 * Per-request nonce Content-Security-Policy.
 * The CSP is set on the REQUEST headers too: Next.js reads the nonce from there
 * and stamps it onto its own inline bootstrap scripts. Without that, a strict
 * script-src blocks hydration and the app renders but never becomes interactive.
 * (Pages are rendered dynamically — see `dynamic = "force-dynamic"` in app/layout.tsx.)
 */
/** The two self-contained lab pages (public/labs) carry their own inline script and styles. */
const LAB_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "connect-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export async function middleware(request: NextRequest) {
  // Pages are read-only: the family guide has no server forms or server actions, so anything but
  // GET/HEAD to a page is refused. API routes keep their own method checks.
  let limitHeaders: Record<string, string> = {};
  if (limits.enabled) {
    const ip = clientIp((n) => request.headers.get(n), limits.ipHeader, limits.ipHops);
    // No trustworthy address (no proxy in front): skip the page limit rather than lump every visitor into
    // one bucket that a single flood could fill. Deployments must sit behind a proxy that sets the header
    // (Vercel, nginx, a load balancer): see docs/SELF-HOSTING.md.
    if (ip) {
      const d = await pageBuckets.hit(ip, limits.page, Date.now());
      if (!d.allowed) {
        console.warn(JSON.stringify({ event: "rate_limited", scope: "page", path: request.nextUrl.pathname }));
        return new NextResponse(request.method === "HEAD" ? null : TOO_MANY, {
          status: 429,
          headers: { ...rateLimitHeaders(d, limits.page), "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
      limitHeaders = rateLimitHeaders(d, limits.page);
    }
  }
  if (!request.nextUrl.pathname.startsWith("/api/") && !["GET", "HEAD"].includes(request.method)) {
    return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD", ...limitHeaders } });
  }
  if (request.nextUrl.pathname.startsWith("/labs/")) {
    const res = NextResponse.next();
    res.headers.set("Content-Security-Policy", LAB_CSP);
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("Referrer-Policy", "no-referrer");
    for (const [k, v] of Object.entries(limitHeaders)) res.headers.set(k, v);
    return res;
  }
  const nonce = generateNonce();
  const isDev = process.env.NODE_ENV !== "production";

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  // OWASP Secure Headers: other sites can't load our pages' resources, and no legacy cross-domain policies.
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
  );
  for (const [k, v] of Object.entries(limitHeaders)) response.headers.set(k, v);
  return response;
}

export const config = {
  matcher: [
    {
      source:
        "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
