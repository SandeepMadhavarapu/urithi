/**
 * Chaos tests: try to break the family app the way a curious stranger, a careless user or a cheap phone would.
 * Every check fails on any uncaught error, any crash screen, or a layout wider than the screen.
 */
import { expect, test, type Page } from "@playwright/test";

const PAGES = ["/", "/start", "/check", "/verify", "/privacy", "/terms", "/plan/demo-amina-30k-200k", "/plan/demo-amina-30k-200k/pack", "/plan/demo-otieno-ufaa", "/plan/no-such-case", "/plan/%3Cscript%3E", "/nope"];
const WIDTHS = [320, 360, 414, 768, 1280];
const STORAGE_KEYS = ["urithi_cases_v2", "urithi_cases_v1", "urithi_consent_v1", "urithi_verify_v1", "urithi_vault_demo_v1", "urithi.akp.tourSeen.v1"];
const GARBAGE = [
  "not json", "{", "null", "[]", "{}", "1", '"x"', "[null,1,\"x\",{}]", '{"__proto__":{"isAdmin":true}}',
  JSON.stringify([{ id: "<img src=x onerror=alert(1)>", tier: "nope", county: 5, deathMonth: "9999-99", docs: "x" }]),
  JSON.stringify({ cases: [{ id: "a".repeat(5000) }] }), "x".repeat(500_000),
];

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource.*404/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  return errors;
}

async function assertHealthy(page: Page, label: string) {
  await expect(page.locator("body"), label).not.toContainText(/Application error|Internal Server Error|Unhandled Runtime Error/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${label}: page is ${overflow}px wider than the screen`).toBeLessThanOrEqual(1);
}

test.describe.configure({ mode: "parallel" });
test.beforeEach(({}, info) => test.skip(info.project.name !== "chromium", "chaos runs once, on desktop Chrome with phone-sized viewports"));

test("every page, at every screen size, in both languages: no errors, nothing wider than the screen", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watch(page);
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 800 });
    for (const p of PAGES) {
      await page.goto(p);
      await assertHealthy(page, `${p} @${w}px EN`);
      const toggle = page.getByRole("button", { name: /Kiswahili/ }).first();
      if (await toggle.isVisible().catch(() => false)) {
        await toggle.click();
        await assertHealthy(page, `${p} @${w}px SW`);
      }
    }
  }
  expect(errors).toEqual([]);
});

test("tampered or corrupted saved data never crashes any page", async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watch(page);
  await page.goto("/");
  for (const g of GARBAGE) {
    await page.evaluate(
      ([keys, value]) => {
        for (const k of keys as string[]) {
          try {
            localStorage.setItem(k, value as string);
          } catch {
            /* quota: fine */
          }
        }
      },
      [STORAGE_KEYS, g],
    );
    for (const p of ["/", "/start", "/check", "/verify", "/privacy", "/plan/demo-amina-30k-200k"]) {
      await page.goto(p);
      await assertHealthy(page, `${p} with storage = ${g.slice(0, 30)}`);
    }
  }
  expect(errors).toEqual([]);
});

for (const SEED of [42, 7, 2026]) test(`a monkey mashing every control with nasty input never breaks the guide (seed ${SEED})`, async ({ page }) => {
  test.setTimeout(900_000);
  await page.addInitScript(() => {
    window.print = () => undefined; // the print dialog would freeze an automated browser
  });
  const errors = watch(page);
  let seed = SEED;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const nasty = ["<script>alert(1)</script>", "'; drop table payouts; --", "😀🇰🇪", "0", "-1", "99999999999999999999", "1e309", "   ", "\u202e", "a".repeat(3000), "2099-12", "1900-01"];
  for (const start of ["/start", "/check", "/verify", "/"]) {
    await page.goto(start);
    for (let i = 0; i < 80; i++) {
      const controls = page.locator("button:visible, a[href^='/']:visible, input:visible, select:visible, textarea:visible, [role=radio]:visible, label:visible");
      const n = await controls.count();
      if (!n) break;
      const c = controls.nth(Math.floor(rnd() * n));
      const tag = await c.evaluate((el) => `${el.tagName}:${(el as HTMLInputElement).type ?? ""}`, undefined, { timeout: 1000 }).catch(() => "");
      try {
        if (tag.startsWith("INPUT:text") || tag.startsWith("INPUT:search") || tag.startsWith("INPUT:tel") || tag.startsWith("TEXTAREA") || tag.startsWith("INPUT:number")) {
          await c.fill(nasty[Math.floor(rnd() * nasty.length)]!, { timeout: 1000 });
        } else if (tag.startsWith("INPUT:month") || tag.startsWith("INPUT:date")) {
          await c.fill(rnd() < 0.5 ? "2099-12" : "1900-01", { timeout: 1000 });
        } else if (tag.startsWith("SELECT")) {
          const opts = await c.locator("option").count();
          await c.selectOption({ index: Math.floor(rnd() * opts) }, { timeout: 1000 });
        } else if (tag.startsWith("INPUT:file")) {
          await c.setInputFiles({ name: "evil.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n/JavaScript (alert(1))\n/OpenAction") }, { timeout: 1000 });
        } else {
          await c.click({ timeout: 1000, noWaitAfter: true });
          if (rnd() < 0.15) await c.dblclick({ timeout: 1000 }).catch(() => undefined);
        }
      } catch {
        /* element went away mid-action: that's fine, keep mashing */
      }
      if (rnd() < 0.05) await page.goBack().catch(() => undefined);
      await assertHealthy(page, `monkey step ${i} from ${start} at ${page.url()}`);
    }
  }
  expect(errors).toEqual([]);
});
