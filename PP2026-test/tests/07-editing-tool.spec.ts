import { test, expect, type Page } from '@playwright/test';

/**
 * =============================================================================
 * Test Suite: 07-editing-tool.spec.ts
 * Description: Editing Tool Page (/editing-tool) End-to-End Tests
 *
 * Target: ITU AI Platform (PPAssistant PP-26)
 * Base URL: https://www.itu.int/assistant/pp-26
 * Framework: Angular 18 Standalone SPA + Tailwind CSS + IBM Carbon Components
 *
 * This test suite verifies:
 *  1. Page loads and shows main editing workspace
 *  2. Main textarea is visible and editable
 *  3. Character counter is visible showing '0 / 20,000 characters' initially
 *  4. Typing text updates the character counter in real-time
 *  5. Typing 100 characters shows correct count
 *  6. File dropzone area is present
 *  7. Submit button exists
 *  8. Settings panel/right drawer exists with tabs: 'Settings', 'History'
 *  9. Settings tab contains:
 *     - Output language selector (dropdown)
 *     - Analysis depth slider (0-100 range)
 *     - 'Make it shorter' toggle switch
 *     - 'Custom Instructions' textarea
 *     - 'Apply' button
 *  10. History tab shows 'No history yet.' placeholder
 *  11. Textarea auto-resizes when content exceeds initial height
 *
 * SAFETY / NON-DESTRUCTIVE RULES:
 *  - Read-only operations only.
 *  - Do NOT submit content to avoid triggering mock or live backend actions.
 *  - Resilient to live network delays with generous timeouts and Angular hydration waiting.
 * =============================================================================
 */

// Serial execution to avoid overloading live site
test.describe.configure({ mode: 'serial' });

/**
 * Helper to safely resolve route paths against baseURL, properly preserving
 * subpaths such as '/assistant/pp-26' regardless of leading or trailing slashes.
 */
function resolveUrl(routePath: string, baseURL?: string): string {
  if (!baseURL) return routePath;
  const base = baseURL.endsWith('/') ? baseURL : `${baseURL}/`;
  const cleanPath = routePath.startsWith('/') ? routePath.slice(1) : routePath;
  return `${base}${cleanPath}`;
}

/**
 * Helper to ensure the Angular SPA root shell is mounted and DOM is stable.
 */
async function waitForAngularApp(page: Page, timeout = 30_000): Promise<void> {
  await page.locator('app-root').waitFor({ state: 'attached', timeout });
  await page.waitForLoadState('domcontentloaded');
}

test.describe('Editing Tool Page (/editing-tool)', () => {
  // Generous timeout for live production tests
  test.setTimeout(60_000);

  test.beforeEach(async ({ page, baseURL }) => {
    // Navigate directly to the editing-tool route
    const targetUrl = resolveUrl('/editing-tool', baseURL);
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await waitForAngularApp(page);

    // Wait for editing tool main workspace to be rendered
    const workspace = page.locator('.editing-tool__workspace, app-editing-tool');
    await expect(workspace.first()).toBeVisible({ timeout: 30_000 });
  });

  /**
   * Test 1: Page loads and shows main editing workspace
   * Verifies that the editing tool component loads, displaying the main heading
   * ("Draft it. ITU AI refines it.") and the workspace search/editing container.
   */
  test('1. Page loads and shows main editing workspace', async ({ page }) => {
    // Verify root component is present
    const editingToolComp = page.locator('app-editing-tool');
    await expect(editingToolComp).toBeAttached({ timeout: 15_000 });

    // Verify main workspace section is visible
    const workspace = page.locator('.editing-tool__workspace');
    await expect(workspace).toBeVisible({ timeout: 15_000 });

    // Verify main title heading with Gibson styling
    const title = page.locator('.editing-tool__title');
    await expect(title).toBeVisible();
    await expect(title).toHaveRole('heading', { level: 2 });

    // Verify title contains brand prefix, ITU AI span, and suffix: "Draft it. ITU AI refines it."
    const titleText = await title.textContent();
    expect(titleText).toContain('Draft it.');
    expect(titleText).toContain('YiYiCat');
    expect(titleText).toContain('AI');
    expect(titleText).toContain('refines it.');

    // Verify ITU and AI sub-elements in the title
    const logoItu = title.locator('.brand-word');
    await expect(logoItu).toBeVisible();
    await expect(logoItu).toHaveText(/YiYiCat/);

    const logoAi = title.locator('.brand-accent');
    await expect(logoAi).toBeVisible();
    await expect(logoAi).toHaveText(/AI/);

    // Verify editing tool search/card container is visible
    const searchForm = page.locator('form.editing-tool__search');
    await expect(searchForm).toBeVisible();
  });

  /**
   * Test 2: Main textarea is visible and editable
   * Verifies that the primary text input area is visible, enabled, editable,
   * has the expected placeholder and maxlength attribute, and can receive keyboard focus.
   */
  test('2. Main textarea is visible and editable', async ({ page }) => {
    const textarea = page.locator('textarea.editing-tool__input');
    await expect(textarea).toBeVisible({ timeout: 15_000 });

    // Verify editable and enabled states
    await expect(textarea).toBeEnabled();
    await expect(textarea).toBeEditable();

    // Verify placeholder text hints usage ("Paste your content to improve it.")
    await expect(textarea).toHaveAttribute('placeholder', 'Paste your content to improve it.');

    // Verify maximum character limit attribute is set to 20,000
    await expect(textarea).toHaveAttribute('maxlength', '20000');

    // Verify focus capability
    await textarea.focus();
    await expect(textarea).toBeFocused();
  });

  /**
   * Test 3: Character counter is visible showing '0 / 20,000 characters' initially
   * Verifies that the character counter element is rendered below the textarea
   * and displays the initial 0 count out of 20,000 characters.
   */
  test("3. Character counter is visible showing '0 / 20,000 characters' initially", async ({ page }) => {
    const counter = page.locator('.editing-tool__counter');
    await expect(counter).toBeVisible({ timeout: 15_000 });

    // Flexible regex matching '0/20,000 characters' or '0 / 20,000 characters'
    await expect(counter).toHaveText(/0\s*\/\s*20[,.]?000\s*characters/i);
  });

  /**
   * Test 4: Typing text updates the character counter in real-time
   * Verifies that typing input into the textarea immediately updates the counter
   * with the accurate count, and clearing the textarea resets it back to 0.
   */
  test('4. Typing text updates the character counter in real-time', async ({ page }) => {
    const textarea = page.locator('textarea.editing-tool__input');
    const counter = page.locator('.editing-tool__counter');

    await expect(textarea).toBeVisible({ timeout: 15_000 });
    await expect(counter).toBeVisible({ timeout: 15_000 });

    // Step 1: Verify starting state is 0
    await textarea.fill('');
    await textarea.dispatchEvent('input');
    await expect(counter).toHaveText(/0\s*\/\s*20[,.]?000\s*characters/i);

    // Step 2: Enter test sample text (24 characters)
    const testSample = 'Testing real-time update';
    expect(testSample.length).toBe(24);

    await textarea.fill(testSample);
    await textarea.dispatchEvent('input');

    // Verify counter reflects exactly 24 characters
    await expect(counter).toHaveText(/24\s*\/\s*20[,.]?000\s*characters/i);

    // Step 3: Append more characters (total 45 characters)
    const updatedSample = 'Testing real-time update with additional text';
    expect(updatedSample.length).toBe(45);

    await textarea.fill(updatedSample);
    await textarea.dispatchEvent('input');

    // Verify updated count in real-time
    await expect(counter).toHaveText(/45\s*\/\s*20[,.]?000\s*characters/i);

    // Step 4: Clean up (non-destructive) and verify reset to 0
    await textarea.fill('');
    await textarea.dispatchEvent('input');
    await expect(counter).toHaveText(/0\s*\/\s*20[,.]?000\s*characters/i);
  });

  /**
   * Test 5: Typing 100 characters shows correct count
   * Verifies that entering exactly 100 characters updates the counter to '100 / 20,000 characters'.
   */
  test('5. Typing 100 characters shows correct count', async ({ page }) => {
    const textarea = page.locator('textarea.editing-tool__input');
    const counter = page.locator('.editing-tool__counter');

    await expect(textarea).toBeVisible({ timeout: 15_000 });

    // Construct a deterministic string of exactly 100 characters
    const text100 = 'International Telecommunication Union AI Assistant editing tool verification text with 100 chars ok!';
    expect(text100.length).toBe(100);

    // Fill the 100 characters into the textarea
    await textarea.fill(text100);
    await textarea.dispatchEvent('input');

    // Verify counter shows '100 / 20,000 characters' (or '100/20,000 characters')
    await expect(counter).toHaveText(/100\s*\/\s*20[,.]?000\s*characters/i);

    // Clean up input value (non-destructive)
    await textarea.fill('');
    await textarea.dispatchEvent('input');
    await expect(counter).toHaveText(/0\s*\/\s*20[,.]?000\s*characters/i);
  });

  /**
   * Test 6: File dropzone area is present
   * Verifies that the <app-file-dropzone> component wraps the editing layout,
   * is properly attached to the DOM, visible, and has positive layout dimensions.
   */
  test('6. File dropzone area is present', async ({ page }) => {
    const dropzone = page.locator('app-file-dropzone');
    await expect(dropzone).toBeAttached({ timeout: 15_000 });
    await expect(dropzone).toBeVisible();

    // Verify the file dropzone encloses the editing tool layout
    const layout = dropzone.locator('.editing-tool-layout');
    await expect(layout).toBeVisible();

    // Verify dropzone has positive bounding box dimensions
    const box = await dropzone.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(0);
    expect(box!.height).toBeGreaterThan(0);
  });

  /**
   * Test 7: Submit button exists
   * Verifies that the primary submit/send button is rendered, enabled, has type="submit",
   * has accessible ARIA label, and contains the send icon image.
   * Note: We intentionally do NOT click it to keep the test strictly non-destructive.
   */
  test('7. Submit button exists', async ({ page }) => {
    const submitBtn = page.locator('button.editing-tool__send');
    await expect(submitBtn).toBeVisible({ timeout: 15_000 });
    await expect(submitBtn).toBeEnabled();

    // Verify button type and accessible label
    await expect(submitBtn).toHaveAttribute('type', 'submit');
    await expect(submitBtn).toHaveAttribute('aria-label', 'Send content');

    // Verify send icon inside the button
    const sendIcon = submitBtn.locator('img');
    await expect(sendIcon).toBeVisible();
    await expect(sendIcon).toHaveAttribute('alt', 'Send');
  });

  /**
   * Test 8: Settings panel/right drawer exists with tabs: 'Settings', 'History'
   * Verifies the presence of the right aside drawer (<aside class="right-side">),
   * the tablist container, and both 'Settings' and 'History' interactive tab buttons.
   */
  test("8. Settings panel/right drawer exists with tabs: 'Settings', 'History'", async ({ page }) => {
    const rightPanel = page.locator('aside.right-side');
    await expect(rightPanel).toBeVisible({ timeout: 15_000 });

    // Verify accessible role and label
    await expect(rightPanel).toHaveAttribute('aria-label', 'Editing tool side panel');

    // Verify tablist container
    const tablist = rightPanel.locator('div[role="tablist"]');
    await expect(tablist).toBeVisible();
    await expect(tablist).toHaveAttribute('aria-label', 'Editing tool panel');

    // Verify 'Settings' tab button
    const settingsTab = tablist.locator('button[role="tab"]', { hasText: 'Settings' });
    await expect(settingsTab).toBeVisible();
    await expect(settingsTab).toBeEnabled();

    // Verify 'History' tab button
    const historyTab = tablist.locator('button[role="tab"]', { hasText: 'History' });
    await expect(historyTab).toBeVisible();
    await expect(historyTab).toBeEnabled();

    // Verify default active tab is 'Settings'
    await expect(settingsTab).toHaveAttribute('aria-selected', 'true');
    await expect(settingsTab).toHaveClass(/right-side__tab--active/);
    await expect(historyTab).toHaveAttribute('aria-selected', 'false');

    // Test tab switching: Click 'History'
    await historyTab.click();
    await expect(historyTab).toHaveAttribute('aria-selected', 'true');
    await expect(historyTab).toHaveClass(/right-side__tab--active/);
    await expect(settingsTab).toHaveAttribute('aria-selected', 'false');

    // Switch back to 'Settings' tab
    await settingsTab.click();
    await expect(settingsTab).toHaveAttribute('aria-selected', 'true');
    await expect(settingsTab).toHaveClass(/right-side__tab--active/);
  });

  /**
   * Test 9: Settings tab contains:
   *  - Output language selector (dropdown)
   *  - Analysis depth slider (0-100 range)
   *  - 'Make it shorter' toggle switch
   *  - 'Custom Instructions' textarea
   *  - 'Apply' button
   */
  test('9. Settings tab contains all configuration controls', async ({ page }) => {
    const settingsPanel = page.locator('form.right-side__panel[role="tabpanel"]');
    await expect(settingsPanel).toBeVisible({ timeout: 15_000 });

    // 1. Output language selector (dropdown)
    const languageLabel = settingsPanel.locator('.field__Output-language');
    await expect(languageLabel).toBeVisible();
    await expect(languageLabel).toHaveText(/Output language/i);

    const languageSelect = settingsPanel.locator('select.field__control');
    await expect(languageSelect).toBeVisible();
    await expect(languageSelect).toBeEnabled();
    await expect(languageSelect).toHaveAttribute('aria-label', 'Output language');

    // Verify available options include 'English'
    const englishOption = languageSelect.locator('option', { hasText: 'English' });
    await expect(englishOption).toBeAttached();

    // 2. Analysis depth slider (0-100 range)
    const depthLabel = settingsPanel.locator('.field--range .field__label');
    await expect(depthLabel).toBeVisible();
    await expect(depthLabel).toHaveText(/Analysis depth/i);

    // Verify range labels: Standard & Deep
    const rangeLabels = settingsPanel.locator('.field__range-labels');
    await expect(rangeLabels).toBeVisible();
    await expect(rangeLabels).toContainText('Standard');
    await expect(rangeLabels).toContainText('Deep');

    // Verify slider element and attributes
    const depthSlider = settingsPanel.locator('input.field__range[type="range"]');
    await expect(depthSlider).toBeVisible();
    await expect(depthSlider).toBeEnabled();
    await expect(depthSlider).toHaveAttribute('min', '0');
    await expect(depthSlider).toHaveAttribute('max', '100');
    await expect(depthSlider).toHaveAttribute('aria-label', 'Analysis depth');

    // Verify slider is interactive (test adjusting value and restoring)
    const initialDepth = await depthSlider.inputValue();
    await depthSlider.fill('75');
    await depthSlider.dispatchEvent('input');
    await expect(depthSlider).toHaveValue('75');
    // Restore initial value
    await depthSlider.fill(initialDepth);
    await depthSlider.dispatchEvent('input');

    // 3. 'Make it shorter' toggle switch
    const switchRow = settingsPanel.locator('label.switch-row');
    await expect(switchRow).toBeVisible();
    await expect(switchRow).toContainText('Make it shorter');

    const toggleCheckbox = settingsPanel.locator('input.switch-row__input[type="checkbox"]');
    await expect(toggleCheckbox).toBeAttached();
    await expect(toggleCheckbox).toHaveAttribute('aria-label', 'Make it shorter');

    // Initial state is unchecked
    await expect(toggleCheckbox).not.toBeChecked();

    // Click label to toggle on
    await switchRow.click();
    await expect(toggleCheckbox).toBeChecked();

    // Click label to toggle back off
    await switchRow.click();
    await expect(toggleCheckbox).not.toBeChecked();

    // 4. 'Custom Instructions' textarea
    const customInstructionsLabel = settingsPanel.locator('label.field', { hasText: 'Custom Instructions' });
    await expect(customInstructionsLabel).toBeVisible();

    const customTextarea = settingsPanel.locator('textarea.field__textarea');
    await expect(customTextarea).toBeVisible();
    await expect(customTextarea).toBeEnabled();
    await expect(customTextarea).toBeEditable();
    await expect(customTextarea).toHaveAttribute('placeholder', 'Type any requirements for the editing...');

    // Test typing custom instruction and cleaning up
    const sampleInstruction = 'Use formal diplomatic tone suitable for ITU resolution.';
    await customTextarea.fill(sampleInstruction);
    await expect(customTextarea).toHaveValue(sampleInstruction);
    await customTextarea.fill('');
    await expect(customTextarea).toHaveValue('');

    // 5. 'Apply' button
    const applyButton = settingsPanel.locator('button.right-side__apply');
    await expect(applyButton).toBeVisible();
    await expect(applyButton).toBeEnabled();
    await expect(applyButton).toHaveAttribute('type', 'button');
    await expect(applyButton).toHaveText(/Apply/i);
  });

  /**
   * Test 10: History tab shows 'No history yet.' placeholder
   * Verifies that switching to the History tab renders the history panel
   * containing the empty state paragraph with text 'No history yet.'.
   */
  test("10. History tab shows 'No history yet.' placeholder", async ({ page }) => {
    const historyTab = page.locator('button[role="tab"]', { hasText: 'History' });
    await expect(historyTab).toBeVisible({ timeout: 15_000 });

    // Click on the History tab
    await historyTab.click();

    // Verify history panel is displayed
    const historyPanel = page.locator('.right-side__history[role="tabpanel"]');
    await expect(historyPanel).toBeVisible({ timeout: 10_000 });
    await expect(historyPanel).toHaveAttribute('aria-label', 'History');

    // Verify empty state placeholder paragraph
    const emptyPlaceholder = historyPanel.locator('.right-side__history-empty');
    await expect(emptyPlaceholder).toBeVisible();
    await expect(emptyPlaceholder).toHaveText('No history yet.');

    // Verify Settings panel is unmounted when History is active
    const settingsPanel = page.locator('form.right-side__panel');
    await expect(settingsPanel).not.toBeVisible();

    // Switch back to Settings tab to reset view
    const settingsTab = page.locator('button[role="tab"]', { hasText: 'Settings' });
    await settingsTab.click();
    await expect(settingsPanel).toBeVisible();
  });

  /**
   * Test 11: Textarea auto-resizes when content exceeds initial height
   * Verifies that the appAutoResize directive triggers height expansion when
   * multi-line content is typed, and restores smaller height when text is cleared.
   */
  test('11. Textarea auto-resizes when content exceeds initial height', async ({ page }) => {
    const textarea = page.locator('textarea.editing-tool__input');
    await expect(textarea).toBeVisible({ timeout: 15_000 });

    // Ensure textarea is empty and read baseline height
    await textarea.fill('');
    await textarea.dispatchEvent('input');
    const initialHeight = await textarea.evaluate((el: HTMLTextAreaElement) => el.offsetHeight);
    expect(initialHeight).toBeGreaterThan(0);

    // Multi-line text designed to exceed single line height
    const multiLineContent = [
      'Line 1: Document review for the ITU Plenipotentiary Conference (PP-26).',
      'Line 2: Reviewing resolution proposals on international telecommunication regulations.',
      'Line 3: Ensuring gender equality and mainstreaming within telecommunication policies.',
      'Line 4: Evaluating cybersecurity standards, critical infrastructure, and resilience.',
      'Line 5: Analyzing digital connectivity in developing and least developed countries.',
      'Line 6: Checking that the textarea height expands proportionally with multi-line inputs.',
      'Line 7: Final paragraph to verify auto-resize directive hostlistener updates height.',
    ].join('\n');

    // Fill multi-line text and dispatch input event to trigger auto-resize
    await textarea.fill(multiLineContent);
    await textarea.dispatchEvent('input');

    // Wait briefly for layout reflow
    await page.waitForTimeout(300);

    // Evaluate expanded height
    const expandedHeight = await textarea.evaluate((el: HTMLTextAreaElement) => el.offsetHeight);
    expect(expandedHeight).toBeGreaterThan(initialHeight);

    // Clear content and verify height shrinks back
    await textarea.fill('');
    await textarea.dispatchEvent('input');
    await page.waitForTimeout(300);

    const resetHeight = await textarea.evaluate((el: HTMLTextAreaElement) => el.offsetHeight);
    expect(resetHeight).toBeLessThan(expandedHeight);
  });
});
