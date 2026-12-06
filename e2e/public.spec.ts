import { test, expect } from "@playwright/test";
test("public experience and responsive layout", async ({ page }) => {
  await page.goto("/");
  if (!process.env.NEXT_PUBLIC_CONVEX_URL) {
    await expect(page.getByText("Connect Convex and Clerk")).toBeVisible();
    return;
  }
  await expect(
    page.getByRole("heading", { name: "Big projects. Small footprints." }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "In the neighborhood" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Garden", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Garden", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "All tools", exact: true }).click();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator("body")).toHaveJSProperty("scrollWidth", width);
    await page.screenshot({
      path: `test-results/public-${width}.png`,
      fullPage: true,
    });
  }
});
