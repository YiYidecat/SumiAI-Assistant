import { test, expect, type Page } from '@playwright/test';

/**
 * =============================================================================
 * Test Suite: 06-pp-documents.spec.ts
 * Description: PP Documents Agent Page End-to-End Tests (/pp-documents-agent)
 *
 * Target: ITU AI Platform (PPAssistant PP-26)
 * Base URL: https://www.itu.int/assistant/pp-26
 * Framework: Angular 18 Standalone SPA + Tailwind CSS + IBM Carbon Components
 *
 * This test suite verifies:
 *  1. Page loads successfully when authenticated (not redirected to /login)
 *  2. Document category filter tabs are visible:
 *     - 'All' / 'PP Info Desk Agent'
 *     - 'Resolutions'
 *     - 'Contributions'
 *     - 'Constitution'
 *     - 'Convention'
 *  3. Default tab is selected/active ('PP Info Desk Agent' / 'all')
 *  4. Clicking each tab changes the active tab styling (aria-selected, active class)
 *  5. Example query cards are displayed (proper content, clickable, non-empty)
 *  6. Query cards change/filter when switching tabs (category-specific filtering)
 *  7. Query textarea is visible and accepts input (interactive, editable, non-destructive)
 *  8. File attachment area is present (dropzone component, upload button, hidden input)
 *  9. Conversation history panel (right sidebar) exists (header, New Chat button)
 * 10. Conversation history shows list of past sessions or empty state message
 * 11. Each session in history has a title and timestamp (if sessions are present)
 *
 * SAFETY / NON-DESTRUCTIVE RULES:
 *  - Read-only operations only.
 *  - DO NOT create new chat sessions or submit queries on the live production backend.
 *  - DO NOT click the submit/send button or press Enter to trigger session creation.
 *  - Clean up any typed query text immediately without sending.
 *  - Resilient to live production network delays with generous timeouts.
 * =============================================================================
 */

// Serial execution to avoid race conditions against the live production server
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

test.describe('PP Documents Agent (/pp-documents-agent)', () => {
  // Use a generous timeout for live production testing
  test.setTimeout(60_000);

  test.beforeEach(async ({ page, baseURL }) => {
    // Ensure authentication state exists in localStorage as a safety net
    // (Preserves existing token if already injected via Playwright storageState)
    await page.addInitScript(() => {
      if (!localStorage.getItem('yiyicat_access_token')) {
        localStorage.setItem('yiyicat_access_token', 'mock_authenticated_session_token');
        localStorage.setItem(
          'yiyicat_user_info',
          JSON.stringify({
            id: 'itu-authenticated-user',
            username: 'ITU Test User',
            email: 'test.user@itu.int',
          })
        );
      }
    });

    // Navigate to the protected PP Documents Agent route
    const docsUrl = resolveUrl('/pp-documents-agent', baseURL);
    await page.goto(docsUrl, { waitUntil: 'domcontentloaded' });
    await waitForAngularApp(page);

    // Wait for the PP Documents Agent component to be mounted
    await page.locator('app-pp-documents-agent').waitFor({ state: 'attached', timeout: 30_000 });
  });

  /**
   * Test 1: Page loads successfully when authenticated (not redirected to /login)
   * Verifies that the Angular authGuard permits navigation when authenticated,
   * the URL stays at /pp-documents-agent, and primary page elements render.
   */
  test('1. Page loads successfully when authenticated (not redirected to /login)', async ({ page }) => {
    // Verify current URL does NOT redirect to /login
    await expect(page).not.toHaveURL(/.*\/login/, { timeout: 15_000 });
    expect(page.url()).toContain('/pp-documents-agent');

    // Verify root component for PP Documents Agent is visible
    const component = page.locator('app-pp-documents-agent');
    await expect(component).toBeVisible({ timeout: 20_000 });

    // Verify main page title is visible and contains expected branding
    const title = page.locator('#pp-docs-title, .pp-docs__title');
    await expect(title).toBeVisible({ timeout: 15_000 });
    await expect(title).toContainText(/Ask/i);
    await expect(title).toContainText(/what you are looking for\?/i);

    // Verify ITU and AI branded typography inside the title
    const logoItu = page.locator('.pp-docs .brand-word');
    const logoAi = page.locator('.pp-docs .brand-accent');
    await expect(logoItu).toBeVisible();
    await expect(logoItu).toHaveText(/YiYiCat/);
    await expect(logoAi).toBeVisible();
    await expect(logoAi).toHaveText(/AI/);

    // Verify subtitle text explaining the document coverage
    const subtitle = page.locator('.pp-docs__subtitle');
    await expect(subtitle).toBeVisible();
    await expect(subtitle).toContainText(/PP-22 resolutions and contributions/i);
  });

  /**
   * Test 2: Document category filter tabs are visible: 'All'/'PP Info Desk Agent', 'Resolutions', 'Contributions', 'Constitution', 'Convention'
   * Verifies that the category navigation bar contains all 5 required document filter tabs.
   */
  test('2. Document category filter tabs are visible: \'All\'/\'PP Info Desk Agent\', \'Resolutions\', \'Contributions\', \'Constitution\', \'Convention\'', async ({ page }) => {
    // Locate the tabs container
    const tabList = page.locator('nav.pp-docs__tabs[role="tablist"]');
    await expect(tabList).toBeVisible({ timeout: 15_000 });
    await expect(tabList).toHaveAttribute('aria-label', 'Document category filter');

    // Expected category tabs: [tabId, displayLabelRegex]
    const expectedTabs = [
      { id: 'all', regex: /PP Info Desk Agent|All/i },
      { id: 'resolutions', regex: /Resolutions/i },
      { id: 'contributions', regex: /Contributions/i },
      { id: 'constitution', regex: /Constitution/i },
      { id: 'convention', regex: /Convention/i },
    ];

    // Verify all 5 tab buttons exist and are visible
    const tabs = tabList.locator('button[role="tab"]');
    await expect(tabs).toHaveCount(expectedTabs.length);

    for (const tabInfo of expectedTabs) {
      const tabButton = page.locator(`#pp-docs-tab-${tabInfo.id}`);
      await expect(tabButton).toBeVisible({ timeout: 10_000 });
      await expect(tabButton).toBeEnabled();
      await expect(tabButton).toHaveText(tabInfo.regex);
      await expect(tabButton).toHaveAttribute('role', 'tab');
      await expect(tabButton).toHaveAttribute('aria-controls', 'pp-docs-cards');
    }
  });

  /**
   * Test 3: Default tab is selected/active
   * Verifies that when the page initially loads, the default tab ('all' / 'PP Info Desk Agent')
   * is highlighted as active with aria-selected="true" and the active styling class.
   */
  test('3. Default tab is selected/active', async ({ page }) => {
    const defaultTab = page.locator('#pp-docs-tab-all');
    await expect(defaultTab).toBeVisible({ timeout: 15_000 });

    // Verify default tab has active styling and aria-selected="true"
    await expect(defaultTab).toHaveAttribute('aria-selected', 'true');
    await expect(defaultTab).toHaveClass(/pp-docs__tab--active/);

    // Verify non-default tabs are NOT selected
    const otherTabIds = ['resolutions', 'contributions', 'constitution', 'convention'];
    for (const id of otherTabIds) {
      const otherTab = page.locator(`#pp-docs-tab-${id}`);
      await expect(otherTab).toHaveAttribute('aria-selected', 'false');
      await expect(otherTab).not.toHaveClass(/pp-docs__tab--active/);
    }
  });

  /**
   * Test 4: Clicking each tab changes the active tab styling
   * Sequentially clicks each category tab and verifies that the active styling
   * (pp-docs__tab--active class and aria-selected="true") updates accordingly.
   */
  test('4. Clicking each tab changes the active tab styling', async ({ page }) => {
    const tabIds = ['resolutions', 'contributions', 'constitution', 'convention', 'all'];

    for (const tabId of tabIds) {
      const tabButton = page.locator(`#pp-docs-tab-${tabId}`);
      await expect(tabButton).toBeVisible({ timeout: 10_000 });

      // Click the tab
      await tabButton.click();

      // Verify the clicked tab is now active
      await expect(tabButton).toHaveAttribute('aria-selected', 'true', { timeout: 5_000 });
      await expect(tabButton).toHaveClass(/pp-docs__tab--active/);

      // Verify other tabs lose active styling
      const otherTabs = tabIds.filter(id => id !== tabId);
      for (const otherId of otherTabs) {
        const otherTab = page.locator(`#pp-docs-tab-${otherId}`);
        await expect(otherTab).toHaveAttribute('aria-selected', 'false');
        await expect(otherTab).not.toHaveClass(/pp-docs__tab--active/);
      }
    }
  });

  /**
   * Test 5: Example query cards are displayed
   * Verifies that the example queries container exists and displays clickable cards
   * with meaningful prompt suggestions and appropriate ARIA accessibility attributes.
   */
  test('5. Example query cards are displayed', async ({ page }) => {
    // Ensure 'all' tab is selected to view all default example cards
    const allTab = page.locator('#pp-docs-tab-all');
    await allTab.click();

    // Verify example cards grid container
    const cardsGrid = page.locator('#pp-docs-cards.pp-docs__cards');
    await expect(cardsGrid).toBeVisible({ timeout: 15_000 });
    await expect(cardsGrid).toHaveAttribute('role', 'tabpanel');
    await expect(cardsGrid).toHaveAttribute('aria-label', 'Example queries');

    // Locate cards within the grid
    const cards = cardsGrid.locator('button.pp-docs__card');
    const cardCount = await cards.count();

    // Expect at least 1 example card to be displayed
    expect(cardCount).toBeGreaterThanOrEqual(1);

    // Verify each card is clickable, enabled, and has substantive text
    for (let i = 0; i < cardCount; i++) {
      const card = cards.nth(i);
      await expect(card).toBeVisible();
      await expect(card).toBeEnabled();

      const cardText = (await card.textContent())?.trim() ?? '';
      expect(cardText.length).toBeGreaterThan(10);

      // Verify accessible aria-label begins with "Ask: "
      const ariaLabel = await card.getAttribute('aria-label');
      expect(ariaLabel).toBeTruthy();
      expect(ariaLabel).toMatch(/^Ask:\s+/);
    }
  });

  /**
   * Test 6: Query cards change/filter when switching tabs (different categories show different queries)
   * Verifies that switching category tabs dynamically filters the displayed cards,
   * showing relevant category queries or the empty category notice.
   */
  test('6. Query cards change/filter when switching tabs (different categories show different queries)', async ({ page }) => {
    const cardsGrid = page.locator('#pp-docs-cards');
    const cards = cardsGrid.locator('button.pp-docs__card');

    // 1. Initial 'all' tab: should display all example cards
    await page.locator('#pp-docs-tab-all').click();
    await expect(cards.first()).toBeVisible({ timeout: 10_000 });
    const allCount = await cards.count();
    expect(allCount).toBeGreaterThanOrEqual(2);

    // 2. Switch to 'Resolutions' tab: should filter to resolution-specific queries
    await page.locator('#pp-docs-tab-resolutions').click();
    await expect(cards.first()).toBeVisible({ timeout: 10_000 });
    const resCount = await cards.count();
    expect(resCount).toBeGreaterThanOrEqual(1);
    expect(resCount).toBeLessThanOrEqual(allCount);

    // Verify card content relates to resolutions
    const firstResCardText = await cards.first().textContent();
    expect(firstResCardText).toMatch(/Resolution/i);

    // 3. Switch to 'Constitution' tab: should display constitution-specific queries
    await page.locator('#pp-docs-tab-constitution').click();
    await expect(cards.first()).toBeVisible({ timeout: 10_000 });
    const constCardText = await cards.first().textContent();
    expect(constCardText).toMatch(/Constitution/i);

    // 4. Switch to 'Convention' tab: should display convention-specific queries
    await page.locator('#pp-docs-tab-convention').click();
    await expect(cards.first()).toBeVisible({ timeout: 10_000 });
    const convCardText = await cards.first().textContent();
    expect(convCardText).toMatch(/Convention/i);

    // 5. Switch to 'Contributions' tab: if no cards exist, verify empty notice or empty count
    await page.locator('#pp-docs-tab-contributions').click();
    const contribCount = await cards.count();
    if (contribCount === 0) {
      const emptyMessage = cardsGrid.locator('.pp-docs__cards-empty');
      await expect(emptyMessage).toBeVisible({ timeout: 5_000 });
      await expect(emptyMessage).toContainText(/No example queries for this category yet/i);
    } else {
      expect(contribCount).toBeGreaterThanOrEqual(1);
    }

    // 6. Switch back to 'all' tab: returns to full card set
    await page.locator('#pp-docs-tab-all').click();
    await expect(cards).toHaveCount(allCount, { timeout: 5_000 });
  });

  /**
   * Test 7: Query textarea is visible and accepts input
   * Verifies that the search input textarea is present, interactive, accepts typed text,
   * and can be cleared safely without triggering queries or creating sessions.
   */
  test('7. Query textarea is visible and accepts input', async ({ page }) => {
    const textarea = page.locator('textarea#pp-docs-search-input');
    await expect(textarea).toBeVisible({ timeout: 15_000 });
    await expect(textarea).toBeEnabled();
    await expect(textarea).toBeEditable();

    // Verify placeholder text offers helpful guidance
    const placeholder = await textarea.getAttribute('placeholder');
    expect(placeholder).not.toBeNull();
    expect(placeholder).toMatch(/Ask a question about the documents/i);

    // Verify accessibility ARIA label
    await expect(textarea).toHaveAttribute('aria-label', 'Ask YiYiCat AI');

    // Test typing a sample non-destructive query
    const sampleQuery = 'What are the key resolutions adopted at ITU PP-22?';
    await textarea.fill(sampleQuery);
    await expect(textarea).toHaveValue(sampleQuery);

    // Non-destructive cleanup: clear the textarea immediately
    await textarea.fill('');
    await expect(textarea).toHaveValue('');

    // Verify submit button is visible but DO NOT click it
    const sendButton = page.locator('button.pp-docs__send[type="submit"]');
    await expect(sendButton).toBeVisible();
    await expect(sendButton).toHaveAttribute('aria-label', 'Send question');
  });

  /**
   * Test 8: File attachment area is present
   * Verifies that file attachment capabilities are present, including the dropzone component,
   * attachment trigger button, and the hidden file input with accepted formats (.pdf, .txt).
   */
  test('8. File attachment area is present', async ({ page }) => {
    // Verify outer file dropzone wrapper component is mounted
    const dropzone = page.locator('app-file-dropzone');
    await expect(dropzone).toBeAttached({ timeout: 15_000 });
    await expect(dropzone).toBeVisible();

    // Verify the "Add content" attachment tool button
    const attachButton = page.locator('button.pp-docs__tool-button');
    await expect(attachButton).toBeVisible({ timeout: 10_000 });
    await expect(attachButton).toBeEnabled();
    await expect(attachButton).toHaveAttribute('aria-label', 'Add content');

    // Verify the add icon SVG inside the button
    const addIcon = attachButton.locator('svg[ibmIcon="add"], svg');
    await expect(addIcon).toBeVisible();

    // Verify the hidden file input element with accepted file types
    const fileInput = page.locator('input[type="file"]');
    await expect(fileInput).toBeAttached();
    const acceptTypes = await fileInput.getAttribute('accept');
    expect(acceptTypes).toMatch(/\.pdf/i);
    expect(acceptTypes).toMatch(/\.txt/i);

    // Verify input supports multiple file selection
    await expect(fileInput).toHaveAttribute('multiple', '');
  });

  /**
   * Test 9: Conversation history panel (right sidebar) exists
   * Verifies that the right-side conversation history panel is mounted,
   * displays the "History" heading, and includes the "New Chat" button.
   */
  test('9. Conversation history panel (right sidebar) exists', async ({ page }) => {
    // Locate the conversation history panel component
    const historyPanelComponent = page.locator('app-conversation-history-panel');
    await expect(historyPanelComponent).toBeAttached({ timeout: 20_000 });
    await expect(historyPanelComponent).toBeVisible();

    // Verify inner panel container
    const historyPanel = historyPanelComponent.locator('.history-panel');
    await expect(historyPanel).toBeVisible({ timeout: 15_000 });

    // Verify header title
    const historyTitle = historyPanel.locator('.history-panel__title');
    await expect(historyTitle).toBeVisible();
    await expect(historyTitle).toHaveText(/History/i);

    // Verify "New Chat" button is present and interactive
    const newChatBtn = historyPanel.locator('#history-new-chat-btn, button.history-panel__new-btn');
    await expect(newChatBtn).toBeVisible({ timeout: 10_000 });
    await expect(newChatBtn).toBeEnabled();
    await expect(newChatBtn).toContainText(/New Chat/i);
    await expect(newChatBtn).toHaveAttribute('title', 'Start a new conversation');
  });

  /**
   * Test 10: Conversation history shows list of past sessions or empty state message
   * Waits for loading skeleton states to finish, then validates that the panel renders
   * either the list of past session items OR the informative empty state message.
   */
  test('10. Conversation history shows list of past sessions or empty state message', async ({ page }) => {
    const historyPanel = page.locator('app-conversation-history-panel .history-panel');
    await expect(historyPanel).toBeVisible({ timeout: 15_000 });

    // Wait for skeleton loading placeholders to settle
    const skeletons = historyPanel.locator('.history-item--skeleton');
    if (await skeletons.count() > 0) {
      await expect(skeletons.first()).toBeHidden({ timeout: 20_000 }).catch(() => {
        // Fall through if loading takes longer; next assertions will verify rendered state
      });
    }

    // Check for either the session list or the empty state container
    const sessionItems = historyPanel.locator('ul.history-panel__list li.history-item:not(.history-item--skeleton)');
    const emptyState = historyPanel.locator('.history-panel__empty');

    const hasSessions = (await sessionItems.count()) > 0;
    const hasEmptyState = await emptyState.isVisible();

    // At least one of these two valid states must be displayed
    expect(hasSessions || hasEmptyState).toBeTruthy();

    if (hasEmptyState) {
      // Validate empty state message content
      const emptyText = historyPanel.locator('.history-panel__empty-text');
      await expect(emptyText).toBeVisible();
      await expect(emptyText).toContainText(/No conversations yet/i);
      await expect(emptyText).toContainText(/Ask your first question to get started/i);
    } else {
      // Validate session items are rendered in a proper list
      const listElement = historyPanel.locator('ul.history-panel__list');
      await expect(listElement).toBeVisible();
      await expect(listElement).toHaveAttribute('role', 'list');
      await expect(sessionItems.first()).toBeVisible();
    }
  });

  /**
   * Test 11: Each session in history has a title and timestamp
   * If past sessions exist in history, verifies that each rendered session item
   * includes a non-empty title and relative timestamp string (e.g., 'Just now', '2h ago').
   * If the account has no history, verifies the empty state as expected.
   */
  test('11. Each session in history has a title and timestamp', async ({ page }) => {
    const historyPanel = page.locator('app-conversation-history-panel .history-panel');
    await expect(historyPanel).toBeVisible({ timeout: 15_000 });

    // Wait for any skeleton loaders to resolve
    const skeletons = historyPanel.locator('.history-item--skeleton');
    if (await skeletons.count() > 0) {
      await expect(skeletons.first()).toBeHidden({ timeout: 20_000 }).catch(() => {});
    }

    const sessionItems = historyPanel.locator('ul.history-panel__list li.history-item:not(.history-item--skeleton)');
    const sessionCount = await sessionItems.count();

    if (sessionCount > 0) {
      // Inspect up to the first 5 session items to verify structure
      const sampleSize = Math.min(sessionCount, 5);

      for (let i = 0; i < sampleSize; i++) {
        const item = sessionItems.nth(i);
        await expect(item).toBeVisible();
        await expect(item).toHaveAttribute('role', 'listitem');

        // Verify session title is displayed and non-empty
        const title = item.locator('.history-item__title');
        await expect(title).toBeVisible();
        const titleText = (await title.textContent())?.trim();
        expect(titleText).toBeTruthy();
        expect(titleText!.length).toBeGreaterThan(0);

        // Verify timestamp is displayed and non-empty
        const time = item.locator('.history-item__time');
        await expect(time).toBeVisible();
        const timeText = (await time.textContent())?.trim();
        expect(timeText).toBeTruthy();
        expect(timeText!.length).toBeGreaterThan(0);

        // Verify timestamp follows expected relative format (e.g. 'Just now', '5m ago', '1h ago', 'Yesterday', or '12 Sep')
        expect(timeText).toMatch(/Just now|\d+m ago|\d+h ago|Yesterday|\d+d ago|\d{1,2}\s+[A-Za-z]{3}/i);

        // Verify delete button is present on the session item
        const deleteBtn = item.locator('button.history-item__delete');
        await expect(deleteBtn).toBeAttached();
        await expect(deleteBtn).toHaveAttribute('aria-label', 'Delete conversation');
      }
    } else {
      // If no past sessions exist, confirm the empty message is visible
      const emptyState = historyPanel.locator('.history-panel__empty');
      await expect(emptyState).toBeVisible();
      await expect(emptyState).toContainText(/No conversations yet/i);
    }
  });
});
