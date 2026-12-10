import { test, expect } from "@playwright/test";
import { loginAsTestUser } from "./helpers/auth";

test.describe("PromptPay EMVCo QR Settlement (E2E)", () => {
  test.beforeEach(async ({ context }) => {
    await loginAsTestUser(context);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  });

  test("generates PromptPay EMVCo QR code and allows 1-tap settlement", async ({ page }) => {
    // 1. Clean storage before test run
    await page.goto("/setup");
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();
    await page.getByRole("button", { name: "เปลี่ยนภาษาเป็นอังกฤษ" }).click();

    // 2. Setup and start a real match session
    await expect(page).toHaveURL("/setup");

    // Proceed through setup wizard
    await page.getByRole("button", { name: /proceed to players & rate/i }).click();
    await page.getByRole("button", { name: /start match session/i }).click();
    await expect(page).toHaveURL("/match");

    // Pot a red ball for Player 1 (Metha)
    const redBall = page.locator('button[aria-label*="Red ball"]');
    await redBall.click();
    await expect(page.getByText("×14")).toBeVisible();

    // End frame so scores are settled into runningBalance
    await page.locator('button[aria-label*="More options"]').click();
    const endFrameBtn = page.locator('button[aria-label*="End current frame"]');
    await expect(endFrameBtn).toBeVisible();
    await endFrameBtn.click();
    await page.getByRole("button", { name: /confirm end frame|ยืนยันจบเฟรม/i }).click();
    await expect(page.getByRole("heading", { name: /frame 1 complete/i })).toBeVisible();

    // 3. Navigate to settlement via client-side link
    await page.getByRole("button", { name: /end session.*settle/i }).click();
    await page.goto("/settlement");
    await expect(page).toHaveURL("/settlement");
    await expect(page.getByRole("heading", { name: /table settlement/i })).toBeVisible();

    // Scope assertions to the actual transfer row, not the table-fee payer select.
    const qrBtn = page.getByTitle("สร้าง QR พร้อมเพย์ สแกนจ่าย");
    await expect(qrBtn).toHaveCount(1);
    await expect(qrBtn).toBeVisible();
    // The QR and Pay buttons are in a nested action group. Select the
    // nearest enclosing div that also contains the actual transfer parties.
    const recipientName = page.getByText("Metha", { exact: true });
    const debtorName = page.getByText("Player 2", { exact: true });
    const transferRow = page.locator("div")
      .filter({ has: qrBtn })
      .filter({ has: page.getByRole("button", { name: "Pay", exact: true }) })
      .filter({ has: recipientName })
      .filter({ has: debtorName })
      .last();
    await expect(transferRow.getByText("Metha", { exact: true })).toBeVisible();
    await expect(transferRow.getByText("Player 2", { exact: true })).toBeVisible();

    // 4. Find and click PromptPay QR button on the transfer row
    await qrBtn.click();

    // 5. Modal should open asking for recipient's (Metha's) PromptPay ID
    await expect(page.getByText(/PromptPay/i).first()).toBeVisible();
    await expect(page.getByText(/scan to pay/i)).toBeVisible();
    await expect(page.getByText(/PromptPay ID for Metha/i)).toBeVisible();

    // 6. Fill in mobile number and submit
    const input = page.locator("input[type='tel']");
    await expect(input).toBeVisible();
    await input.fill("081-234-5678");

    const submitQrBtn = page.getByRole("button", { name: /create QR code/i });
    await submitQrBtn.click();

    // 7. QR Code image should be generated and displayed
    const qrImg = page.locator("img[alt='PromptPay QR Code']");
    await expect(qrImg).toBeVisible();
    const src = await qrImg.getAttribute("src");
    expect(src).toContain("data:image/png;base64,");

    // 8. Verify PromptPay formatted number is displayed
    await expect(page.getByText("081-234-5678")).toBeVisible();

    // 9. Click "ยืนยันว่าจ่ายแล้ว (Mark as Paid)"
    const markPaidBtn = page.getByRole("button", { name: /confirm payment/i });
    await expect(markPaidBtn).toBeVisible();
    await markPaidBtn.click();

    // 10. Modal closes and transfer row reflects Paid state
    await expect(page.locator("img[alt='PromptPay QR Code']")).not.toBeVisible();
    await expect(page.getByRole("button", { name: "Paid", exact: true })).toBeVisible();
    await expect(page.getByText("Fully Settled", { exact: true })).toBeVisible();
    // A confirmed transfer must not be offered for collection a second time.
    await expect(page.getByTitle("สร้าง QR พร้อมเพย์ สแกนจ่าย")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /copy Player 2/i })).toHaveCount(0);
    await expect(page.getByLabel("Table fee (THB)", { exact: true })).toBeDisabled();
    await expect(page.getByLabel("Who paid the full table fee?", { exact: true })).toBeDisabled();
    await page.reload();
    await expect(page.getByRole("button", { name: "Paid", exact: true })).toBeVisible();
    await expect(page.getByText("Fully Settled", { exact: true })).toBeVisible();
  });
});
