import { expect, test } from "@playwright/test";

test("family submits a claim, then two reviewers approve and pay a flagged claim safely", async ({ page }) => {
  await page.goto("/verify#family");
  // The marketing site sits above the prototype on /verify; act inside the prototype only.
  const app = page.locator("#app");
  await app.getByRole("button", { name: /Start my claim/ }).click();
  await app.getByRole("button", { name: /^Child/ }).click();
  await app.getByRole("button", { name: "Continue" }).click();
  await app.getByRole("button", { name: /Up to KSh 30,000/ }).click();
  await app.getByRole("button", { name: "Continue" }).click();
  await app.getByRole("button", { name: /Check with the civil registry/ }).click();
  await expect(app.getByText("Lucy Njeri Waweru")).toBeVisible();
  await app.getByRole("button", { name: /Yes, this is them/ }).click();
  await app.getByRole("button", { name: /Your live selfie/ }).click();
  await app.getByRole("button", { name: "Verify me" }).click();
  await app.getByRole("checkbox").check();
  await app.getByRole("button", { name: "Continue" }).click();
  await app.getByRole("button", { name: /Send the SMS and submit/ }).click();
  await expect(app.getByText(/Your claim is on its way/)).toBeVisible();

  await app.getByRole("button", { name: "Staff console" }).click();
  await app.getByRole("button", { name: /UR-8419/ }).click();
  const approveBtn = app.getByRole("button", { name: /Approve \(/ });
  await expect(approveBtn).toBeDisabled();
  await app.getByPlaceholder(/Why is this safe/).fill("Customer replaced a stolen SIM at a shop with her original ID.");
  await app.getByRole("button", { name: "Mark reviewed" }).click();
  await approveBtn.click();
  await expect(approveBtn).toBeDisabled();
  await app.getByLabel("Acting as").selectOption("staff:peter.k");
  await approveBtn.click();
  await app.getByRole("button", { name: /Create payout instruction/ }).click();
  await app.getByRole("button", { name: /Simulate provider confirmation/ }).click();
  await expect(app.getByText(/Claim marked paid/)).toBeVisible();
  await app.getByRole("button", { name: /Replay the same confirmation/ }).click();
  await expect(app.getByText(/nothing paid twice/)).toBeVisible();
  await expect(app.getByText("Chain intact")).toBeVisible();
});
