import { expect, test } from "@playwright/test";

const ROUTES = ["/", "/verify", "/issuer", "/admin", "/how-it-works", "/about", "/missing"];

test("every route sends the security headers and a CSP", async ({ request }) => {
  for (const route of ROUTES) {
    const res = await request.get(route);
    const h = res.headers();
    expect(h["content-security-policy"], route).toMatch(/default-src 'self'/);
    expect(h["content-security-policy"], route).toMatch(/object-src 'none'/);
    expect(h["content-security-policy"], route).toMatch(/frame-ancestors 'none'/);
    expect(h["x-frame-options"], route).toBe("DENY");
    expect(h["x-content-type-options"], route).toBe("nosniff");
    expect(h["x-powered-by"], route).toBeUndefined();
  }
});

test("normal pages produce no CSP violations", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => m.text().includes("Content Security Policy") && violations.push(m.text()));
  page.on("pageerror", (e) => violations.push(e.message));
  for (const route of ROUTES) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
  }
  expect(violations).toEqual([]);
});

test("the CSP is enforced: an injected external script is blocked", async ({ page }) => {
  await page.goto("/about");
  const blocked = await page.evaluate(() => {
    return new Promise<string>((resolve) => {
      document.addEventListener("securitypolicyviolation", (e) => resolve(e.violatedDirective), { once: true });
      const s = document.createElement("script");
      s.src = "https://attacker.example.invalid/x.js";
      document.head.appendChild(s);
      setTimeout(() => resolve("none"), 3000);
    });
  });
  expect(blocked).toMatch(/script-src|default-src/);
});
