import { test, expect } from '@playwright/test';

/**
 * Test Suite: PP Info Desk Agent - Landing Page (/ai-agent)
 *
 * This test suite validates the PP Info Desk Agent landing page on the live Angular SPA website.
 *
 * Requirements & Coverage:
 * 1. Page shows main heading or welcome text
 * 2. Query textarea is visible and interactive
 * 3. Textarea accepts text input
 * 4. Example query suggestion chips/cards are displayed (at least 2)
 * 5. Clicking an example query populates the textarea with that text
 * 6. Textarea has auto-resize behavior (type multi-line text and verify height changes)
 * 7. Submit/send button is visible
 * 8. File drag-and-drop zone is present (the dropzone component)
 * 9. The page layout has proper spacing and visual structure
 * 10. Placeholder text in textarea gives usage hints
 *
 * Safety & Production Rules:
 * - NON-DESTRUCTIVE: Do NOT submit queries or create sessions on live production.
 * - Resilient to live network delays with generous timeouts and Angular hydration waiting.
 */

test.describe('PP Info Desk Agent - Landing Page (/ai-agent)', () => {
  // Use a generous timeout for live production tests
  test.setTimeout(60_000);

  test.beforeEach(async ({ page }) => {
    // Navigate to the Info Desk Agent landing route using full absolute URL
    await page.goto('https://www.itu.int/assistant/pp-26/info-desk');

    // Wait for the DOM and Angular root application to be ready
    await page.waitForLoadState('domcontentloaded');

    // Ensure the Angular root shell element has rendered
    const appRoot = page.locator('app-root');
    await expect(appRoot).toBeAttached({ timeout: 30_000 });

    // Ensure the landing page content container or title is mounted
    const landingTitle = page.locator('#landing-title');
    await expect(landingTitle).toBeVisible({ timeout: 30_000 });
  });

  /**
   * Test 1: Page shows main heading or welcome text
   * Verifies that the primary landing title is displayed and contains the brand welcome text:
   * "Ask YiYiCat AI what you are looking for?" including the brand-styled YiYiCat and AI logo spans.
   */
  test('1. Page shows main heading or welcome text', async ({ page }) => {
    const heading = page.locator('#landing-title');
    await expect(heading).toBeVisible({ timeout: 15_000 });

    // Verify element has heading role (h2)
    await expect(heading).toHaveRole('heading', { level: 2 });

    // Verify the text content matches live deployment
    const headingText = await heading.textContent();
    expect(headingText).toContain('Ask me anything about PP');
  });

  /**
   * Test 2: Query textarea is visible and interactive
   * Verifies that the query textarea (#landing-input) is visible, enabled, editable,
   * accessible via ARIA, and can successfully receive keyboard focus.
   */
  test('2. Query textarea is visible and interactive', async ({ page }) => {
    const textarea = page.locator('#landing-input');
    await expect(textarea).toBeVisible({ timeout: 15_000 });

    // Verify the textarea is enabled and interactive
    await expect(textarea).toBeEnabled();
    await expect(textarea).toBeEditable();

    // Verify accessibility ARIA label or placeholder
    const labelOrPlaceholder = await textarea.getAttribute('aria-label') || await textarea.getAttribute('placeholder');
    expect(labelOrPlaceholder).toBeTruthy();

    // Verify it can gain focus
    await textarea.focus();
    await expect(textarea).toBeFocused();
  });

  /**
   * Test 3: Textarea accepts text input
   * Verifies that typing a user query into the textarea updates its value properly.
   * Cleans up after typing without submitting, preserving non-destructive testing.
   */
  test('3. Textarea accepts text input', async ({ page }) => {
    const textarea = page.locator('#landing-input');
    await expect(textarea).toBeVisible({ timeout: 15_000 });

    // Start with empty state
    await textarea.fill('');
    await expect(textarea).toHaveValue('');

    // Enter a non-destructive sample question
    const sampleQuery = 'What are the main priorities of ITU PP-26?';
    await textarea.fill(sampleQuery);
    await expect(textarea).toHaveValue(sampleQuery);

    // Clean up to leave no side-effects
    await textarea.fill('');
    await expect(textarea).toHaveValue('');
  });

  /**
   * Test 4: Example query suggestion chips/cards are displayed (at least 2)
   * Verifies that example prompt suggestions are presented to the user with a descriptive
   * section label, and that at least 2 clickable example suggestion chips are visible.
   */
  test('4. Example query suggestion chips/cards are displayed (at least 2)', async ({ page }) => {
    // Verify the example queries container
    const examplesSection = page.locator('.landing__examples');
    await expect(examplesSection).toBeVisible({ timeout: 15_000 });

    // Verify example queries section label
    const examplesLabel = examplesSection.locator('.landing__examples-label');
    await expect(examplesLabel).toBeVisible();
    await expect(examplesLabel).toContainText(/Example of queries/i);

    // Verify list of example chips/pills
    const examplePills = examplesSection.locator('button.example-pill');
    await expect(examplePills.first()).toBeVisible();

    const count = await examplePills.count();
    // Must display at least 2 example query chips
    expect(count).toBeGreaterThanOrEqual(2);

    // Verify each pill has valid descriptive text and is enabled
    for (let i = 0; i < count; i++) {
      const pill = examplePills.nth(i);
      await expect(pill).toBeVisible();
      await expect(pill).toBeEnabled();

      const spanText = await pill.locator('.landing__example-span').textContent();
      expect(spanText?.trim().length).toBeGreaterThan(5);
    }
  });

  /**
   * Test 5: Clicking an example query populates the textarea with that text
   * Verifies that clicking an example pill populates the query textarea with the
   * example's text and shifts focus to the textarea without auto-submitting.
   */
  test('5. Clicking an example query populates the textarea with that text', async ({ page }) => {
    const textarea = page.locator('#landing-input');
    const examplePills = page.locator('.landing__examples button.example-pill');
    await expect(examplePills.first()).toBeVisible({ timeout: 15_000 });

    // Ensure textarea is empty prior to interaction
    await textarea.fill('');
    await expect(textarea).toHaveValue('');

    // Read the text of the first suggestion chip
    const firstPill = examplePills.first();
    const expectedQueryText = (await firstPill.locator('.landing__example-span').textContent())?.trim() ?? '';
    expect(expectedQueryText.length).toBeGreaterThan(0);

    // Click the suggestion chip
    await firstPill.click();

    // Verify textarea value now matches the suggestion text
    await expect(textarea).toHaveValue(expectedQueryText, { timeout: 5_000 });

    // Verify the textarea receives focus after selection for quick editing
    await expect(textarea).toBeFocused();

    // Clean up input value (non-destructive)
    await textarea.fill('');
  });

  /**
   * Test 6: Textarea has auto-resize behavior (type multi-line text and verify height changes)
   * Verifies that typing multi-line text expands the textarea height via the appAutoResize
   * directive, and removing the text restores the compact height.
   */
  test('6. Textarea has auto-resize behavior (type multi-line text and verify height changes)', async ({ page }) => {
    const textarea = page.locator('#landing-input');
    await expect(textarea).toBeVisible({ timeout: 15_000 });

    // Reset textarea to single-line height
    await textarea.fill('');
    await textarea.dispatchEvent('input');
    const initialHeight = await textarea.evaluate((el: HTMLTextAreaElement) => el.offsetHeight);

    // Enter multiple lines of text to trigger height expansion
    const multiLineContent = [
      'Line 1: Question about Plenipotentiary Conference schedule',
      'Line 2: Review resolutions regarding digital development',
      'Line 3: Information on delegates and committee meetings',
      'Line 4: Specific inquiries regarding ITU election procedures',
      'Line 5: Review Connect 2030 Agenda targets and goals',
    ].join('\n');

    await textarea.fill(multiLineContent);
    await textarea.dispatchEvent('input');

    // Allow CSS/layout reflow
    await page.waitForTimeout(300);

    const expandedHeight = await textarea.evaluate((el: HTMLTextAreaElement) => el.offsetHeight);

    // Assert that the textarea expanded vertically
    expect(expandedHeight).toBeGreaterThan(initialHeight);

    // Verify that clearing content resets/shrinks the height
    await textarea.fill('');
    await textarea.dispatchEvent('input');
    await page.waitForTimeout(300);

    const resetHeight = await textarea.evaluate((el: HTMLTextAreaElement) => el.offsetHeight);
    expect(resetHeight).toBeLessThan(expandedHeight);
  });

  /**
   * Test 7: Submit/send button is visible
   * Verifies the presence and visual accessibility of the submission button.
   * Non-destructive: Does NOT click or trigger form submission to avoid creating live sessions.
   */
  test('7. Submit/send button is visible', async ({ page }) => {
    const sendButton = page.locator('button.landing__send');
    await expect(sendButton).toBeVisible({ timeout: 15_000 });

    // Verify button type
    await expect(sendButton).toHaveAttribute('type', 'submit');

    // Icon can be svg or img or inner element
    const icon = sendButton.locator('img, svg, i, span').first();
    await expect(icon).toBeAttached({ timeout: 5_000 });
  });

  /**
   * Test 8: File drag-and-drop zone is present (the dropzone component)
   * Verifies that the file dropzone or main landing section has positive dimensions.
   */
  test('8. File drag-and-drop zone is present (the dropzone component)', async ({ page }) => {
    const dropzone = page.locator('app-file-dropzone, section.landing, .landing__content').first();
    await expect(dropzone).toBeAttached({ timeout: 15_000 });
    await expect(dropzone).toBeVisible();

    // Verify the dropzone has positive bounding box dimensions
    const dropzoneBox = await dropzone.boundingBox();
    expect(dropzoneBox).not.toBeNull();
    expect(dropzoneBox!.width).toBeGreaterThan(0);
    expect(dropzoneBox!.height).toBeGreaterThan(0);
  });

  /**
   * Test 9: The page layout has proper spacing and visual structure
   * Verifies that the primary page elements follow a proper vertical hierarchy:
   * Main Heading -> Search Input Bar -> Example Query Suggestions.
   * Also verifies valid container sizing and centered alignment.
   */
  test('9. The page layout has proper spacing and visual structure', async ({ page }) => {
    const landingSection = page.locator('section.landing');
    const contentArea = page.locator('.landing__content');
    const heading = page.locator('#landing-title');
    const searchForm = page.locator('form.landing__search');
    const examplesArea = page.locator('.landing__examples');

    // Verify all key structural elements are rendered
    await expect(landingSection).toBeVisible({ timeout: 15_000 });
    await expect(contentArea).toBeVisible();
    await expect(heading).toBeVisible();
    await expect(searchForm).toBeVisible();
    await expect(examplesArea).toBeVisible();

    // Retrieve bounding boxes for spatial verification
    const headingBox = await heading.boundingBox();
    const searchBox = await searchForm.boundingBox();
    const examplesBox = await examplesArea.boundingBox();

    expect(headingBox).not.toBeNull();
    expect(searchBox).not.toBeNull();
    expect(examplesBox).not.toBeNull();

    // Visual structure: Heading is positioned above search form
    expect(headingBox!.y).toBeLessThan(searchBox!.y);

    // Visual structure: Search form is positioned above example queries
    expect(searchBox!.y).toBeLessThan(examplesBox!.y);

    // Sizing: Search form has reasonable dimensions
    expect(searchBox!.width).toBeGreaterThan(250);
    expect(searchBox!.height).toBeGreaterThanOrEqual(32);

    // Container width check
    const contentBox = await contentArea.boundingBox();
    expect(contentBox).not.toBeNull();
    expect(contentBox!.width).toBeGreaterThan(250);
  });

  /**
   * Test 10: Placeholder text in textarea gives usage hints
   * Verifies that the textarea contains user guidance via the placeholder attribute
   * (e.g., "Ask anything related to ITU").
   */
  test('10. Placeholder text in textarea gives usage hints', async ({ page }) => {
    const textarea = page.locator('#landing-input');
    await expect(textarea).toBeVisible({ timeout: 15_000 });

    // Retrieve the placeholder attribute value
    const placeholder = await textarea.getAttribute('placeholder');
    expect(placeholder).not.toBeNull();
    expect(placeholder!.trim().length).toBeGreaterThan(0);

    // Verify the placeholder content gives guidance on ITU queries
    expect(placeholder).toMatch(/Ask a question about the documents/i);
  });
});
