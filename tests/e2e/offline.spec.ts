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

test("on a very slow connection, a page seen before opens from the phone within about 3 seconds", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "service workers are tested in Chromium");
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.goto("/start");
  await page.waitForTimeout(500);
  // Every page request now takes 6 seconds to answer.
  await context.route("**/start", async (route) => {
    await new Promise((r) => setTimeout(r, 6000));
    await route.continue();
  });
  const t0 = Date.now();
  await page.goto("/start", { waitUntil: "commit" });
  await expect(page.locator("main")).toBeVisible();
  expect(Date.now() - t0).toBeLessThan(4500);
  await context.unroute("**/start");
});
