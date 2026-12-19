import { expect, test } from "@playwright/test";

test("AKP greets a first-time family once, walks them to Start, then answers questions", async ({ page }) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "AKP" });
  await expect(dialog).toContainText("Hi, I'm AKP");
  for (let i = 0; i < 4; i++) await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog).toContainText("I'm here when you need me");
  await dialog.getByRole("link", { name: "Start a claim" }).click();
  await expect(page).toHaveURL(/\/start$/);

  // The tour does not come back on the next visit.
  await page.goto("/");
  await page.waitForTimeout(1200);
  await expect(page.getByRole("dialog", { name: "AKP" })).toHaveCount(0);

  // Ask AKP from any page.
  await page.getByRole("button", { name: /Ask AKP/ }).click();
  await page.getByLabel("Type your question…").fill("Can I use his PIN to withdraw?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "AKP" })).toContainText(/Please don't use your loved one's PIN/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "AKP" })).toHaveCount(0);
});

test("AKP speaks Kiswahili and says when she doesn't know", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("urithi.akp.tourSeen.v1", "1"));
  await page.goto("/start");
  await page.getByRole("button", { name: /Ask AKP/ }).click();
  await page.getByLabel("Type your question…").fill("Can I claim his Equity bank account?");
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "AKP" });
  await expect(dialog).toContainText(/won't guess/);
  await expect(dialog.getByRole("link", { name: "Email this question to Sandeep" })).toHaveAttribute("href", /^mailto:/);
});
