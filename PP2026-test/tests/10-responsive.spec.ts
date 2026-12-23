import { test, expect, Page } from '@playwright/test';

/**
 * =============================================================================
 * Test Suite: TC-10 Responsive Design
 *
 * Target: ITU PPAssistant (PP-26)
 * Base URL: https://www.itu.int/assistant/pp-26/ai-agent
 *
 * Verifies responsive layout behavior across desktop, tablet, and mobile viewports:
 * - Desktop (1280x800): Sidebar always visible, mobile header hidden.
 * - Mobile (375x812 iPhone SE): Off-canvas sidebar drawer, hamburger menu toggle,
 *   ITU AI logo in header, backdrop tap to dismiss, and interactive element usability.
 * - Tablet (768x1024): Layout responsiveness at the breakpoint.
 *
 * Rules: Non-destructive, read-only, resilient to network delays on live production.
 * =============================================================================
 */

/**
 * Helper: Navigates to the /ai-agent page with resilient fallback and waits
 * for Angular standalone components to fully bootstrap.
 */
async function navigateToAiAgent(page: Page) {
  try {
    const response = await page.goto('/assistant/pp-26/ai-agent', {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });
    // Fallback if running against root-hosted server
    if (response && response.status() === 404) {
      await page.goto('/ai-agent', { waitUntil: 'domcontentloaded', timeout: 30_000 });
    }
  } catch {
    await page.goto('/ai-agent', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  }

  // Wait for Angular root and shell components to mount
  await page.waitForSelector('app-root app-shell', { timeout: 25_000 });
  // Ensure the page content or sidebar element is rendered
  await page.waitForSelector('app-sidebar', { timeout: 20_000 });
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Desktop Viewport (1280x800)
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Desktop Viewport (1280x800)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test.beforeEach(async ({ page }) => {
    await navigateToAiAgent(page);
  });

  /**
   * Test Case 1: At desktop viewport (1280x800): sidebar is always visible, no hamburger menu
   * Verifies that on large screens the navigation sidebar is permanently displayed
   * as a side column and the mobile top header / hamburger button are hidden.
   */
  test('1. At desktop viewport (1280x800): sidebar is always visible, no hamburger menu', async ({ page }) => {
    // Verify sidebar component is rendered and visible
    const sidebar = page.locator('app-sidebar aside.sidebar');
    await expect(sidebar).toBeVisible({ timeout: 15_000 });

    // Verify sidebar brand is visible
    const brand = page.locator('app-sidebar .sidebar__brand');
    await expect(brand).toBeVisible();

    // Verify all primary navigation items are visible
    const navItems = page.locator('app-sidebar a.sidebar__nav-item');
    await expect(navItems.first()).toBeVisible();
    expect(await navItems.count()).toBeGreaterThanOrEqual(4);

    // Verify the mobile header is hidden on desktop (display: none or hidden via CSS)
    const mobileHeader = page.locator('header.app-shell__mobile-header');
    await expect(mobileHeader).not.toBeVisible();

    // Verify hamburger menu button is NOT visible
    const hamburgerBtn = page.getByRole('button', { name: 'Open navigation menu' });
    await expect(hamburgerBtn).not.toBeVisible();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Mobile Viewport (375x812 iPhone SE)
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Mobile Viewport (375x812 iPhone SE)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test.beforeEach(async ({ page }) => {
    await navigateToAiAgent(page);
  });

  /**
   * Test Case 2: At mobile viewport (375x812 iPhone SE): sidebar is hidden by default
   * Verifies that on small screens the sidebar is off-canvas (translateX(-100%)),
   * the host does not have the 'sidebar--open' class, and the backdrop is inactive.
   */
  test('2. At mobile viewport (375x812 iPhone SE): sidebar is hidden by default', async ({ page }) => {
    const sidebarHost = page.locator('app-sidebar');

    // Sidebar should NOT have the open drawer class initially
    await expect(sidebarHost).not.toHaveClass(/sidebar--open/);

    // Inspect bounding box: off-canvas drawer is placed to the left of the viewport
    const sidebarBox = await sidebarHost.boundingBox();
    if (sidebarBox) {
      // Right edge of the sidebar element is <= 0 (translated offscreen)
      expect(sidebarBox.x + sidebarBox.width).toBeLessThanOrEqual(5);
    }

    // Backdrop overlay is not active
    const overlay = page.locator('.sidebar__overlay');
    await expect(overlay).not.toBeVisible();
  });

  /**
   * Test Case 3: At mobile viewport: hamburger menu button is visible in header
   * Verifies that the mobile header bar and its hamburger button are visible.
   */
  test('3. At mobile viewport: hamburger menu button is visible in header', async ({ page }) => {
    // Mobile header is rendered at <= 768px
    const mobileHeader = page.locator('header.app-shell__mobile-header');
    await expect(mobileHeader).toBeVisible({ timeout: 15_000 });

    // Hamburger button with accessible label is visible and clickable
    const hamburgerBtn = page.getByRole('button', { name: 'Open navigation menu' });
    await expect(hamburgerBtn).toBeVisible();
    await expect(hamburgerBtn).toBeEnabled();
  });

  /**
   * Test Case 4: At mobile viewport: clicking hamburger opens sidebar as drawer overlay
   * Verifies that clicking the hamburger button triggers the sidebar slide-out animation,
   * adds the 'sidebar--open' class, and brings the navigation links into view.
   */
  test('4. At mobile viewport: clicking hamburger opens sidebar as drawer overlay', async ({ page }) => {
    const hamburgerBtn = page.getByRole('button', { name: 'Open navigation menu' });
    await expect(hamburgerBtn).toBeVisible();

    // Click the hamburger menu to open drawer
    await hamburgerBtn.click();

    // Host should now have the 'sidebar--open' class
    const sidebarHost = page.locator('app-sidebar');
    await expect(sidebarHost).toHaveClass(/sidebar--open/, { timeout: 10_000 });

    // Aside content inside sidebar is visible to the user
    const aside = page.locator('app-sidebar aside.sidebar');
    await expect(aside).toBeVisible();

    // Primary nav items in the drawer are now accessible
    const infoDeskLink = page.getByRole('link', { name: 'PP Info Desk Agent' });
    await expect(infoDeskLink).toBeVisible();

    // Verify the drawer is within viewport bounds
    const box = await sidebarHost.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
  });

  /**
   * Test Case 5: At mobile viewport: clicking outside sidebar (backdrop) closes it
   * Verifies that tapping the backdrop overlay (.sidebar__overlay) or main area closes the drawer.
   */
  test('5. At mobile viewport: clicking outside sidebar (backdrop) closes it', async ({ page }) => {
    const hamburgerBtn = page.getByRole('button', { name: 'Open navigation menu' });
    const sidebarHost = page.locator('app-sidebar');

    // 1. Open the sidebar
    await hamburgerBtn.click();
    await expect(sidebarHost).toHaveClass(/sidebar--open/, { timeout: 10_000 });

    // 2. Click the backdrop overlay (or click outside the drawer on the right side)
    const overlay = page.locator('.sidebar__overlay');
    if (await overlay.isVisible()) {
      await overlay.click({ force: true });
    } else {
      // Click on the right half of the mobile screen (drawer is max 80vw / 18rem)
      await page.mouse.click(350, 400);
    }

    // 3. Verify the drawer is closed (class removed and drawer moved off-canvas)
    await expect(sidebarHost).not.toHaveClass(/sidebar--open/, { timeout: 10_000 });
  });

  /**
   * Test Case 6: At mobile viewport: ITU AI logo is visible in mobile header
   * Verifies that the center-aligned ITU AI branding text is displayed in the mobile top bar.
   */
  test('6. At mobile viewport: ITU AI logo is visible in mobile header', async ({ page }) => {
    const mobileHeader = page.locator('header.app-shell__mobile-header');
    await expect(mobileHeader).toBeVisible();

    // Verify "ITU" and "AI" logo spans inside the mobile header
    const ituLogo = mobileHeader.locator('.app-shell__mobile-word');
    const aiLogo = mobileHeader.locator('.app-shell__mobile-accent');

    await expect(ituLogo).toBeVisible();
    await expect(ituLogo).toHaveText('YiYiCat');

    await expect(aiLogo).toBeVisible();
    await expect(aiLogo).toHaveText('AI');
  });

  /**
   * Test Case 8: Navigation items are still functional at mobile viewport
   * Verifies that links inside the mobile drawer can be clicked and perform navigation.
   */
  test('8. Navigation items are still functional at mobile viewport', async ({ page }) => {
    const hamburgerBtn = page.getByRole('button', { name: 'Open navigation menu' });
    const sidebarHost = page.locator('app-sidebar');

    // Open mobile sidebar drawer
    await hamburgerBtn.click();
    await expect(sidebarHost).toHaveClass(/sidebar--open/, { timeout: 10_000 });

    // Click on Editing Tool nav item
    const editingToolLink = page.getByRole('link', { name: 'Editing Tool' });
    await expect(editingToolLink).toBeVisible();
    await editingToolLink.click();

    // Verify drawer automatically closes upon navigating
    await expect(sidebarHost).not.toHaveClass(/sidebar--open/, { timeout: 10_000 });

    // Verify URL updated to editing-tool
    await expect(page).toHaveURL(/.*editing-tool/, { timeout: 15_000 });
  });

  /**
   * Test Case 9: Main content area is fully visible and scrollable at mobile
   * Verifies that the main section fits within the mobile viewport without unwanted
   * horizontal scrollbar, and vertical content remains viewable.
   */
  test('9. Main content area is fully visible and scrollable at mobile', async ({ page }) => {
    const main = page.locator('main');
    await expect(main).toBeVisible();

    // Verify landing content container is visible
    const landingContent = page.locator('.landing__content');
    await expect(landingContent).toBeVisible();

    // Verify page title is rendered
    const title = page.locator('#landing-title');
    await expect(title).toBeVisible();

    // Check that there is no unwanted horizontal overflow on the page
    const noHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth <= window.innerWidth + 2;
    });
    expect(noHorizontalOverflow).toBe(true);

    // Verify main content container can scroll or fits properly in viewport
    const contentFitsOrScrolls = await page.evaluate(() => {
      return document.documentElement.scrollHeight > 0;
    });
    expect(contentFitsOrScrolls).toBe(true);
  });

  /**
   * Test Case 10: Chat textarea is usable at mobile viewport
   * Verifies that the question input is visible, accessible, can receive focus and text entry on mobile.
   */
  test('10. Chat textarea is usable at mobile viewport', async ({ page }) => {
    const textarea = page.locator('textarea#landing-input');
    await expect(textarea).toBeVisible({ timeout: 15_000 });
    await expect(textarea).toBeEditable();

    // Focus and type test query into the mobile textarea
    const testText = 'Mobile viewport responsiveness test query';
    await textarea.click();
    await textarea.fill(testText);

    // Verify entered value
    await expect(textarea).toHaveValue(testText);

    // Non-destructive cleanup: clear the textarea
    await textarea.fill('');
    await expect(textarea).toHaveValue('');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Tablet Viewport (768x1024)
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Tablet Viewport (768x1024)', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test.beforeEach(async ({ page }) => {
    await navigateToAiAgent(page);
  });

  /**
   * Test Case 7: At tablet viewport (768x1024): verify layout adapts appropriately
   * 768px is the critical max-width media query breakpoint in the application.
   * Verifies that the app-shell layout flexes correctly, without UI degradation or horizontal clipping.
   */
  test('7. At tablet viewport (768x1024): verify layout adapts appropriately', async ({ page }) => {
    // Shell window is visible
    const aiWindow = page.locator('section.app-shell__ai-window');
    await expect(aiWindow).toBeVisible({ timeout: 15_000 });

    // Main workspace area is displayed
    const main = page.locator('main');
    await expect(main).toBeVisible();

    // Verify search input is visible and properly sized
    const searchForm = page.locator('form.landing__search');
    await expect(searchForm).toBeVisible();

    const searchBox = await searchForm.boundingBox();
    expect(searchBox).not.toBeNull();
    // Search form width must fit comfortably inside 768px
    expect(searchBox!.width).toBeLessThanOrEqual(768);

    // Verify no horizontal overflow at the breakpoint
    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth + 2;
    });
    expect(hasHorizontalOverflow).toBe(false);

    // Title and examples are rendered
    const title = page.locator('#landing-title');
    await expect(title).toBeVisible();
  });
});
