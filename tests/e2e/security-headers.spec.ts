import { expect, test } from "@playwright/test";

/** Every page response must carry the full set of security headers (OWASP Secure Headers Project). */
test("pages send the security headers and a nonce-based script policy", async ({ request }) => {
  for (const path of ["/", "/start", "/privacy", "/verify"]) {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["cross-origin-opener-policy"]).toBe("same-origin");
    expect(h["cross-origin-resource-policy"]).toBe("same-origin");
    expect(h["x-permitted-cross-domain-policies"]).toBe("none");
    expect(h["permissions-policy"]).toContain("camera=()");
    const csp = h["content-security-policy"];
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    for (const d of ["default-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) {
      expect(csp).toContain(d);
    }
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  }
});

test("payout callback routes don't exist while payouts are switched off", async ({ request }) => {
  const res = await request.post("/api/payouts/daraja/status-result/anything", { data: {} });
  expect(res.status()).toBe(404);
});
