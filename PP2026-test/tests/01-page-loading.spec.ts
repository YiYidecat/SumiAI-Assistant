/**
 * ============================================================================
 * E2E Test Suite: 01-page-loading.spec.ts
 * Application: ITU PPAssistant (PP-26)
 * Target Environment: Live Production (https://www.itu.int/assistant/pp-26)
 *
 * Description:
 * Verifies that ALL routes and pages in the PPAssistant Angular 18 SPA load
 * correctly, render their respective DOM components within the universal
 * app-shell, have the expected document title ('PPAssistant'), produce no
 * fatal JavaScript console errors, handle route authentication guards, and
 * load core static assets (JS bundles and CSS) without 404 errors.
 *
 * Test Coverage:
 * 1.  Homepage (/) redirects to /ai-agent
 * 2.  /ai-agent loads with correct title 'PPAssistant' and main content area visible
 * 3.  /editing-tool loads and shows editing workspace
 * 4.  /translate loads and shows translation interface
 * 5.  /login loads and shows login form
 * 6.  /register loads and shows registration form
 * 7.  /disclaimer loads and shows content
 * 8.  /pp-documents-agent loads (authGuard redirect when unauthenticated, and workspace when authenticated)
 * 9.  No JavaScript console errors on any page
 * 10. All pages have the app-shell structure (sidebar + main content)
 * 11. Page title is 'PPAssistant' on all pages
 * 12. Static assets load correctly (check that main CSS and JS are not 404)
 *
 * Safety Notice:
 * All tests are strictly NON-DESTRUCTIVE and perform read-only assertions.
 * ============================================================================
 */

import { test, expect, type Page } from '@playwright/test';

// Default base URL matching production deployment
const DEFAULT_BASE_URL = 'https://www.itu.int/assistant/pp-26';

/**
 * Builds a normalized, fully-qualified URL for a given relative path.
 * Handles variations with/without trailing slashes in baseURL to prevent
 * accidental origin-level URL resolution.
 */
function buildUrl(path: string, baseURL?: string): string {
  const base = (baseURL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const cleanPath = path ? (path.startsWith('/') ? path : `/${path}`) : '';
  return `${base}${cleanPath}`;
}

/**
 * Robust helper to wait for Angular 18 SPA bootstrapping and rendering.
 * Verifies that <app-root> contains child elements and that the <app-shell>
 * and main layout have rendered into the DOM.
 */
async function waitForAngular(page: Page, timeout: number = 30_000): Promise<void> {
  // Wait for initial DOM content to be ready
  await page.waitForLoadState('domcontentloaded');

  // Wait for app-root to have rendered children (Angular component bootstrap)
  await page.waitForSelector('app-root > *', { state: 'attached', timeout });

  // Wait for universal app-shell container
  await page.waitForSelector('app-shell', { state: 'attached', timeout });

  // Wait for app-sidebar component to be attached
  await page.waitForSelector('app-sidebar', { state: 'attached', timeout });

  // Wait for main content area containing router-outlet
  await page.waitForSelector('app-shell main', { state: 'attached', timeout });
}

/**
 * Attaches console and unhandled page error listeners to capture runtime defects.
 * Filters out harmless third-party telemetry, adblocker cancellations, and favicon notices.
 */
function setupConsoleTracker(page: Page) {
  const capturedErrors: string[] = [];

  page.on('console', msg => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Exclude known non-application external noise
      const isIgnored = [
        'favicon.ico',
        'googletagmanager.com',
        'google-analytics.com',
        'gtag',
        'net::ERR_BLOCKED_BY_CLIENT',
        'net::ERR_NAME_NOT_RESOLVED',
      ].some(pattern => text.toLowerCase().includes(pattern.toLowerCase()));

      if (!isIgnored) {
        capturedErrors.push(`[Console Error] ${text}`);
      }
    }
  });

  page.on('pageerror', error => {
    const message = error.message || String(error);
    const isIgnored = [
      'ResizeObserver loop',
      'googletagmanager',
    ].some(pattern => message.toLowerCase().includes(pattern.toLowerCase()));

    if (!isIgnored) {
      capturedErrors.push(`[Uncaught PageError] ${message}`);
    }
  });

  return {
    getErrors: () => [...capturedErrors],
    clear: () => { capturedErrors.length = 0; },
  };
}

// ============================================================================
// SUITE 1: Root Redirection
// ============================================================================
test.describe('1. Homepage Redirection', () => {
  test('TC-01-01: Homepage (/) redirects to /ai-agent with full app-shell', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);
    const homeUrl = buildUrl('/', baseURL);

    // Navigate to root route of the application
    await page.goto(homeUrl, { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // Verify client-side redirection to /ai-agent
    await expect(page).toHaveURL(/.*\/ai-agent\/?$/, { timeout: 15_000 });

    // Verify title on redirected landing page
    await expect(page).toHaveTitle('PPAssistant');

    // Verify app-shell and sidebar are rendered
    await expect(page.locator('app-sidebar aside.sidebar')).toBeVisible();

    // Verify Info Desk landing content is visible
    const landingSection = page.locator('section.landing');
    await expect(landingSection).toBeVisible();

    // Verify no unhandled JavaScript console errors occurred
    expect(tracker.getErrors()).toEqual([]);
  });
});

// ============================================================================
// SUITE 2: Individual Page Loading & Page-Specific Content
// ============================================================================
test.describe('2. Core Pages Loading & Component Verification', () => {

  test('TC-01-02: /ai-agent loads with correct title "PPAssistant" and main content area visible', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);
    await page.goto(buildUrl('/ai-agent', baseURL), { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // 1. Verify page title
    await expect(page).toHaveTitle('PPAssistant');

    // 2. Verify sidebar presence
    const sidebar = page.locator('app-sidebar aside.sidebar');
    await expect(sidebar).toBeVisible();

    // 3. Verify main content area is visible
    const main = page.locator('app-shell main');
    await expect(main).toBeVisible();

    // 4. Verify Info Desk specific components:
    // 4a. Main title banner with ITU AI branding
    const landingTitle = page.locator('#landing-title, .landing__title');
    await expect(landingTitle).toBeVisible();
    await expect(landingTitle).toContainText('YiYiCat');
    await expect(landingTitle).toContainText('AI');

    // 4b. Chat input form and textarea
    const searchInput = page.locator('#landing-input');
    await expect(searchInput).toBeVisible();
    await expect(searchInput).toHaveAttribute('aria-label', 'Ask YiYiCat AI');

    // 4c. Send question button
    const sendButton = page.locator('button.landing__send');
    await expect(sendButton).toBeVisible();

    // 4d. Example queries section and query pills
    const exampleList = page.locator('.landing__examples');
    await expect(exampleList).toBeVisible();
    const examplePills = page.locator('button.example-pill');
    await expect(examplePills.first()).toBeVisible();

    // 5. Verify console health
    expect(tracker.getErrors()).toEqual([]);
  });

  test('TC-01-03: /editing-tool loads and shows editing workspace', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);
    await page.goto(buildUrl('/editing-tool', baseURL), { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // 1. Verify page title
    await expect(page).toHaveTitle('PPAssistant');

    // 2. Verify sidebar presence
    await expect(page.locator('app-sidebar aside.sidebar')).toBeVisible();

    // 3. Verify editing workspace area
    const workspace = page.locator('.editing-tool__workspace');
    await expect(workspace).toBeVisible();

    // 4. Verify editing input textarea with character counter
    const editorTextarea = page.locator('textarea.editing-tool__input');
    await expect(editorTextarea).toBeVisible();

    const characterCounter = page.locator('.editing-tool__counter');
    await expect(characterCounter).toBeVisible();
    await expect(characterCounter).toContainText('characters');

    // 5. Verify submit button
    const sendBtn = page.locator('button.editing-tool__send');
    await expect(sendBtn).toBeVisible();

    // 6. Verify right-hand settings panel is attached with tabs
    const rightPanel = page.locator('aside.right-side');
    await expect(rightPanel).toBeAttached();
    const settingsTab = page.locator('button.right-side__tab', { hasText: 'Settings' });
    await expect(settingsTab).toBeVisible();

    // 7. Verify console health
    expect(tracker.getErrors()).toEqual([]);
  });

  test('TC-01-04: /translate loads and shows translation interface', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);
    await page.goto(buildUrl('/translate', baseURL), { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // 1. Verify page title
    await expect(page).toHaveTitle('PPAssistant');

    // 2. Verify sidebar presence
    await expect(page.locator('app-sidebar aside.sidebar')).toBeVisible();

    // 3. Verify translation workspace
    const translateWorkspace = page.locator('.translate__workspace');
    await expect(translateWorkspace).toBeVisible();

    // 4. Verify language selector controls and swap button
    const inputLangSelect = page.locator('select[aria-label="Input language"]');
    const outputLangSelect = page.locator('select[aria-label="Output language"]');
    const swapButton = page.locator('button.lang-swap, button[aria-label="Swap input and output languages"]');

    await expect(inputLangSelect).toBeVisible();
    await expect(outputLangSelect).toBeVisible();
    await expect(swapButton).toBeVisible();

    // 5. Verify translation file dropzone
    const dropzone = page.locator('.dropzone');
    await expect(dropzone).toBeVisible();
    await expect(dropzone).toContainText('Import your content');

    // 6. Verify side panel is present
    await expect(page.locator('aside.right-side')).toBeAttached();

    // 7. Verify console health
    expect(tracker.getErrors()).toEqual([]);
  });

  test('TC-01-05: /login loads and shows login form', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);
    await page.goto(buildUrl('/login', baseURL), { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // 1. Verify page title
    await expect(page).toHaveTitle('PPAssistant');

    // 2. Verify sidebar presence
    await expect(page.locator('app-sidebar aside.sidebar')).toBeVisible();

    // 3. Verify authentication card & title
    const authCard = page.locator('.auth-card');
    await expect(authCard).toBeVisible();

    const authTitle = page.locator('h1.auth-title');
    await expect(authTitle).toBeVisible();
    await expect(authTitle).toHaveText('Welcome back');

    // 4. Verify login form input fields
    const usernameInput = page.locator('#login-username');
    const passwordInput = page.locator('#login-password');
    await expect(usernameInput).toBeVisible();
    await expect(passwordInput).toBeVisible();

    // 5. Verify submit button
    const submitBtn = page.locator('#login-submit-btn');
    await expect(submitBtn).toBeVisible();
    await expect(submitBtn).toHaveText('Sign In');

    // 6. Verify link to registration page
    const registerLink = page.locator('.auth-link', { hasText: 'Create one' });
    await expect(registerLink).toBeVisible();

    // 7. Verify console health
    expect(tracker.getErrors()).toEqual([]);
  });

  test('TC-01-06: /register loads and shows registration form', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);
    await page.goto(buildUrl('/register', baseURL), { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // 1. Verify page title
    await expect(page).toHaveTitle('PPAssistant');

    // 2. Verify sidebar presence
    await expect(page.locator('app-sidebar aside.sidebar')).toBeVisible();

    // 3. Verify registration card & title
    const authCard = page.locator('.auth-card');
    await expect(authCard).toBeVisible();

    const authTitle = page.locator('h1.auth-title');
    await expect(authTitle).toBeVisible();
    await expect(authTitle).toHaveText('Create your account');

    // 4. Verify input fields (Username, Email, Password)
    const usernameInput = page.locator('#register-username');
    const emailInput = page.locator('#register-email');
    const passwordInput = page.locator('#register-password');

    await expect(usernameInput).toBeVisible();
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();

    // 5. Verify submit button
    const submitBtn = page.locator('#register-submit-btn');
    await expect(submitBtn).toBeVisible();
    await expect(submitBtn).toHaveText('Create Account');

    // 6. Verify link back to login page
    const loginLink = page.locator('.auth-link', { hasText: 'Sign in' });
    await expect(loginLink).toBeVisible();

    // 7. Verify console health
    expect(tracker.getErrors()).toEqual([]);
  });

  test('TC-01-07: /disclaimer loads and shows content', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);
    await page.goto(buildUrl('/disclaimer', baseURL), { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // 1. Verify page title
    await expect(page).toHaveTitle('PPAssistant');

    // 2. Verify sidebar presence
    await expect(page.locator('app-sidebar aside.sidebar')).toBeVisible();

    // 3. Verify disclaimer/error page container is displayed
    const errorContainer = page.locator('.error-page-container');
    await expect(errorContainer).toBeVisible();

    // 4. Verify heading & subtitle
    const errorTitle = page.locator('h1.error-page__title');
    await expect(errorTitle).toBeVisible();
    await expect(errorTitle).toHaveText('Nothing to see here');

    const errorSubtitle = page.locator('p.error-page__subtitle');
    await expect(errorSubtitle).toBeVisible();

    // 5. Verify call-to-action button linking back to /ai-agent
    const ctaButton = page.locator('a.error-page__btn');
    await expect(ctaButton).toBeVisible();
    await expect(ctaButton).toContainText('New conversation');

    // 6. Verify console health
    expect(tracker.getErrors()).toEqual([]);
  });

  test('TC-01-08a: /pp-documents-agent redirects to /login when unauthenticated (authGuard)', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);

    // Ensure client storage is free of auth tokens before navigation
    await page.addInitScript(() => {
      localStorage.removeItem('yiyicat_access_token');
      localStorage.removeItem('yiyicat_user_info');
    });

    await page.goto(buildUrl('/pp-documents-agent', baseURL), { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // Verify authGuard triggers redirection to /login
    await expect(page).toHaveURL(/.*\/login\/?$/, { timeout: 15_000 });

    // Verify login page components are rendered
    await expect(page.locator('.auth-card')).toBeVisible();
    await expect(page.locator('#login-submit-btn')).toBeVisible();

    // Verify console health
    expect(tracker.getErrors()).toEqual([]);
  });

  test('TC-01-08b: /pp-documents-agent loads document workspace when authenticated', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);

    // Inject non-destructive mock authentication tokens into localStorage
    await page.addInitScript(() => {
      localStorage.setItem('yiyicat_access_token', 'playwright_mock_token_for_page_load_verification');
      localStorage.setItem('yiyicat_user_info', JSON.stringify({
        id: 'mock-user-001',
        username: 'TestInspector',
        email: 'test.inspector@itu.int'
      }));
    });

    await page.goto(buildUrl('/pp-documents-agent', baseURL), { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // Verify URL remains on /pp-documents-agent
    await expect(page).toHaveURL(/.*\/pp-documents-agent\/?$/);

    // 1. Verify page title
    await expect(page).toHaveTitle('PPAssistant');

    // 2. Verify sidebar is visible
    await expect(page.locator('app-sidebar aside.sidebar')).toBeVisible();

    // 3. Verify PP Documents workspace elements
    const ppDocsSection = page.locator('section.pp-docs');
    await expect(ppDocsSection).toBeVisible();

    const ppDocsTitle = page.locator('#pp-docs-title, .pp-docs__title');
    await expect(ppDocsTitle).toBeVisible();
    await expect(ppDocsTitle).toContainText('YiYiCat');

    // 4. Verify document category filter tabs are visible
    const tabsNav = page.locator('nav.pp-docs__tabs');
    await expect(tabsNav).toBeVisible();

    // 5. Verify query cards area
    const cardsArea = page.locator('#pp-docs-cards');
    await expect(cardsArea).toBeVisible();

    // 6. Verify bottom search bar
    const searchInput = page.locator('#pp-docs-search-input');
    await expect(searchInput).toBeVisible();

    // 7. Verify console health
    expect(tracker.getErrors()).toEqual([]);
  });

  test('TC-01-08c: Wildcard invalid route (/**) loads 404 error page gracefully', async ({ page, baseURL }) => {
    const tracker = setupConsoleTracker(page);
    await page.goto(buildUrl('/route-that-does-not-exist-404', baseURL), { waitUntil: 'domcontentloaded' });
    await waitForAngular(page);

    // Verify 404 error container is rendered inside app-shell
    const errorContainer = page.locator('.error-page-container');
    await expect(errorContainer).toBeVisible();
    await expect(page.locator('h1.error-page__title')).toHaveText('Nothing to see here');

    // Verify app-shell sidebar remains accessible
    await expect(page.locator('app-sidebar aside.sidebar')).toBeVisible();

    // Verify console health
    expect(tracker.getErrors()).toEqual([]);
  });
});

// ============================================================================
// SUITE 3: Universal Application Shell Architecture
// ============================================================================
test.describe('3. Universal Application Shell & Architecture', () => {
  const publicRoutes = [
    { name: 'Info Desk (/ai-agent)', path: '/ai-agent' },
    { name: 'Editing Tool (/editing-tool)', path: '/editing-tool' },
    { name: 'Translate (/translate)', path: '/translate' },
    { name: 'Login (/login)', path: '/login' },
    { name: 'Register (/register)', path: '/register' },
    { name: 'Disclaimer (/disclaimer)', path: '/disclaimer' },
  ];

  for (const route of publicRoutes) {
    test(`TC-01-10: Route ${route.name} maintains universal app-shell structure (sidebar + main)`, async ({ page, baseURL }) => {
      await page.goto(buildUrl(route.path, baseURL), { waitUntil: 'domcontentloaded' });
      await waitForAngular(page);

      // 1. Verify root component contains app-shell
      const appShell = page.locator('app-root > app-shell');
      await expect(appShell).toBeVisible();

      // 2. Verify sidebar component is present and visible
      const sidebar = page.locator('app-sidebar aside.sidebar');
      await expect(sidebar).toBeVisible();

      // 3. Verify sidebar brand logo ("ITU AI") is present
      const brandLogo = page.locator('.sidebar__brand .sidebar__logo');
      await expect(brandLogo).toBeVisible();
      await expect(brandLogo).toContainText('YiYiCat');
      await expect(brandLogo).toContainText('AI');

      // 4. Verify main content container exists and hosts router-outlet
      const mainContent = page.locator('app-shell main');
      await expect(mainContent).toBeVisible();

      const routerOutlet = page.locator('app-shell main router-outlet');
      await expect(routerOutlet).toBeAttached();

      // 5. Verify footer links in sidebar (Disclaimer and Feedback)
      const disclaimerLink = page.locator('app-sidebar .sidebar__footer-links a[routerLink="/disclaimer"]');
      await expect(disclaimerLink).toBeVisible();
    });
  }
});

// ============================================================================
// SUITE 4: Page Title Consistency
// ============================================================================
test.describe('4. Page Title Consistency', () => {
  const pagesToTest = [
    '/ai-agent',
    '/editing-tool',
    '/translate',
    '/login',
    '/register',
    '/disclaimer',
  ];

  for (const routePath of pagesToTest) {
    test(`TC-01-11: Page title is 'PPAssistant' on ${routePath}`, async ({ page, baseURL }) => {
      await page.goto(buildUrl(routePath, baseURL), { waitUntil: 'domcontentloaded' });
      await waitForAngular(page);

      // Verify page title exactly matches 'PPAssistant'
      await expect(page).toHaveTitle('PPAssistant');
    });
  }
});

// ============================================================================
// SUITE 5: JavaScript Console & Runtime Health
// ============================================================================
test.describe('5. JavaScript Console & Runtime Health', () => {
  const testedRoutes = [
    { name: 'Info Desk', path: '/ai-agent' },
    { name: 'Editing Tool', path: '/editing-tool' },
    { name: 'Translate', path: '/translate' },
    { name: 'Login', path: '/login' },
    { name: 'Register', path: '/register' },
    { name: 'Disclaimer', path: '/disclaimer' },
  ];

  for (const route of testedRoutes) {
    test(`TC-01-09: No JavaScript console errors or uncaught exceptions on ${route.name}`, async ({ page, baseURL }) => {
      const tracker = setupConsoleTracker(page);

      await page.goto(buildUrl(route.path, baseURL), { waitUntil: 'load' });
      await waitForAngular(page);

      // Assert zero uncaught page errors and no console.error messages
      const errors = tracker.getErrors();
      expect(errors, `Expected 0 JavaScript runtime errors on ${route.name}, found: ${errors.join('; ')}`).toEqual([]);
    });
  }
});

// ============================================================================
// SUITE 6: Static Assets & Resource Integrity
// ============================================================================
test.describe('6. Static Asset Integrity', () => {
  test('TC-01-12: Static assets load correctly without 404 errors (CSS, JS bundles, polyfills)', async ({ page, baseURL }) => {
    const failedAssets: { url: string; status: number }[] = [];
    const loadedScripts: string[] = [];
    const loadedStyles: string[] = [];

    // Listen to network responses to detect static asset failures
    page.on('response', response => {
      const url = response.url();
      const status = response.status();

      // Only check first-party static asset requests (.js, .css, .woff, .woff2)
      const isStaticAsset = /\.(js|css|woff2?|svg|png|jpg|ico)(\?.*)?$/i.test(url);
      const isFirstParty = url.includes('/assistant/pp-26') || url.includes('itu.int');

      if (isStaticAsset && isFirstParty) {
        if (status >= 400) {
          failedAssets.push({ url, status });
        }
        if (url.includes('.js')) {
          loadedScripts.push(url);
        }
        if (url.includes('.css')) {
          loadedStyles.push(url);
        }
      }
    });

    // Navigate to default application landing page and wait for full load
    await page.goto(buildUrl('/ai-agent', baseURL), { waitUntil: 'load' });
    await waitForAngular(page);

    // 1. Assert that NO static asset returned 404 or 5xx HTTP status
    expect(
      failedAssets,
      `Detected HTTP 4xx/5xx failures loading static assets: ${JSON.stringify(failedAssets, null, 2)}`
    ).toHaveLength(0);

    // 2. Verify that core JS bundles were requested and loaded
    expect(loadedScripts.length, 'Expected at least one JavaScript bundle to load').toBeGreaterThan(0);

    // 3. Verify that stylesheet was loaded
    expect(loadedStyles.length, 'Expected at least one CSS stylesheet to load').toBeGreaterThan(0);
  });
});
