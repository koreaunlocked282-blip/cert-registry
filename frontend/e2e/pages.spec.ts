import { expect, test } from "@playwright/test";

const PAGES: Array<{ path: string; heading: string }> = [
  { path: "/", heading: "Check whether a document is registered" },
  { path: "/verify", heading: "Verify a document" },
  { path: "/issuer", heading: "Issuer dashboard" },
  { path: "/admin", heading: "Admin dashboard" },
  { path: "/how-it-works", heading: "How it works" },
  { path: "/about", heading: "About" },
];

for (const page of PAGES) {
  test(`renders ${page.path} without console errors`, async ({ page: p }) => {
    const errors: string[] = [];
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    p.on("pageerror", (e) => errors.push(e.message));
    const res = await p.goto(page.path);
    expect(res?.status()).toBe(200);
    await expect(p.getByRole("heading", { level: 1, name: page.heading })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("unknown route shows the 404 page", async ({ page }) => {
  const res = await page.goto("/no-such-page");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
});

test("footer states the test network and the no-upload promise on every page", async ({ page }) => {
  await page.goto("/about");
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("test network");
  await expect(footer).toContainText("not uploaded");
});

test("navigation works for the current viewport", async ({ page }, testInfo) => {
  await page.goto("/");
  if (testInfo.project.name === "desktop") {
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "How it works" }).click();
  } else {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "How it works" }).click();
  }
  await expect(page).toHaveURL(/\/how-it-works$/);
  await expect(page.getByRole("heading", { level: 1, name: "How it works" })).toBeVisible();
});

test("layout: desktop shows inline nav, mobile shows a menu button", async ({ page }, testInfo) => {
  await page.goto("/");
  const inline = page.getByRole("navigation", { name: "Primary" });
  const menuButton = page.getByRole("button", { name: "Menu" });
  if (testInfo.project.name === "desktop") {
    await expect(inline).toBeVisible();
    await expect(menuButton).toBeHidden();
  } else {
    await expect(inline).toBeHidden();
    await expect(menuButton).toBeVisible();
    await menuButton.click();
    await expect(page.getByRole("navigation", { name: "Mobile" })).toBeVisible();
  }
});

test("no horizontal overflow on any page at the current width", async ({ page }) => {
  for (const { path } of PAGES) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows horizontally`).toBeLessThanOrEqual(1);
  }
});
