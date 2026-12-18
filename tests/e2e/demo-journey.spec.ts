import { test, expect } from "@playwright/test";

test("landing shows the problem, sources and disclaimers", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/M.PESA money/);
  await expect(page.getByText("KSh 3.2B")).toBeVisible();
  await expect(page.getByText(/free, independent guide/i)).toBeVisible();
  await expect(page.getByText(/never asks for an M-PESA PIN.*only real address is urithi-app.vercel.app/i)).toBeVisible();
});

test("new family: wizard → plan → tick documents → ready", async ({ page }) => {
  await page.goto("/start");
  await page.getByRole("button", { name: "Continue" }).click(); // relationship
  await page.getByLabel(/Which county/).selectOption("Kisumu");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByText("KSh 30,001 – 200,000").click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel(/When did they pass away/).fill("2025-06");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click(); // activity unknown
  await page.getByText("I understand Urithi is an independent tool").click();
  await page.getByRole("button", { name: "Show my claim plan" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toContainText("KSh 30,001 – 200,000");
  await expect(page.getByText("0%")).toBeVisible();
  for (const label of ["Filled Safaricom next-of-kin claims form", "Original death certificate", "Claimant's original registration document", "Letter from the Public Trustee"]) {
    await page.getByLabel(label).first().check();
  }
  await expect(page.getByText("100%")).toBeVisible();
  await expect(page.getByText(/Ready — you can go to a Safaricom retail centre/)).toBeVisible();
});

test("example family past 2 years is routed to UFAA", async ({ page }) => {
  await page.goto("/plan/demo-otieno-ufaa");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("UFAA Beneficiary Claim");
  await expect(page.getByText("Check UFAA first").first()).toBeVisible();
});

test("visit pack renders a printable checklist", async ({ page }) => {
  await page.goto("/plan/demo-amina-30k-200k/pack");
  await expect(page.getByText(/Bring these documents/)).toBeVisible();
  await expect(page.getByText(/Questions to ask at the counter/)).toBeVisible();
});

test("no console errors from the security policy", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/plan/demo-amina-30k-200k");
  await page.getByRole("button", { name: /Kiswahili/ }).click();
  await expect(page.getByText("Kwa maneno rahisi")).toBeVisible();
  expect(errors.filter((e) => /Content Security Policy|hydrat/i.test(e))).toEqual([]);
});

test("terms page and feedback link are reachable for families", async ({ page }) => {
  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Plain terms/);
  await expect(page.getByText(/does not claim, hold or move money/i)).toBeVisible();
  await expect(page.locator('footer a[href^="mailto:madhavarapusandeep@gmail.com"]')).toBeVisible();
});

test("online-claim preview is clearly labelled as not available yet", async ({ page }) => {
  await page.goto("/verify");
  await expect(page.getByRole("note")).toContainText(/can't claim online yet/i);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});
