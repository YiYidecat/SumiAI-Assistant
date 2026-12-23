import { test, expect, type Page, type Locator } from '@playwright/test';

/**
 * 02-navigation.spec.ts - Sidebar Navigation Test Suite
 *
 * Target: Live deployed Angular 18 SPA at https://www.itu.int/assistant/pp-26
 *
 * This test suite verifies that the primary navigation sidebar works correctly across all routes,
 * inspecting navigation item presence, icons, route transitions, active highlighting, branding,
 * footer links, and accessibility controls.
 *
 * All tests are NON-DESTRUCTIVE (read-only) and run against the live production environment.
 */

// Helper to construct normalized app routes under the base path
const APP_BASE = '/assistant/pp-26';
const getAppUrl = (route: string) => {
  const cleanRoute = route.startsWith('/') ? route : `/${route}`;
  return `${APP_BASE}${cleanRoute}`;
};

/**
 * Common helper to navigate to an app route and wait for Angular and sidebar hydration.
 */
async function navigateToAppRoute(page: Page, route: string = '/ai-agent') {
  const targetUrl = getAppUrl(route);
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });

  // Wait for Angular app-root and sidebar component to be fully mounted and visible
  const sidebar = page.locator('app-sidebar aside[aria-label="Primary navigation"], aside.sidebar');
  await sidebar.first().waitFor({ state: 'visible', timeout: 30_000 });
}

/**
 * Returns strongly typed locators for sidebar components.
 */
function getSidebarLocators(page: Page) {
  const sidebar = page.locator('app-sidebar aside[aria-label="Primary navigation"], aside.sidebar').first();
  const brand = sidebar.locator('.sidebar__brand');
  const logo = sidebar.locator('.sidebar__logo');
  const poweredBy = sidebar.locator('.sidebar__powered');
  const nav = sidebar.locator('nav.sidebar__nav');
  const navItems = nav.locator('a.sidebar__nav-item');
  const footer = sidebar.locator('footer.sidebar__footer');
  const disclaimerLink = footer.locator('a[routerLink="/disclaimer"], a[aria-label="Open disclaimer"], a:has-text("Disclaimer")');
  const feedbackBtn = footer.locator('button[aria-label="Open feedback"], button:has-text("Feedback")');
  const accessibilityContainer = footer.locator('.sidebar__accessibility, [aria-label="Accessibility controls"]');
  const contrastBtn = accessibilityContainer.locator('button[aria-label="Accessibility color contrast"], button[title="Accessibility color contrast"]');
  const typographyBtn = accessibilityContainer.locator('button[aria-label="Accessibility typography"], button[title="Accessibility typography"]');

  return {
    sidebar,
    brand,
    logo,
    poweredBy,
    nav,
    navItems,
    footer,
    disclaimerLink,
    feedbackBtn,
    accessibilityContainer,
    contrastBtn,
    typographyBtn,
  };
}

test.describe('Sidebar Navigation Suite', () => {
  test.beforeEach(async ({ page }) => {
    // Start each test on the /ai-agent page
    await navigateToAppRoute(page, '/ai-agent');
  });

  /**
   * Test 1: Verify sidebar is visible and contains all 4 primary navigation items.
   */
  test('1. Sidebar is visible and contains 4 navigation items: "PP Info Desk Agent", "Editing Tool", "PP Documents Agent", "Translate"', async ({ page }) => {
    const { sidebar, navItems } = getSidebarLocators(page);

    // Verify sidebar container is visible
    await expect(sidebar).toBeVisible({ timeout: 15_000 });

    // Verify exactly 4 navigation items are present
    await expect(navItems).toHaveCount(4, { timeout: 15_000 });

    const expectedLabels = [
      'PP Info Desk Agent',
      'Editing Tool',
      'PP Documents Agent',
      'Translate',
    ];

    // Verify each navigation item is visible and contains the expected label
    for (let i = 0; i < expectedLabels.length; i++) {
      const item = navItems.nth(i);
      await expect(item).toBeVisible({ timeout: 10_000 });
      await expect(item).toContainText(expectedLabels[i]);
    }
  });

  /**
   * Test 2: Verify each nav item has an SVG icon element.
   */
  test('2. Each nav item has the correct icon (verify the icon element exists)', async ({ page }) => {
    const { navItems } = getSidebarLocators(page);
    const count = await navItems.count();

    expect(count).toBe(4);

    for (let i = 0; i < count; i++) {
      const item = navItems.nth(i);
      const icon = item.locator('svg');

      // Verify the SVG element exists and is rendered
      await expect(icon).toBeVisible({ timeout: 10_000 });

      // Verify non-zero bounding box dimensions for the rendered icon
      const box = await icon.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(0);
      expect(box!.height).toBeGreaterThan(0);
    }
  });

  /**
   * Test 3: Clicking 'PP Info Desk Agent' navigates to /ai-agent.
   */
  test('3. Clicking "PP Info Desk Agent" navigates to /ai-agent', async ({ page }) => {
    const { navItems } = getSidebarLocators(page);

    // First navigate to another page (Editing Tool) so that clicking 'PP Info Desk Agent' demonstrates a real route change
    const editingToolItem = navItems.filter({ hasText: 'Editing Tool' });
    await editingToolItem.click();
    await expect(page).toHaveURL(/.*\/editing-tool/, { timeout: 20_000 });

    // Now click 'PP Info Desk Agent' to navigate back to /ai-agent
    const infoDeskItem = navItems.filter({ hasText: 'PP Info Desk Agent' });
    await infoDeskItem.click();

    // Verify URL updates to /ai-agent
    await expect(page).toHaveURL(/.*\/ai-agent/, { timeout: 20_000 });

    // Verify the AI Agent landing view is visible
    const chatLanding = page.locator('app-chat-landing');
    await expect(chatLanding).toBeVisible({ timeout: 20_000 });
  });

  /**
   * Test 4: Clicking 'Editing Tool' navigates to /editing-tool.
   */
  test('4. Clicking "Editing Tool" navigates to /editing-tool', async ({ page }) => {
    const { navItems } = getSidebarLocators(page);

    const editingToolItem = navItems.filter({ hasText: 'Editing Tool' });
    await editingToolItem.click();

    // Verify URL updates to /editing-tool
    await expect(page).toHaveURL(/.*\/editing-tool/, { timeout: 20_000 });

    // Verify the editing tool page component is rendered
    const editingToolComponent = page.locator('app-editing-tool');
    await expect(editingToolComponent).toBeVisible({ timeout: 20_000 });
  });

  /**
   * Test 5: Clicking 'PP Documents Agent' navigates to /pp-documents-agent (or /login if not authenticated).
   */
  test('5. Clicking "PP Documents Agent" navigates to /pp-documents-agent (or /login if not authenticated)', async ({ page }) => {
    const { navItems } = getSidebarLocators(page);

    const ppDocsItem = navItems.filter({ hasText: 'PP Documents Agent' });
    await ppDocsItem.click();

    // authGuard protects /pp-documents-agent: redirects unauthenticated users to /login,
    // or permits access if authenticated. Both valid behaviors are tested here.
    await expect(page).toHaveURL(/.*\/(pp-documents-agent|login)/, { timeout: 20_000 });

    // Verify either the PP Documents Agent or the Login page component has rendered
    const docsOrLogin = page.locator('app-pp-documents-agent, app-login');
    await expect(docsOrLogin.first()).toBeVisible({ timeout: 20_000 });
  });

  /**
   * Test 6: Clicking 'Translate' navigates to /translate.
   */
  test('6. Clicking "Translate" navigates to /translate', async ({ page }) => {
    const { navItems } = getSidebarLocators(page);

    const translateItem = navItems.filter({ hasText: 'Translate' });
    await translateItem.click();

    // Verify URL updates to /translate
    await expect(page).toHaveURL(/.*\/translate/, { timeout: 20_000 });

    // Verify the translate component is rendered
    const translateComponent = page.locator('app-translate');
    await expect(translateComponent).toBeVisible({ timeout: 20_000 });
  });

  /**
   * Test 7: Active nav item has visual highlighting (active class or style).
   */
  test('7. Active nav item has visual highlighting (active class or style)', async ({ page }) => {
    const { navItems } = getSidebarLocators(page);

    // Navigate to /translate to test active state highlighting
    const translateItem = navItems.filter({ hasText: 'Translate' });
    await translateItem.click();
    await expect(page).toHaveURL(/.*\/translate/, { timeout: 20_000 });

    // Verify the Translate nav item receives the active class
    await expect(translateItem).toHaveClass(/sidebar__nav-item--active/, { timeout: 15_000 });

    // Verify that other non-active items do NOT have the active class
    const inactiveItems = [
      navItems.filter({ hasText: 'PP Info Desk Agent' }),
      navItems.filter({ hasText: 'Editing Tool' }),
      navItems.filter({ hasText: 'PP Documents Agent' }),
    ];

    for (const item of inactiveItems) {
      await expect(item).not.toHaveClass(/sidebar__nav-item--active/);
    }
  });

  /**
   * Test 8: When on /ai-agent, the 'PP Info Desk Agent' nav item is highlighted.
   */
  test('8. When on /ai-agent, the "PP Info Desk Agent" nav item is highlighted', async ({ page }) => {
    const { navItems } = getSidebarLocators(page);

    // Confirm we are on /ai-agent
    await expect(page).toHaveURL(/.*\/ai-agent/, { timeout: 15_000 });

    // The 'PP Info Desk Agent' item must have the active class
    const infoDeskItem = navItems.filter({ hasText: 'PP Info Desk Agent' });
    await expect(infoDeskItem).toHaveClass(/sidebar__nav-item--active/, { timeout: 15_000 });

    // Other items must not be active
    const inactiveItems = [
      navItems.filter({ hasText: 'Editing Tool' }),
      navItems.filter({ hasText: 'PP Documents Agent' }),
      navItems.filter({ hasText: 'Translate' }),
    ];

    for (const item of inactiveItems) {
      await expect(item).not.toHaveClass(/sidebar__nav-item--active/);
    }
  });

  /**
   * Test 9: ITU logo/branding is visible in sidebar.
   */
  test('9. YiYiCat AI logo/branding is visible in sidebar', async ({ page }) => {
    const { brand, logo, poweredBy } = getSidebarLocators(page);

    // Verify branding container is visible
    await expect(brand).toBeVisible({ timeout: 15_000 });

    // Verify logo header is visible and contains "ITU" and "AI"
    await expect(logo).toBeVisible({ timeout: 15_000 });
    await expect(logo).toContainText('YiYiCat');
    await expect(logo).toContainText('AI');

    // Verify "Powered by ITU" tagline is visible
    await expect(poweredBy).toBeVisible({ timeout: 15_000 });
    await expect(poweredBy).toContainText('Minimal AI Workspace');
  });

  /**
   * Test 10: Sidebar footer contains 'Disclaimer' link.
   */
  test('10. Sidebar footer contains "Disclaimer" link', async ({ page }) => {
    const { footer, disclaimerLink } = getSidebarLocators(page);

    // Verify footer area is visible
    await expect(footer).toBeVisible({ timeout: 15_000 });

    // Verify Disclaimer link is visible and contains expected text
    await expect(disclaimerLink).toBeVisible({ timeout: 15_000 });
    await expect(disclaimerLink).toContainText('Disclaimer');

    // Verify Disclaimer link has an associated launch icon (SVG)
    const icon = disclaimerLink.locator('svg');
    await expect(icon).toBeVisible({ timeout: 10_000 });
  });

  /**
   * Test 11: Sidebar footer contains 'Feedback' button.
   */
  test('11. Sidebar footer contains "Feedback" button', async ({ page }) => {
    const { footer, feedbackBtn } = getSidebarLocators(page);

    // Verify footer area is visible
    await expect(footer).toBeVisible({ timeout: 15_000 });

    // Verify Feedback button is visible and contains expected text
    await expect(feedbackBtn).toBeVisible({ timeout: 15_000 });
    await expect(feedbackBtn).toContainText('Feedback');

    // Verify Feedback button has an associated launch icon (SVG)
    const icon = feedbackBtn.locator('svg');
    await expect(icon).toBeVisible({ timeout: 10_000 });
  });

  /**
   * Test 12: Clicking 'Disclaimer' in footer navigates to /disclaimer.
   */
  test('12. Clicking "Disclaimer" in footer navigates to /disclaimer', async ({ page }) => {
    const { disclaimerLink } = getSidebarLocators(page);

    // Click Disclaimer link in the footer
    await disclaimerLink.click();

    // Verify URL updates to /disclaimer
    await expect(page).toHaveURL(/.*\/disclaimer/, { timeout: 20_000 });

    // Verify the disclaimer / error page component has rendered
    const disclaimerContainer = page.locator('app-disclaimer, app-error-page, .error-page-container');
    await expect(disclaimerContainer.first()).toBeVisible({ timeout: 20_000 });
  });

  /**
   * Test 13: Accessibility buttons (contrast, typography) are visible at bottom of sidebar.
   */
  test('13. Accessibility buttons (contrast, typography) are visible at bottom of sidebar', async ({ page }) => {
    const { accessibilityContainer, contrastBtn, typographyBtn } = getSidebarLocators(page);

    // Verify the accessibility controls wrapper is visible
    await expect(accessibilityContainer).toBeVisible({ timeout: 15_000 });

    // Verify Color Contrast accessibility button is visible and has an SVG icon
    await expect(contrastBtn).toBeVisible({ timeout: 15_000 });
    await expect(contrastBtn.locator('svg')).toBeVisible({ timeout: 10_000 });

    // Verify Typography accessibility button is visible and has an SVG icon
    await expect(typographyBtn).toBeVisible({ timeout: 15_000 });
    await expect(typographyBtn.locator('svg')).toBeVisible({ timeout: 10_000 });

    // Verify exactly 2 accessibility round buttons exist
    const roundButtons = accessibilityContainer.locator('button.sidebar__round-button');
    await expect(roundButtons).toHaveCount(2, { timeout: 15_000 });
  });
});
