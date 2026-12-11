import { test, expect } from "@playwright/test";
import { loginAsTestUser } from "./helpers/auth";

test.describe("Cash settlement (E2E)", () => {
  test.beforeEach(async ({ context }) => {
    await loginAsTestUser(context);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await context.addInitScript(() => {
      if (!sessionStorage.getItem("cash-test-initialized")) {
        localStorage.setItem("smoke-master-v1", JSON.stringify({ state: { locale: "en" }, version: 2 }));
        sessionStorage.setItem("cash-test-initialized", "1");
      }
    });
  });

  test("shows who pays whom, records cash once and preserves the fee lock after reload", async ({ page }) => {
    await page.goto("/setup");
    await page.getByRole("button", { name: /Point Count Standard/i }).click();
    await page.getByRole("button", { name: /proceed to players & rate/i }).click();
    await page.getByPlaceholder("Player 1").fill("Metha");
    await page.getByPlaceholder("Player 2").fill("Player 2");
    await page.getByRole("button", { name: /start match session/i }).click();
    await expect(page).toHaveURL("/match");
    await page.locator('button[aria-label*="Red ball"]').click();
    await page.locator('button[aria-label*="More options"]').click();
    await page.locator('button[aria-label*="End current frame"]').click();
    await page.getByRole("button", { name: /confirm end frame|ยืนยันจบเฟรม/i }).click();
    await expect(page.getByRole("heading", { name: /frame 1 complete/i })).toBeVisible();
    await page.getByRole("button", { name: /end session.*settle/i }).click();
    await expect(page.getByText("Final Standings", { exact: true })).toBeVisible();
    await expect(page.getByText(/Settlement Matrix · Who Pays Whom/i)).toBeVisible();
    await page.goto("/settlement");
    await expect(page.getByRole("heading", { name: /table settlement/i })).toBeVisible();
    const row = page.getByTestId("cash-settlement-row");
    await expect(row).toHaveCount(1);
    await expect(row.getByText("Metha", { exact: true })).toBeVisible();
    await expect(row.getByText("Player 2", { exact: true })).toBeVisible();
    const fee = page.getByLabel("Table fee (THB)", { exact: true });
    const payer = page.getByLabel("Who paid the full table fee?", { exact: true });
    await expect(fee).toBeEnabled();
    await expect(payer).toBeEnabled();
    await expect(page.getByTitle("สร้าง QR พร้อมเพย์ สแกนจ่าย")).toHaveCount(0);
    await row.getByRole("button", { name: "Mark cash paid", exact: true }).click();
    await expect(row.getByRole("button", { name: "Paid", exact: true })).toBeVisible();
    await expect(page.getByText("Fully Settled", { exact: true })).toBeVisible();
    await expect(row.getByRole("button", { name: "Mark cash paid", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /copy Player 2/i })).toHaveCount(0);
    await expect(fee).toBeDisabled();
    await expect(payer).toBeDisabled();
    await page.reload();
    await expect(row.getByRole("button", { name: "Paid", exact: true })).toBeVisible();
    await expect(fee).toBeDisabled();
    await expect(page.getByText("Fully Settled", { exact: true })).toBeVisible();
  });
});
