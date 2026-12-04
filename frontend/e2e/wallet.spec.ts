import { expect, test, type Page } from "@playwright/test";

/**
 * MOCKED WALLET. An isolated stand-in for window.ethereum, injected only inside these tests.
 * It is never part of the build and is never used to show a blockchain result.
 */
async function injectMockWallet(
  page: Page,
  opts: { accounts: string[]; chainId: string; rejectConnect?: boolean },
) {
  await page.addInitScript((o) => {
    const listeners: Record<string, Array<(...a: unknown[]) => void>> = {};
    (window as unknown as { ethereum: unknown }).ethereum = {
      isMockWallet: true,
      on: (ev: string, fn: (...a: unknown[]) => void) => ((listeners[ev] ||= []).push(fn)),
      removeListener: () => undefined,
      request: async ({ method }: { method: string }) => {
        if (method === "eth_accounts") return o.accounts;
        if (method === "eth_chainId") return o.chainId;
        if (method === "eth_requestAccounts") {
          if (o.rejectConnect) {
            throw Object.assign(new Error("User rejected the request."), { code: 4001 });
          }
          return o.accounts;
        }
        throw Object.assign(new Error("method not mocked: " + method), { code: 4200 });
      },
    };
  }, opts);
}

const ACCOUNT = "0x4444444444444444444444444444444444444444";

test("wallet not installed: a clear notice, and public verification still works", async ({ page }) => {
  await page.goto("/issuer");
  await expect(page.getByText("No browser wallet was detected")).toBeVisible();
  await page.goto("/verify");
  await expect(page.getByLabel("SHA-256 fingerprint")).toBeVisible();
});

test("wallet rejects the connection: friendly message, nothing sent", async ({ page }) => {
  await injectMockWallet(page, { accounts: [], chainId: "0xaa36a7", rejectConnect: true });
  await page.goto("/issuer");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.getByText("You rejected the request in your wallet. Nothing was sent.")).toBeVisible();
});

test("wrong network: notice and a switch button, and writes stay blocked", async ({ page }) => {
  await injectMockWallet(page, { accounts: [ACCOUNT], chainId: "0x1" });
  await page.goto("/admin");
  await expect(page.getByText("wrong network")).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch network" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Review approval" })).toBeDisabled();
});

test("connected on Sepolia but unconfigured: writes explain why they are disabled", async ({ page }) => {
  await injectMockWallet(page, { accounts: [ACCOUNT], chainId: "0xaa36a7" });
  await page.goto("/issuer");
  await expect(page.getByText(ACCOUNT)).toBeVisible();
  await expect(page.getByText("not configured for this site yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Register on-chain" })).toBeDisabled();
});
