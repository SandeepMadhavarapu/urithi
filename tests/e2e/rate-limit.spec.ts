import { expect, test } from "@playwright/test";

// The server for these tests runs with RATE_LIMIT_PAGE_PER_MIN=300 (the default) and
// RATE_LIMIT_CALLBACK_PER_MIN=20 (CI sets this low so the money-route test stays quick).

test("a flood from one visitor gets 429 with Retry-After; faking addresses doesn't help; others are unaffected", async ({ request, baseURL }, info) => {
  test.skip(!/localhost|127\.0\.0\.1/.test(baseURL ?? ""), "floods only the local test server, never the live site");
  test.skip(info.project.name !== "chromium", "one run is enough: every project shares the same server buckets");
  const flood = (left: string) =>
    request.get("/privacy", { headers: { "x-forwarded-for": `${left}, 203.0.113.77` }, maxRedirects: 0 });
  const statuses: number[] = [];
  const started = Date.now();
  for (let batch = 0; batch < 7; batch++) {
    // The attacker changes the left (client-written) part every time; the proxy-added right part stays.
    const res = await Promise.all(Array.from({ length: 50 }, (_, i) => flood(`10.0.${batch}.${i}`)));
    statuses.push(...res.map((r) => r.status()));
  }
  const seen = statuses.reduce<Record<number, number>>((a, c) => ((a[c] = (a[c] ?? 0) + 1), a), {});
  expect(Object.keys(seen).every((c) => c === "200" || c === "429"), `status codes seen: ${JSON.stringify(seen)}`).toBe(true);
  // 300 in the burst, plus the steady refill (5 a second) while the flood runs.
  const elapsedS = (Date.now() - started) / 1000;
  const ok = statuses.filter((s) => s === 200).length;
  expect(ok).toBeGreaterThanOrEqual(300);
  expect(ok).toBeLessThanOrEqual(300 + Math.ceil(elapsedS * 5) + 1);
  expect(statuses.filter((s) => s === 429).length).toBe(350 - ok);
  // The bucket refills one request every 0.2 s, so check a burst rather than a single request.
  const followUp = await Promise.all(Array.from({ length: 10 }, () => flood("8.8.8.8")));
  const refused = followUp.find((r) => r.status() === 429)!;
  expect(followUp.filter((r) => r.status() === 429).length).toBeGreaterThanOrEqual(8);
  expect(Number(refused.headers()["retry-after"])).toBeGreaterThanOrEqual(1);
  expect(refused.headers()["ratelimit-policy"]).toBe("300;w=60");
  expect(await refused.text()).toMatch(/Please wait a moment/);
  // A different family is not affected.
  const family = await request.get("/privacy", { headers: { "x-forwarded-for": "203.0.113.200" } });
  expect(family.status()).toBe(200);
  expect(Number(family.headers()["ratelimit-remaining"])).toBeGreaterThanOrEqual(298);
});

test("the money route is limited before anything else, even with a wrong secret", async ({ request, baseURL }, info) => {
  test.skip(!/localhost|127\.0\.0\.1/.test(baseURL ?? ""), "floods only the local test server, never the live site");
  test.skip(info.project.name !== "chromium", "one run is enough: every project shares the same server buckets");
  const hit = () => request.post("/api/payouts/daraja/b2c-result/guessing-the-secret", { headers: { "x-forwarded-for": "198.51.100.9" }, data: {} });
  const codes: number[] = [];
  for (let i = 0; i < 25; i++) codes.push((await hit()).status());
  expect(codes.slice(0, 20).every((c) => c === 404)).toBe(true);
  expect(codes.slice(20).every((c) => c === 429)).toBe(true);
});
