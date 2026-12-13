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
    await page.getByPlaceholder("Player 2").fill("Oum");
    await page.getByRole("button", { name: /start match session/i }).click();
    await expect(page).toHaveURL("/match");
    await page.getByRole("button", { name: /^Red ball/ }).click();
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("button", { name: "End current frame" }).click();
    await page.getByRole("button", { name: /confirm end frame/i }).click();
    await expect(page.getByRole("heading", { name: /frame 1 complete/i })).toBeVisible();
    await page.getByRole("button", { name: /end session.*settle/i }).click();
    await expect(page.getByText("Final Standings", { exact: true })).toBeVisible();
    await expect(page.getByText(/Settlement Matrix · Who Pays Whom/i)).toBeVisible();
    await page.getByRole("link", { name: "Table fee / cash settlement" }).click();
    await expect(page.getByRole("heading", { name: /table settlement/i })).toBeVisible();
    const row = page.getByTestId("cash-settlement-row");
    await expect(row).toHaveCount(1);
    await expect(row.getByText("฿1", { exact: true })).toBeVisible();
    const fee = page.getByLabel("Table fee (THB)", { exact: true });
    const payer = page.getByRole("combobox", { name: /Who paid the full table fee/ });
    const markPaid = row.getByRole("button", { name: "Mark cash paid", exact: true });
    const paid = row.getByRole("button", { name: "Paid", exact: true });
    const copyTransfer = page.getByRole("button", { name: "Copy Oum → Metha", exact: true });
    const copySummary = page.getByRole("button", { name: "Copy settlement summary" });

    await fee.fill("20");
    await fee.press("Tab");
    await expect(page.getByText("Fee excluded from cash settlement until the actual payer is selected.")).toBeVisible();
    await expect(markPaid).toHaveCount(0);
    await expect(copySummary).toHaveCount(0);
    await payer.selectOption({ label: "Metha" });
    await expect(row.getByText("฿11", { exact: true })).toBeVisible();
    await expect(page.getByTitle("สร้าง QR พร้อมเพย์ สแกนจ่าย")).toHaveCount(0);
    await copyTransfer.click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("Oum pays Metha 11฿");

    await markPaid.click();
    await expect(paid).toBeVisible();
    await expect(page.getByText("Fully Settled", { exact: true })).toBeVisible();
    await expect(markPaid).toHaveCount(0);
    await expect(copyTransfer).toHaveCount(0);
    await expect(copySummary).toHaveCount(0);
    await expect(fee).toBeDisabled();
    await expect(payer).toBeDisabled();
    await page.reload();
    await expect(paid).toBeVisible();
    await expect(markPaid).toHaveCount(0);
    await expect(copyTransfer).toHaveCount(0);
    await expect(copySummary).toHaveCount(0);
    await expect(row.getByText("฿11", { exact: true })).toBeVisible();
    await expect(fee).toHaveValue("20");
    await expect(fee).toBeDisabled();
    await expect(payer.locator("option:checked")).toHaveText("Metha");
    await expect(payer).toBeDisabled();
    await expect(page.getByText("Fully Settled", { exact: true })).toBeVisible();
  });
});
