import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";

const BYTES = Buffer.from("%PDF-1.4 test-only certificate bytes (not a real document)\n");
const EXPECTED = "0x" + createHash("sha256").update(BYTES).digest("hex");

test("selecting a file shows the exact SHA-256 computed in the browser", async ({ page }) => {
  await page.goto("/verify");
  await page.locator('input[type="file"]').setInputFiles({ name: "test-cert.pdf", mimeType: "application/pdf", buffer: BYTES });
  await expect(page.getByTestId("local-fingerprint")).toHaveText(EXPECTED);
  await expect(page.getByText("was not uploaded")).toBeVisible();
});

test("an empty file is refused with a clear message", async ({ page }) => {
  await page.goto("/verify");
  await page.locator('input[type="file"]').setInputFiles({ name: "empty.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) });
  await expect(page.getByRole("status").or(page.getByRole("alert")).filter({ hasText: "empty (0 bytes)" })).toBeVisible();
});

test("the file picker accepts PDF and image types only", async ({ page }) => {
  await page.goto("/verify");
  const accept = await page.locator('input[type="file"]').getAttribute("accept");
  expect(accept).toContain("application/pdf");
  expect(accept).toContain("image/png");
  expect(accept).toContain("image/jpeg");
});

test("unconfigured build: lookup says it is unavailable, not a result", async ({ page }) => {
  await page.goto("/verify");
  await page.getByLabel("SHA-256 fingerprint").fill("0x" + "ab".repeat(32));
  await page.getByRole("button", { name: "Check fingerprint" }).click();
  await expect(page.getByText("not configured for this site yet")).toBeVisible();
  await expect(page.getByRole("heading", { name: "NOT FOUND" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "VALID" })).toHaveCount(0);
});

test("invalid fingerprint input is rejected before any lookup", async ({ page }) => {
  await page.goto("/verify");
  await page.getByLabel("SHA-256 fingerprint").fill("0x1234");
  await page.getByRole("button", { name: "Check fingerprint" }).click();
  await expect(page.getByText("64-character hexadecimal fingerprint")).toBeVisible();
});

test("issuer page: write buttons stay disabled without a file or wallet", async ({ page }) => {
  await page.goto("/issuer");
  await expect(page.getByRole("button", { name: "Register on-chain" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Revoke", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Load my registrations" })).toBeDisabled();
});

test("admin page: empty state for approved issuers before deployment", async ({ page }) => {
  await page.goto("/admin");
  await expect(
    page.getByText("The contract address or deployment block is not configured, so the issuer list cannot be loaded."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Review approval" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Review removal" })).toBeDisabled();
});
