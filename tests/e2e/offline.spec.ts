import { expect, test } from "@playwright/test";

test("after one visit, the guide still opens with no signal", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "service workers are tested in Chromium");
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload(); // now controlled by the worker
  await page.goto("/start");
  await context.setOffline(true);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/M.PESA money/);
  await page.goto("/start");
  await expect(page.locator("main")).toBeVisible();
  await context.setOffline(false);
});
