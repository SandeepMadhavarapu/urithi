import { expect, test } from "@playwright/test";

test("family submits a claim, then two reviewers approve and pay a flagged claim safely", async ({ page }) => {
  await page.goto("/verify#family");
  await page.getByRole("button", { name: /Start my claim/ }).click();
  await page.getByRole("button", { name: /^Child/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Up to KSh 30,000/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Check with the civil registry/ }).click();
  await expect(page.getByText("Lucy Njeri Waweru")).toBeVisible();
  await page.getByRole("button", { name: /Yes, this is them/ }).click();
  await page.getByRole("button", { name: /Your live selfie/ }).click();
  await page.getByRole("button", { name: "Verify me" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Send the SMS and submit/ }).click();
  await expect(page.getByText(/Your claim is on its way/)).toBeVisible();

  await page.getByRole("button", { name: "Staff console" }).click();
  await page.getByRole("button", { name: /UR-8419/ }).click();
  const approveBtn = page.getByRole("button", { name: /Approve \(/ });
  await expect(approveBtn).toBeDisabled();
  await page.getByPlaceholder(/Why is this safe/).fill("Customer replaced a stolen SIM at a shop with her original ID.");
  await page.getByRole("button", { name: "Mark reviewed" }).click();
  await approveBtn.click();
  await expect(approveBtn).toBeDisabled();
  await page.getByLabel("Acting as").selectOption("staff:peter.k");
  await approveBtn.click();
  await page.getByRole("button", { name: /Create payout instruction/ }).click();
  await page.getByRole("button", { name: /Simulate provider confirmation/ }).click();
  await expect(page.getByText(/Claim marked paid/)).toBeVisible();
  await page.getByRole("button", { name: /Replay the same confirmation/ }).click();
  await expect(page.getByText(/nothing paid twice/)).toBeVisible();
  await expect(page.getByText("Chain intact")).toBeVisible();
});
