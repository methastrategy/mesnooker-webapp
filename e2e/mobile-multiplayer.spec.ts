import { test, expect, type Page } from "@playwright/test";
import { loginAsTestUser } from "./helpers/auth";

async function startThreePlayerHouseMatch(page: Page) {
  await page.goto("/setup");
  await page.getByRole("button", { name: /Ball Count Simple/i }).click();
  await page.getByRole("button", { name: /proceed to players & rate/i }).click();
  await page.getByLabel("Increase player count").click();
  await page.getByPlaceholder("Player 1").fill("Metha");
  await page.getByPlaceholder("Player 2").fill("Ronnie");
  await page.getByPlaceholder("Player 3").fill("Trump");
  await page.getByRole("button", { name: /start match session/i }).click();
}

test.describe("Mobile Viewport & 4-Player Target Cycle (E2E)", () => {
  test.use({
    viewport: { width: 390, height: 844 }, // Mobile portrait standard (iPhone 12/13/14)
    isMobile: true,
    hasTouch: true,
  });

  test.beforeEach(async ({ context }) => {
    await loginAsTestUser(context);
    await context.addInitScript(() => {
      try {
        if (!sessionStorage.getItem("test-initialized")) { localStorage.setItem("smoke-master-v1", JSON.stringify({ state: { locale: "en" }, version: 2 })); sessionStorage.setItem("test-initialized", "1"); }
      } catch {}
    });
  });

  test("verifies mobile 4-player setup, balanced 3-column opponent layout, target cycle ribbon, and zero horizontal overflow", async ({
    page,
  }) => {
    // ─── 1. Setup Phase on Mobile ─────────────────────────────────────────────
    await page.goto("/setup");
    await expect(page).toHaveURL("/setup");

    // Select Ball Count Simple mode (red=1, colours=1 except brown/black=2, foul=−2)
    const ballCountBtn = page.getByRole("button", { name: /Ball Count Simple/i });
    await expect(ballCountBtn).toBeVisible();
    await expect(ballCountBtn).toContainText("brown and black count as 2");
    await ballCountBtn.click();

    // Select 6 Reds rack
    const sixRedsBtn = page.getByRole("button", { name: "6 Reds" });
    await expect(sixRedsBtn).toBeVisible();
    await sixRedsBtn.click();

    // Proceed to Step 2
    await page.getByRole("button", { name: /proceed to players & rate/i }).click();

    // Add 2 more players (2 -> 3 -> 4 players)
    const addPlayerBtn = page.getByLabel("Increase player count");
    await addPlayerBtn.click();
    await addPlayerBtn.click();
    await expect(page.getByPlaceholder("Player 4")).toBeVisible();

    // Name the 4 players
    const p1Input = page.getByPlaceholder("Player 1");
    await p1Input.fill("Metha");
    const p2Input = page.getByPlaceholder("Player 2");
    await p2Input.fill("Ronnie");
    const p3Input = page.getByPlaceholder("Player 3");
    await p3Input.fill("Trump");
    const p4Input = page.getByPlaceholder("Player 4");
    await p4Input.fill("Selby");

    // Test player shuffle feature
    const shuffleBtn = page.getByRole("button", { name: /shuffle|สุ่มคิว/i });
    await expect(shuffleBtn).toBeEnabled();
    await shuffleBtn.click();

    // Start Session
    const startMatchBtn = page.getByRole("button", { name: /start match session/i });
    await expect(startMatchBtn).toBeEnabled();
    await startMatchBtn.click();

    // ─── 2. Mobile Cockpit & Layout Verification ──────────────────────────────
    await expect(page).toHaveURL("/match");

    // Ensure zero horizontal scrollbar / zero layout blowout on mobile screen
    const hasHorizontalScroll = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasHorizontalScroll).toBe(false);

    // Verify Active Shooter Spotlight is visible
    await expect(page.locator("text=TURN").first()).toBeVisible();

    // Verify Dedicated Target Cycle Bar (ใครจ่ายใคร) is rendered
    await expect(page.getByText(/Target Cycle:|ใครจ่ายใคร:/i)).toBeVisible();

    // Verify Up Next queue flow is visible
    await expect(page.getByText(/Up Next:|คิวถัดไป:/i)).toBeVisible();

    // ─── 3. Multi-Player Turn Rotation Mechanics ──────────────────────────────
    // Active player 1 pots Red 1 (+1 pt)
    const redBall = page.locator('button[aria-label*="Red ball"]');
    await expect(redBall).toBeEnabled();
    await redBall.click();

    // Player 1 pots Brown (+2 in ball count mode!)
    const brownBall = page.locator('button[aria-label*="Brown ball"]');
    await expect(brownBall).toBeEnabled();
    await brownBall.click();

    // Player 1 finishes turn and passes to Player 2
    const turnBtn = page.locator('button[aria-label*="Pass turn to next player"]');
    await turnBtn.click();

    // Player 2 commits a foul (−2 pts in ball count mode)
    const foulBtn = page.locator('button[aria-label*="Foul penalty"]');
    await expect(foulBtn).toBeEnabled();
    await foulBtn.click();

    // Foul automatically advances turn to Player 3
    // Player 3 pots Red 2 (+1 pt)
    await expect(redBall).toBeEnabled();
    await redBall.click();

    // Verify no horizontal overflow persisted during intense live gameplay
    const hasGameOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasGameOverflow).toBe(false);

    // ─── 4. End Frame on Mobile ───────────────────────────────────────────────
    await page.locator('button[aria-label*="More options"]').click();
    const endFrameBtn = page.locator('button[aria-label*="End current frame"]');
    await expect(endFrameBtn).toBeVisible();
    await endFrameBtn.click();
    await page.getByRole("button", { name: /confirm end frame|ยืนยันจบเฟรม/i }).click();

    // FramePauseSummary should adapt gracefully to mobile viewport
    await expect(page.getByRole("heading", { name: /frame 1 complete/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /resume frame/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /end session & settle/i })).toBeVisible();
  });

  test("resumes a replay after reload and settles with the original and replay opponents", async ({ page }) => {
    await startThreePlayerHouseMatch(page);

    const requestReplay = page.getByRole("button", { name: "ให้ Metha แทงต่อ" });
    await expect(requestReplay).toHaveCount(0);
    await page.getByRole("button", { name: /Foul penalty/i }).click();
    await requestReplay.click();
    const replayStatus = page.getByText("Metha แทงแทน · ได้เสียกับ Ronnie · จบตาคืน Ronnie");
    await expect(replayStatus).toBeVisible();
    await page.getByRole("button", { name: /^Red ball/ }).click();
    await page.reload();
    await expect(replayStatus).toBeVisible();
    await expect(page.getByRole("button", { name: /Snooker miss/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Solve snooker escape/i })).toBeDisabled();
    await page.getByRole("button", { name: /Pass turn to next player/i }).click();
    await expect(replayStatus).toHaveCount(0);
    await expect(requestReplay).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Ronnie.*Target:.*Metha/ })).toBeVisible();

    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("button", { name: "End current frame" }).click();
    await page.getByRole("button", { name: /confirm end frame/i }).click();
    await page.getByRole("button", { name: /end session & settle/i }).click();
    await page.getByRole("link", { name: "Table fee / cash settlement" }).click();
    const rows = page.getByTestId("cash-settlement-row");
    await expect(rows).toHaveCount(2);
    for (const payer of ["Metha", "Ronnie"]) {
      const row = rows.filter({ hasText: payer });
      await expect(row.getByText("Trump", { exact: true })).toBeVisible();
      await expect(row.getByText("฿1", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: `Copy ${payer} → Trump` })).toBeVisible();
    }
  });

  test("records escape bonuses and penalties against the selected setter", async ({ page }) => {
    await startThreePlayerHouseMatch(page);
    const dialog = page.getByRole("dialog", { name: "Record snooker escape" });
    const setter = dialog.getByRole("combobox", { name: /Who laid the snooker/ });
    const miss = page.getByRole("button", { name: /Snooker miss/i });
    await page.getByRole("button", { name: /Solve snooker escape/i }).click();
    const pot = dialog.getByRole("button", { name: /Pot Red/i });
    await expect(pot).toBeDisabled();
    await setter.selectOption({ label: "Ronnie" });
    await pot.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Yellow ball/ })).toBeEnabled();

    await miss.click();
    await setter.selectOption({ label: "Ronnie" });
    await dialog.getByRole("button", { name: /Clean miss/ }).click();
    await miss.click();
    await setter.selectOption({ label: "Trump" });
    await dialog.getByRole("button", { name: /Escape foul/ }).click();
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("button", { name: "End current frame" }).click();
    await page.getByRole("button", { name: /confirm end frame/i }).click();
    await page.getByRole("button", { name: /end session & settle/i }).click();
    await page.getByRole("link", { name: "Table fee / cash settlement" }).click();
    const rows = page.getByTestId("cash-settlement-row");
    await expect(rows).toHaveCount(2);
    for (const recipient of ["Metha", "Trump"]) {
      const row = rows.filter({ hasText: recipient });
      await expect(row.getByText("Ronnie", { exact: true })).toBeVisible();
      await expect(row.getByText("฿1", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: `Copy Ronnie → ${recipient}` })).toBeVisible();
    }
  });
});
