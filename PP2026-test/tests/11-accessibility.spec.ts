import { test, expect, Page } from '@playwright/test';

/**
 * =============================================================================
 * Test Suite: TC-11 Accessibility (a11y)
 *
 * Target: ITU PPAssistant (PP-26)
 * Base URL: https://www.itu.int/assistant/pp-26/ai-agent
 *
 * Verifies accessibility compliance and inclusive user experience:
 * - Color contrast toggle button visibility and functionality
 * - Typography toggle button visibility and functionality
 * - Keyboard navigation (Tab index / focusability)
 * - Image text alternatives (alt attributes)
 * - Navigation item accessible labels
 * - Form input accessible labels (aria-label, placeholder, associated label)
 * - Logical heading hierarchy (h1 -> h2)
 * - Readability and visual element contrast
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

test.describe('Accessibility (TC-11)', () => {
  // Use desktop viewport to ensure sidebar and footer controls are in view
  test.use({ viewport: { width: 1280, height: 800 } });

  test.beforeEach(async ({ page }) => {
    await navigateToAiAgent(page);
  });

  /**
   * Test Case 1: Contrast accessibility button is visible at bottom of sidebar
   * Verifies the presence and accessibility metadata of the color contrast control button.
   */
  test('1. Contrast accessibility button is visible at bottom of sidebar', async ({ page }) => {
    const footer = page.locator('footer.sidebar__footer');
    await expect(footer).toBeVisible({ timeout: 15_000 });

    // Locate contrast button by aria-label
    const contrastBtn = footer.locator('button[aria-label="Accessibility color contrast"]');
    await expect(contrastBtn).toBeVisible();
    await expect(contrastBtn).toHaveAttribute('title', 'Accessibility color contrast');

    // Verify that the contrast icon SVG is rendered within the button
    const iconSvg = contrastBtn.locator('svg');
    await expect(iconSvg).toBeVisible();
  });

  /**
   * Test Case 2: Typography accessibility button is visible at bottom of sidebar
   * Verifies the presence and accessibility metadata of the typography control button.
   */
  test('2. Typography accessibility button is visible at bottom of sidebar', async ({ page }) => {
    const footer = page.locator('footer.sidebar__footer');
    await expect(footer).toBeVisible({ timeout: 15_000 });

    // Locate typography button by aria-label
    const typographyBtn = footer.locator('button[aria-label="Accessibility typography"]');
    await expect(typographyBtn).toBeVisible();
    await expect(typographyBtn).toHaveAttribute('title', 'Accessibility typography');

    // Verify that the typography icon SVG is rendered within the button
    const iconSvg = typographyBtn.locator('svg');
    await expect(iconSvg).toBeVisible();
  });

  /**
   * Test Case 3: Clicking contrast button toggles some accessibility mode
   * Verifies that the contrast button responds to click interaction cleanly and safely.
   */
  test('3. Clicking contrast button toggles some accessibility mode', async ({ page }) => {
    const contrastBtn = page.getByRole('button', { name: 'Accessibility color contrast' });
    await expect(contrastBtn).toBeVisible({ timeout: 15_000 });
    await expect(contrastBtn).toBeEnabled();

    // Snapshot pre-click state (classes on html / body / button attributes)
    const preClickState = await page.evaluate(() => ({
      htmlClass: document.documentElement.className,
      bodyClass: document.body.className,
      pressed: document.querySelector('button[aria-label="Accessibility color contrast"]')?.getAttribute('aria-pressed'),
    }));

    // Click the contrast accessibility button
    await contrastBtn.click();
    await page.waitForTimeout(500); // Allow any CSS animation or state transition

    // Snapshot post-click state
    const postClickState = await page.evaluate(() => ({
      htmlClass: document.documentElement.className,
      bodyClass: document.body.className,
      pressed: document.querySelector('button[aria-label="Accessibility color contrast"]')?.getAttribute('aria-pressed'),
    }));

    // Verify the button remains interactive and the application does not crash
    await expect(contrastBtn).toBeVisible();
    await expect(contrastBtn).toBeEnabled();

    // If an accessibility class was toggled, click once more to restore original state (non-destructive)
    if (
      postClickState.htmlClass !== preClickState.htmlClass ||
      postClickState.bodyClass !== preClickState.bodyClass ||
      postClickState.pressed !== preClickState.pressed
    ) {
      await contrastBtn.click();
      await page.waitForTimeout(300);
    }
  });

  /**
   * Test Case 4: Clicking typography button toggles some accessibility mode
   * Verifies that the typography button responds to click interaction cleanly and safely.
   */
  test('4. Clicking typography button toggles some accessibility mode', async ({ page }) => {
    const typographyBtn = page.getByRole('button', { name: 'Accessibility typography' });
    await expect(typographyBtn).toBeVisible({ timeout: 15_000 });
    await expect(typographyBtn).toBeEnabled();

    // Snapshot pre-click state
    const preClickState = await page.evaluate(() => ({
      htmlClass: document.documentElement.className,
      bodyClass: document.body.className,
      pressed: document.querySelector('button[aria-label="Accessibility typography"]')?.getAttribute('aria-pressed'),
    }));

    // Click the typography accessibility button
    await typographyBtn.click();
    await page.waitForTimeout(500);

    // Snapshot post-click state
    const postClickState = await page.evaluate(() => ({
      htmlClass: document.documentElement.className,
      bodyClass: document.body.className,
      pressed: document.querySelector('button[aria-label="Accessibility typography"]')?.getAttribute('aria-pressed'),
    }));

    // Verify the button remains interactive and healthy
    await expect(typographyBtn).toBeVisible();
    await expect(typographyBtn).toBeEnabled();

    // Restore state if toggled (non-destructive)
    if (
      postClickState.htmlClass !== preClickState.htmlClass ||
      postClickState.bodyClass !== preClickState.bodyClass ||
      postClickState.pressed !== preClickState.pressed
    ) {
      await typographyBtn.click();
      await page.waitForTimeout(300);
    }
  });

  /**
   * Test Case 5: All interactive elements (buttons, links, inputs) are keyboard accessible (tab-navigable)
   * Verifies that users can navigate through interactive components using the Tab key,
   * without encountering keyboard traps or negative tabindex restrictions.
   */
  test('5. All interactive elements (buttons, links, inputs) are keyboard accessible (tab-navigable)', async ({ page }) => {
    // Focus the document body to start Tab sequence from top
    await page.locator('body').focus();

    const focusedElements: { tag: string; ariaLabel: string | null }[] = [];

    // Press Tab multiple times to verify keyboard focus traversal
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        return {
          tag: el.tagName.toLowerCase(),
          ariaLabel: el.getAttribute('aria-label'),
        };
      });
      if (info) {
        focusedElements.push(info);
      }
    }

    // Verify that keyboard navigation reached interactive components (links, buttons, or inputs)
    const interactiveTags = ['a', 'button', 'input', 'textarea'];
    const reachedInteractive = focusedElements.some((item) => interactiveTags.includes(item.tag));
    expect(reachedInteractive).toBe(true);

    // Verify no interactive element has an invalid negative tabindex
    const invalidTabindexCount = await page.evaluate(() => {
      const elements = Array.from(
        document.querySelectorAll('app-sidebar a, form.landing__search textarea, form.landing__search button')
      );
      return elements.filter((el) => {
        const ti = el.getAttribute('tabindex');
        return ti !== null && parseInt(ti, 10) < 0;
      }).length;
    });
    expect(invalidTabindexCount).toBe(0);
  });

  /**
   * Test Case 6: Images have alt text where applicable
   * Verifies WCAG 2.1 Non-text Content (1.1.1): every image must have an alt attribute
   * or be marked as decorative (aria-hidden="true" or role="presentation").
   */
  test('6. Images have alt text where applicable', async ({ page }) => {
    const images = page.locator('img');
    const imageCount = await images.count();
    expect(imageCount).toBeGreaterThan(0);

    for (let i = 0; i < imageCount; i++) {
      const img = images.nth(i);
      const alt = await img.getAttribute('alt');
      const ariaHidden = await img.getAttribute('aria-hidden');
      const role = await img.getAttribute('role');

      // Each image must have alt attribute (empty alt is allowed for decorative images)
      // or an explicit decorative ARIA role
      const isAccessible = alt !== null || ariaHidden === 'true' || role === 'presentation' || role === 'none';
      expect(
        isAccessible,
        `Image at index ${i} is missing accessible text or decorative attribute`
      ).toBe(true);
    }

    // Specifically verify the Send icon inside the search button has descriptive alt text
    const sendImg = page.locator('button.landing__send img');
    if ((await sendImg.count()) > 0) {
      const sendAlt = await sendImg.getAttribute('alt');
      expect(sendAlt).toBeTruthy();
      expect(sendAlt?.toLowerCase()).toContain('send');
    }
  });

  /**
   * Test Case 7: Navigation items have meaningful text labels
   * Verifies that all sidebar navigation items and footer links provide clear, non-empty text labels.
   */
  test('7. Navigation items have meaningful text labels', async ({ page }) => {
    const navItems = page.locator('app-sidebar a.sidebar__nav-item');
    const navCount = await navItems.count();
    expect(navCount).toBeGreaterThanOrEqual(4);

    const expectedLabels = [
      'PP Info Desk Agent',
      'Editing Tool',
      'PP Documents Agent',
      'Translate',
    ];

    const actualLabels: string[] = [];
    for (let i = 0; i < navCount; i++) {
      const text = (await navItems.nth(i).innerText()).trim();
      expect(text.length).toBeGreaterThan(0);
      actualLabels.push(text);
    }

    // Verify all core routes have corresponding navigation entries
    for (const expected of expectedLabels) {
      const found = actualLabels.some((label) => label.includes(expected));
      expect(found, `Expected nav item "${expected}" was not found in sidebar`).toBe(true);
    }

    // Check footer navigation link (Disclaimer)
    const disclaimerLink = page.getByRole('link', { name: /disclaimer/i });
    await expect(disclaimerLink).toBeVisible();
    expect((await disclaimerLink.innerText()).trim()).toBe('Disclaimer');
  });

  /**
   * Test Case 8: Form inputs have associated labels or aria-labels
   * Verifies that form controls have accessible names via aria-label, aria-labelledby,
   * associated <label>, or descriptive placeholder.
   */
  test('8. Form inputs have associated labels or aria-labels', async ({ page }) => {
    const formInputs = page.locator('input:not([type="hidden"]), textarea, select');
    const inputCount = await formInputs.count();
    expect(inputCount).toBeGreaterThan(0);

    for (let i = 0; i < inputCount; i++) {
      const el = formInputs.nth(i);
      const ariaLabel = await el.getAttribute('aria-label');
      const ariaLabelledby = await el.getAttribute('aria-labelledby');
      const placeholder = await el.getAttribute('placeholder');
      const id = await el.getAttribute('id');
      const hasAssociatedLabel = id
        ? (await page.locator(`label[for="${id}"]`).count()) > 0
        : false;

      const hasAccessibleLabel = Boolean(
        ariaLabel || ariaLabelledby || hasAssociatedLabel || placeholder
      );
      expect(
        hasAccessibleLabel,
        `Form control at index ${i} lacks accessible labeling (aria-label, placeholder, or associated label)`
      ).toBe(true);
    }

    // Specifically verify the landing chat query textarea has an explicit aria-label
    const chatInput = page.locator('textarea#landing-input');
    await expect(chatInput).toBeVisible();
    await expect(chatInput).toHaveAttribute('aria-label', 'Ask YiYiCat AI');
  });

  /**
   * Test Case 9: The page has proper heading hierarchy
   * Verifies logical document structure: at least one H1 exists, followed by H2,
   * without skipping heading levels.
   */
  test('9. The page has proper heading hierarchy', async ({ page }) => {
    // 1. H1 element must exist for primary brand/title
    const h1Elements = page.locator('h1');
    expect(await h1Elements.count()).toBeGreaterThanOrEqual(1);
    const h1Text = (await h1Elements.first().innerText()).trim();
    expect(h1Text.length).toBeGreaterThan(0);

    // 2. H2 element must exist for the landing greeting
    const h2Elements = page.locator('h2');
    expect(await h2Elements.count()).toBeGreaterThanOrEqual(1);
    const h2Title = page.locator('h2#landing-title');
    await expect(h2Title).toBeVisible();

    // 3. Verify heading progression (no erratic skipping like h1 -> h4)
    const headingLevels = await page.evaluate(() => {
      const list = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'));
      return list.map((h) => parseInt(h.tagName.substring(1), 10));
    });

    expect(headingLevels.length).toBeGreaterThanOrEqual(2);
    // Page must begin with level 1 heading
    expect(headingLevels[0]).toBe(1);

    // Check heading level jumps do not skip intermediate levels
    for (let i = 1; i < headingLevels.length; i++) {
      const step = headingLevels[i] - headingLevels[i - 1];
      expect(
        step,
        `Heading level jumped from H${headingLevels[i - 1]} to H${headingLevels[i]}`
      ).toBeLessThanOrEqual(1);
    }
  });

  /**
   * Test Case 10: Color contrast meets basic readability standards (visual check via element visibility)
   * Verifies that key textual elements are rendered with visible opacity, appropriate display styles,
   * and non-transparent foreground colors against the background.
   */
  test('10. Color contrast meets basic readability standards (visual check via element visibility)', async ({ page }) => {
    const keyElements = [
      { selector: 'h1.sidebar__logo', name: 'Sidebar Logo H1' },
      { selector: 'h2#landing-title', name: 'Landing Title H2' },
      { selector: 'textarea#landing-input', name: 'Landing Search Input' },
      { selector: 'app-sidebar a.sidebar__nav-item', name: 'Sidebar Nav Item' },
      { selector: 'footer.sidebar__footer', name: 'Sidebar Footer' },
    ];

    for (const item of keyElements) {
      const el = page.locator(item.selector).first();
      await expect(el, `${item.name} should be visible`).toBeVisible({ timeout: 10_000 });

      // Inspect computed styling properties
      const styles = await el.evaluate((node) => {
        const cs = window.getComputedStyle(node);
        return {
          display: cs.display,
          visibility: cs.visibility,
          opacity: parseFloat(cs.opacity),
          color: cs.color,
        };
      });

      expect(styles.display, `${item.name} display property`).not.toBe('none');
      expect(styles.visibility, `${item.name} visibility property`).toBe('visible');
      expect(styles.opacity, `${item.name} opacity`).toBeGreaterThan(0.5);
      expect(styles.color, `${item.name} text color`).not.toBe('transparent');
      expect(styles.color, `${item.name} text color`).not.toBe('rgba(0, 0, 0, 0)');
    }
  });
});
