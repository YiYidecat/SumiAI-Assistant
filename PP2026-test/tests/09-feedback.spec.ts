import { test, expect, Page } from '@playwright/test';

/**
 * 09-feedback.spec.ts
 *
 * Automated E2E test suite verifying the Feedback System in the Sidebar.
 *
 * Target Application: ITU PP-26 AI Assistant (Angular 18 SPA)
 * Route: /ai-agent
 * Component: <app-sidebar>
 *
 * Test Cases:
 * 1. Feedback button is visible in sidebar footer
 * 2. Clicking feedback button opens the feedback panel (replaces sidebar nav)
 * 3. Feedback panel shows 9 selectable tags/chips
 * 4. Tags are clickable and toggle selected state
 * 5. Multiple tags can be selected simultaneously
 * 6. Feedback textarea for freeform comments is visible
 * 7. Submit button exists (disabled when empty, enabled when tag/text present)
 * 8. There's a back/close button to return to normal sidebar
 * 9. Clicking back returns to normal navigation sidebar
 *
 * SAFETY RULE:
 * Tests are strictly NON-DESTRUCTIVE. No feedback is actually submitted to the production backend.
 */

// The 9 expected feedback tags defined in the application (SidebarComponent.FEEDBACK_TAGS)
const EXPECTED_FEEDBACK_TAGS = [
  'Incorrect or incomplete answer',
  "Didn't find the right document",
  'Translation was inaccurate',
  "Requested edits weren't applied",
  'Off-topic / not what I asked for',
  "Slow or didn't load",
  "Tone or register wasn't appropriate",
  'UI or display bug',
  'Other',
];

/**
 * Helper to navigate to the /ai-agent page and ensure Angular SPA is fully rendered.
 * Resilient to subpath baseURLs ('https://www.itu.int/assistant/pp-26') and local dev.
 */
async function navigateToAiAgent(page: Page) {
  const baseURL = page.context().baseURL || process.env.BASE_URL || 'http://localhost:4200';
  const targetUrl = baseURL.endsWith('/') ? `${baseURL}ai-agent` : `${baseURL}/ai-agent`;

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });

  // Wait for Angular root element to attach
  await page.waitForSelector('app-root', { state: 'attached', timeout: 30_000 });

  // Wait for the sidebar element to be present in DOM
  await page.waitForSelector('app-sidebar', { state: 'visible', timeout: 30_000 });

  // On mobile viewports, open drawer if collapsed
  const mobileMenuBtn = page.locator('button[aria-label="Open navigation menu"]');
  if (await mobileMenuBtn.isVisible()) {
    const sidebar = page.locator('app-sidebar');
    const isDrawerOpen = await sidebar.evaluate((el) => el.classList.contains('sidebar--open'));
    if (!isDrawerOpen) {
      await mobileMenuBtn.click();
      await page.waitForSelector('app-sidebar.sidebar--open', { state: 'visible', timeout: 5_000 });
    }
  }

  // Small pause for Angular change detection and styling to settle
  await page.waitForTimeout(500);
}

/**
 * Helper to ensure the feedback panel is open.
 * If currently closed, clicks the Feedback toggle button in the sidebar footer.
 */
async function ensureFeedbackPanelOpen(page: Page) {
  const panel = page.locator('app-sidebar .feedback-panel');
  if (!(await panel.isVisible())) {
    const feedbackBtn = page
      .locator('app-sidebar .sidebar__footer button', { hasText: 'Feedback' })
      .or(page.locator('app-sidebar button[aria-label="Open feedback"]'));

    await expect(feedbackBtn).toBeVisible({ timeout: 15_000 });
    await feedbackBtn.click();
    await expect(panel).toBeVisible({ timeout: 15_000 });
  }
}

test.describe('TC-09: Sidebar Feedback System', () => {
  test.beforeEach(async ({ page }) => {
    await navigateToAiAgent(page);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Test Case 1: Feedback button is visible in sidebar footer
  // ──────────────────────────────────────────────────────────────────────────
  test('1. Feedback button is visible in sidebar footer', async ({ page }) => {
    const footer = page.locator('app-sidebar .sidebar__footer');
    await expect(footer).toBeVisible({ timeout: 15_000 });

    // Locate the Feedback button in the footer links
    const feedbackBtn = footer
      .locator('button', { hasText: 'Feedback' })
      .or(footer.locator('button[aria-label="Open feedback"]'));

    await expect(feedbackBtn).toBeVisible({ timeout: 15_000 });
    await expect(feedbackBtn).toHaveText(/Feedback/i);
    await expect(feedbackBtn).toBeEnabled();

    // Verify Disclaimer link also sits in the footer alongside Feedback
    const disclaimerLink = footer.locator('a', { hasText: 'Disclaimer' });
    await expect(disclaimerLink).toBeVisible();
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Test Case 2: Clicking feedback button opens the feedback panel (replaces sidebar nav)
  // ──────────────────────────────────────────────────────────────────────────
  test('2. Clicking feedback button opens the feedback panel (replaces sidebar nav)', async ({ page }) => {
    const sidebar = page.locator('app-sidebar');
    const nav = sidebar.locator('.sidebar__nav');
    const brand = sidebar.locator('.sidebar__brand');
    const feedbackBtn = sidebar
      .locator('.sidebar__footer button', { hasText: 'Feedback' })
      .or(sidebar.locator('button[aria-label="Open feedback"]'));

    // Before clicking, standard navigation links and brand header are visible
    await expect(nav).toBeVisible({ timeout: 15_000 });
    await expect(brand).toBeVisible({ timeout: 15_000 });

    // Click the Feedback button
    await feedbackBtn.click();

    // Feedback panel should appear in place of navigation
    const feedbackPanel = sidebar.locator('.feedback-panel');
    await expect(feedbackPanel).toBeVisible({ timeout: 15_000 });
    await expect(feedbackPanel).toHaveAttribute('role', 'form');
    await expect(feedbackPanel).toHaveAttribute('aria-label', 'Share feedback');

    // Title inside the panel should state "Share feedback:"
    const panelTitle = feedbackPanel.locator('.feedback-panel__title');
    await expect(panelTitle).toBeVisible();
    await expect(panelTitle).toHaveText(/Share feedback/i);

    // Primary nav items and brand header should be replaced (not visible)
    await expect(nav).not.toBeVisible();
    await expect(brand).not.toBeVisible();
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Test Case 3: Feedback panel shows 9 selectable tags/chips
  // ──────────────────────────────────────────────────────────────────────────
  test('3. Feedback panel shows 9 selectable tags/chips', async ({ page }) => {
    await ensureFeedbackPanelOpen(page);

    const tagsContainer = page.locator('app-sidebar .feedback-panel .feedback-tags');
    await expect(tagsContainer).toBeVisible({ timeout: 15_000 });

    const tagButtons = tagsContainer.locator('button.feedback-tag');

    // Verify exactly 9 chips exist
    await expect(tagButtons).toHaveCount(9);

    // Verify all 9 expected labels are displayed and accessible
    for (const label of EXPECTED_FEEDBACK_TAGS) {
      const tag = tagsContainer.locator('button.feedback-tag', { hasText: label });
      await expect(tag).toBeVisible();
      // Initially, tags should have aria-pressed="false"
      await expect(tag).toHaveAttribute('aria-pressed', 'false');
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Test Case 4: Tags are clickable and toggle selected state
  // ──────────────────────────────────────────────────────────────────────────
  test('4. Tags are clickable and toggle selected state', async ({ page }) => {
    await ensureFeedbackPanelOpen(page);

    const firstTag = page.locator('app-sidebar .feedback-panel .feedback-tag').first();
    await expect(firstTag).toBeVisible({ timeout: 15_000 });

    // Initial state: not selected
    await expect(firstTag).not.toHaveClass(/feedback-tag--selected/);
    await expect(firstTag).toHaveAttribute('aria-pressed', 'false');

    // First click: should toggle selected state ON
    await firstTag.click();
    await expect(firstTag).toHaveClass(/feedback-tag--selected/);
    await expect(firstTag).toHaveAttribute('aria-pressed', 'true');

    // Second click: should toggle selected state OFF
    await firstTag.click();
    await expect(firstTag).not.toHaveClass(/feedback-tag--selected/);
    await expect(firstTag).toHaveAttribute('aria-pressed', 'false');
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Test Case 5: Multiple tags can be selected simultaneously
  // ──────────────────────────────────────────────────────────────────────────
  test('5. Multiple tags can be selected simultaneously', async ({ page }) => {
    await ensureFeedbackPanelOpen(page);

    const tagsContainer = page.locator('app-sidebar .feedback-panel .feedback-tags');

    // Select three distinct tags across the list
    const tag1 = tagsContainer.locator('button.feedback-tag', { hasText: 'Incorrect or incomplete answer' });
    const tag2 = tagsContainer.locator('button.feedback-tag', { hasText: "Slow or didn't load" });
    const tag3 = tagsContainer.locator('button.feedback-tag', { hasText: 'UI or display bug' });
    const unselectedTag = tagsContainer.locator('button.feedback-tag', { hasText: 'Other' });

    await tag1.click();
    await tag2.click();
    await tag3.click();

    // Verify all 3 are selected at the same time
    await expect(tag1).toHaveClass(/feedback-tag--selected/);
    await expect(tag1).toHaveAttribute('aria-pressed', 'true');

    await expect(tag2).toHaveClass(/feedback-tag--selected/);
    await expect(tag2).toHaveAttribute('aria-pressed', 'true');

    await expect(tag3).toHaveClass(/feedback-tag--selected/);
    await expect(tag3).toHaveAttribute('aria-pressed', 'true');

    // Verify total count of active tags equals 3
    await expect(tagsContainer.locator('button.feedback-tag--selected')).toHaveCount(3);

    // Verify unselected tag remains unpressed
    await expect(unselectedTag).not.toHaveClass(/feedback-tag--selected/);
    await expect(unselectedTag).toHaveAttribute('aria-pressed', 'false');

    // Deselect one tag and verify the other two remain selected
    await tag2.click();
    await expect(tag2).not.toHaveClass(/feedback-tag--selected/);
    await expect(tag1).toHaveClass(/feedback-tag--selected/);
    await expect(tag3).toHaveClass(/feedback-tag--selected/);
    await expect(tagsContainer.locator('button.feedback-tag--selected')).toHaveCount(2);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Test Case 6: Feedback textarea for freeform comments is visible
  // ──────────────────────────────────────────────────────────────────────────
  test('6. Feedback textarea for freeform comments is visible', async ({ page }) => {
    await ensureFeedbackPanelOpen(page);

    const textarea = page.locator('app-sidebar .feedback-panel textarea.feedback-textarea');

    // Verify textarea is visible
    await expect(textarea).toBeVisible({ timeout: 15_000 });

    // Verify accessibility and placeholder text
    await expect(textarea).toHaveAttribute('aria-label', 'Additional feedback');
    await expect(textarea).toHaveAttribute('placeholder', 'Paste your content to improve it.');

    // Test text input entry
    const testComment = 'Automated non-destructive testing verification.';
    await textarea.fill(testComment);
    await expect(textarea).toHaveValue(testComment);

    // Clean up input value to ensure state cleanliness
    await textarea.fill('');
    await expect(textarea).toHaveValue('');
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Test Case 7: Submit button exists
  // ──────────────────────────────────────────────────────────────────────────
  test('7. Submit button exists and validates input presence', async ({ page }) => {
    await ensureFeedbackPanelOpen(page);

    const feedbackPanel = page.locator('app-sidebar .feedback-panel');
    const submitBtn = feedbackPanel
      .locator('button.feedback-submit')
      .or(feedbackPanel.locator('button', { hasText: 'Submit' }));

    // Verify button exists and displays "Submit"
    await expect(submitBtn).toBeVisible({ timeout: 15_000 });
    await expect(submitBtn).toHaveText(/Submit/i);

    // Without any selection or text, Submit button must be disabled
    await expect(submitBtn).toBeDisabled();
    await expect(submitBtn).toHaveAttribute('aria-disabled', 'true');

    // Selecting a tag enables Submit button
    const firstTag = feedbackPanel.locator('button.feedback-tag').first();
    await firstTag.click();
    await expect(submitBtn).toBeEnabled();

    // Deselecting the tag disables Submit button again
    await firstTag.click();
    await expect(submitBtn).toBeDisabled();

    // Typing freeform feedback text enables Submit button
    const textarea = feedbackPanel.locator('textarea.feedback-textarea');
    await textarea.fill('Non-destructive UI validation test');
    await expect(submitBtn).toBeEnabled();

    // Clearing feedback text disables Submit button
    await textarea.fill('');
    await expect(submitBtn).toBeDisabled();

    // IMPORTANT: We explicitly do NOT call submitBtn.click() to avoid mutating live data.
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Test Case 8: There's a back/close button to return to normal sidebar
  // ──────────────────────────────────────────────────────────────────────────
  test("8. There's a back/close button to return to normal sidebar", async ({ page }) => {
    await ensureFeedbackPanelOpen(page);

    // Check for a dedicated close/back button within the feedback panel,
    // or the active Feedback toggle button in the footer that dismisses the panel
    const panelCloseBtn = page.locator(
      'app-sidebar .feedback-panel button[aria-label*="close" i], ' +
      'app-sidebar .feedback-panel button[aria-label*="back" i], ' +
      'app-sidebar .feedback-panel button:has-text("Back"), ' +
      'app-sidebar .feedback-panel button:has-text("Close")'
    );
    const footerToggleBtn = page
      .locator('app-sidebar .sidebar__footer button', { hasText: 'Feedback' })
      .or(page.locator('app-sidebar button[aria-label="Open feedback"]'));

    const hasPanelCloseBtn = (await panelCloseBtn.count()) > 0 && (await panelCloseBtn.first().isVisible());
    const returnBtn = hasPanelCloseBtn ? panelCloseBtn.first() : footerToggleBtn;

    await expect(returnBtn).toBeVisible({ timeout: 15_000 });
    await expect(returnBtn).toBeEnabled();
  });

  // ──────────────────────────────────────────────────────────────────────────
  // Test Case 9: Clicking back returns to normal navigation sidebar
  // ──────────────────────────────────────────────────────────────────────────
  test('9. Clicking back returns to normal navigation sidebar', async ({ page }) => {
    await ensureFeedbackPanelOpen(page);

    const sidebar = page.locator('app-sidebar');
    const feedbackPanel = sidebar.locator('.feedback-panel');
    await expect(feedbackPanel).toBeVisible({ timeout: 15_000 });

    // Find the return/close control (panel close button or footer toggle button)
    const panelCloseBtn = sidebar.locator(
      '.feedback-panel button[aria-label*="close" i], ' +
      '.feedback-panel button[aria-label*="back" i], ' +
      '.feedback-panel button:has-text("Back"), ' +
      '.feedback-panel button:has-text("Close")'
    );
    const footerToggleBtn = sidebar
      .locator('.sidebar__footer button', { hasText: 'Feedback' })
      .or(sidebar.locator('button[aria-label="Open feedback"]'));

    const hasPanelCloseBtn = (await panelCloseBtn.count()) > 0 && (await panelCloseBtn.first().isVisible());
    const returnBtn = hasPanelCloseBtn ? panelCloseBtn.first() : footerToggleBtn;

    // Click the return button to dismiss feedback panel
    await returnBtn.click();

    // Feedback panel should disappear
    await expect(feedbackPanel).not.toBeVisible({ timeout: 15_000 });

    // Primary navigation should be restored and visible
    const nav = sidebar.locator('.sidebar__nav');
    await expect(nav).toBeVisible({ timeout: 15_000 });

    // Sidebar brand (logo & 'Powered by ITU') should be restored and visible
    const brand = sidebar.locator('.sidebar__brand');
    await expect(brand).toBeVisible({ timeout: 15_000 });

    // Navigation links should be interactive
    const firstNavItem = nav.locator('.sidebar__nav-item').first();
    await expect(firstNavItem).toBeVisible();
  });
});
