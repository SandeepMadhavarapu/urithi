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

test("attacker probes find nothing to inject into or redirect through", async ({ page, request, baseURL }) => {
  // A script in the URL is shown as text at most, never run.
  let ran = false;
  page.on("dialog", async (d) => { ran = true; await d.dismiss(); });
  await page.goto("/plan/%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E");
  await page.goto("/start?next=%3Cscript%3Ealert(1)%3C/script%3E");
  expect(ran).toBe(false);

  // No open redirects to other sites.
  for (const path of ["//evil.example", "/\\evil.example", "/start?redirect=https://evil.example"]) {
    const res = await request.get(`${baseURL}${path}`, { maxRedirects: 0 });
    const location = res.headers()["location"] ?? "";
    // A redirect may only stay on this site: a single-slash path, never "//host", "/\\host" or a full URL elsewhere.
    expect(location === "" || /^\/(?![\/\\])/.test(location) || location.startsWith(baseURL!)).toBe(true);
  }

  // Pages can't be changed by other HTTP methods, and there is a published way to report problems.
  expect((await request.post("/start", { data: "x" })).status()).not.toBe(200);
  const sec = await request.get("/.well-known/security.txt");
  expect(sec.status()).toBe(200);
  expect(await sec.text()).toContain("Contact: mailto:");
});

test("health check answers for load balancers and reveals nothing", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true, database: "none" });
  expect(res.headers()["cache-control"]).toBe("no-store");
});

test("metrics stay hidden unless a token is configured", async ({ request }) => {
  const res = await request.get("/api/metrics", { headers: { Authorization: "Bearer guess" } });
  expect(res.status()).toBe(404);
  expect(res.headers()["cache-control"]).toBe("no-store");
});

test("a crafted router-state header can't make a page crash", async ({ request }) => {
  for (const tree of ["%5B%22%22%5D", "garbage", "%E0%A4%A"]) {
    const res = await request.get("/", { headers: { RSC: "1", "Next-Router-State-Tree": tree } });
    expect(res.status(), tree).toBeLessThan(500);
  }
});
