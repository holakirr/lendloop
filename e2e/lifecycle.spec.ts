import { test, expect, type Page } from "@playwright/test";
import { clerk, clerkSetup } from "@clerk/testing/playwright";
test.skip(
  !process.env.TEST_LENDER_EMAIL,
  "Requires disposable Clerk/Convex local setup; see README.",
);
test.beforeAll(async () => {
  await clerkSetup({
    publishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    secretKey: process.env.CLERK_SECRET_KEY,
  });
});
async function login(page: Page, role: string) {
  await page.goto("/");
  await clerk.signIn({
    page,
    emailAddress: process.env[`TEST_${role}_EMAIL`]!,
  });
  await expect(
    page.getByRole("heading", { name: "Good to see you." }),
  ).toBeVisible({ timeout: 30000 });
}
test("lender and borrower lifecycle with actual Clerk sessions and Convex", async ({
  browser,
}) => {
  const lender = await browser.newContext();
  const borrower = await browser.newContext();
  const ownerPage = await lender.newPage();
  const borrowerPage = await borrower.newPage();
  const name = `Camping stove ${Date.now()}`;
  await login(ownerPage, "LENDER");
  await ownerPage.getByRole("button", { name: "List a tool" }).click();
  await ownerPage.getByLabel("Tool name").fill(name);
  await ownerPage
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("Camping");
  await ownerPage
    .getByLabel("A little about it")
    .fill("Small stove for a weekend outdoors. Fuel not included.");
  await ownerPage
    .getByRole("button", { name: "Save listing", exact: true })
    .click();
  await expect(ownerPage.getByRole("dialog")).not.toBeVisible();
  await ownerPage
    .getByRole("button", { name: "My listings", exact: true })
    .click();
  const listing = ownerPage
    .locator(".tool-card")
    .filter({ has: ownerPage.getByRole("heading", { name, exact: true }) });
  await expect(listing).toBeVisible();
  await listing.getByRole("button", { name: "Edit", exact: true }).click();
  await ownerPage
    .getByLabel("A little about it")
    .fill("Clean camping stove, with instructions. Fuel not included.");
  await ownerPage
    .getByRole("button", { name: "Save listing", exact: true })
    .click();
  await login(borrowerPage, "BORROWER");
  const card = borrowerPage
    .locator(".tool-card")
    .filter({ has: borrowerPage.getByRole("heading", { name, exact: true }) });
  await card.getByRole("button", { name: "Request to borrow" }).click();
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await borrowerPage.getByLabel("Pick-up date").fill(date);
  await borrowerPage.getByLabel("Return date").fill(date);
  await borrowerPage
    .getByRole("button", { name: "Send request", exact: true })
    .click();
  await expect(borrowerPage.getByRole("dialog")).not.toBeVisible();
  await ownerPage.getByRole("button", { name: /Incoming requests/ }).click();
  const incoming = ownerPage
    .locator(".loan-card")
    .filter({ has: ownerPage.getByRole("heading", { name, exact: true }) });
  await incoming.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(incoming.locator(".status")).toHaveText("approved");
  await borrowerPage
    .getByRole("button", { name: "My requests", exact: true })
    .click();
  const outgoing = borrowerPage
    .locator(".loan-card")
    .filter({ has: borrowerPage.getByRole("heading", { name, exact: true }) });
  await expect(outgoing.locator(".status")).toHaveText("approved");
  await outgoing
    .getByRole("button", { name: "Mark returned", exact: true })
    .click();
  await expect(outgoing.locator(".status")).toHaveText("returned");
  const activity = incoming.locator("details");
  if ((await activity.getAttribute("open")) === null)
    await activity.locator("summary").click();
  await expect(activity).toHaveAttribute("open", "");
  await expect(
    incoming.getByText(/Mock notification logged/).first(),
  ).toBeVisible({ timeout: 30000 });
  await ownerPage.setViewportSize({ width: 390, height: 844 });
  await ownerPage.screenshot({
    path: "test-results/member-mobile.png",
    fullPage: true,
  });
  await ownerPage
    .getByRole("button", { name: "My listings", exact: true })
    .click();
  ownerPage.once("dialog", (d) => d.accept());
  await listing
    .getByRole("button", { name: `Delete ${name}`, exact: true })
    .click();
  await expect(listing).not.toBeVisible();
  await lender.close();
  await borrower.close();
});
test("admin trust and removal through UI", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, "LENDER");
  const name = `Garden rake ${Date.now()}`;
  await page.getByRole("button", { name: "List a tool" }).click();
  await page.getByLabel("Tool name").fill(name);
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("Garden");
  await page
    .getByLabel("A little about it")
    .fill("Lightweight rake for garden leaves.");
  await page.getByRole("button", { name: "Save listing", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await clerk.signOut({ page });
  await login(page, "ADMIN");
  await page.getByRole("button", { name: "Admin", exact: true }).click();
  const card = page
    .locator(".tool-card")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
  const untrust = card.getByRole("button", {
    name: "Remove trust",
    exact: true,
  });
  if (await untrust.isVisible()) await untrust.click();
  await card.getByRole("button", { name: "Trust lender", exact: true }).click();
  await expect(card.getByText("Trusted lender", { exact: true })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await card
    .getByRole("button", { name: `Admin remove ${name}`, exact: true })
    .click();
  await expect(card).not.toBeVisible();
  await context.close();
});
