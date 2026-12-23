import { test, expect, type Page } from '@playwright/test';

/**
 * =============================================================================
 * Test Suite: 03-auth.spec.ts
 * Description: Authentication & Session Management End-to-End Tests
 *
 * Target: ITU AI Platform (PPAssistant PP-26)
 * Base URL: https://www.itu.int/assistant/pp-26
 * Framework: Angular 18 Standalone SPA + Tailwind CSS + IBM Carbon Components
 *
 * This test suite verifies:
 *  1. Login Page structure, fields, submit button, register link, and client-side validation
 *  2. Register Page fields, login link, and validation requirements
 *  3. Auth Guard redirection (unauthenticated -> /login, authenticated -> /pp-documents-agent)
 *  4. Session Management (sidebar user avatar/name, logout button, localStorage token)
 *
 * SAFETY / NON-DESTRUCTIVE RULES:
 *  - Read-only operations only.
 *  - DO NOT submit real credentials or create real accounts on the live production backend.
 *  - Form validation tests rely strictly on client-side early-return validations.
 *  - Unauthenticated tests use an isolated browser context with empty storage state.
 *  - Authenticated tests reuse the injected storageState from playwright.config.ts.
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

// =============================================================================
// 1. Login Page Tests (/login)
// =============================================================================
test.describe('Login Page Tests', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    // Navigate directly to the login page
    const loginUrl = resolveUrl('/login', baseURL);
    await page.goto(loginUrl, { waitUntil: 'domcontentloaded' });
    await waitForAngularApp(page);
  });

  /**
   * Test 1: Login page shows username and password input fields
   * Verifies that the username and password inputs exist, are visible, editable,
   * and have appropriate attributes and labels.
   */
  test('1. Login page shows username and password input fields', async ({ page }) => {
    // Wait for the login component container to render
    const loginCard = page.locator('.auth-card');
    await expect(loginCard).toBeVisible({ timeout: 15_000 });

    // Verify username input
    const usernameInput = page.locator('#login-username');
    await expect(usernameInput).toBeVisible({ timeout: 10_000 });
    await expect(usernameInput).toBeEditable();
    await expect(usernameInput).toHaveAttribute('type', 'text');
    await expect(usernameInput).toHaveAttribute('placeholder', 'Enter your username');

    // Verify password input
    const passwordInput = page.locator('#login-password');
    await expect(passwordInput).toBeVisible({ timeout: 10_000 });
    await expect(passwordInput).toBeEditable();
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await expect(passwordInput).toHaveAttribute('placeholder', 'Enter your password');

    // Verify branding and heading text
    const title = page.locator('.auth-title');
    await expect(title).toBeVisible();
    await expect(title).toContainText(/Welcome back/i);
  });

  /**
   * Test 2: Login page shows a submit/login button
   * Verifies that the primary "Sign In" button is rendered, enabled, and styled.
   */
  test('2. Login page shows a submit/login button', async ({ page }) => {
    const submitBtn = page.locator('#login-submit-btn');
    await expect(submitBtn).toBeVisible({ timeout: 15_000 });
    await expect(submitBtn).toBeEnabled();
    await expect(submitBtn).toHaveAttribute('type', 'submit');
    await expect(submitBtn).toHaveText(/Sign In/i);
  });

  /**
   * Test 3: Login page has a link to register page
   * Verifies the footer navigation link pointing to the registration route.
   */
  test('3. Login page has a link to register page', async ({ page }) => {
    const registerLink = page.locator('.auth-footer a[routerlink="/register"], .auth-footer a.auth-link');
    await expect(registerLink).toBeVisible({ timeout: 15_000 });
    await expect(registerLink).toHaveText(/Create one/i);

    // Verify the href attribute leads to /register
    const href = await registerLink.getAttribute('href');
    expect(href).toMatch(/register/);
  });

  /**
   * Test 4: Empty form submission shows validation feedback (non-destructive)
   * Submitting with empty inputs triggers Angular client-side validation early-return
   * without sending any network request to the backend.
   */
  test('4. Empty form submission shows validation feedback', async ({ page }) => {
    // Ensure both inputs are empty
    await page.locator('#login-username').fill('');
    await page.locator('#login-password').fill('');

    // Click submit button
    const submitBtn = page.locator('#login-submit-btn');
    await submitBtn.click();

    // Verify client-side error message appears
    const errorAlert = page.locator('.auth-error[role="alert"]');
    await expect(errorAlert).toBeVisible({ timeout: 10_000 });
    await expect(errorAlert).toHaveText(/Please fill in all fields\./i);

    // Verify that the URL did not change and no redirect occurred
    expect(page.url()).toContain('/login');
  });
});

// =============================================================================
// 2. Register Page Tests (/register)
// =============================================================================
test.describe('Register Page Tests', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    // Navigate directly to the register page
    const registerUrl = resolveUrl('/register', baseURL);
    await page.goto(registerUrl, { waitUntil: 'domcontentloaded' });
    await waitForAngularApp(page);
  });

  /**
   * Test 5: Register page shows username, email, password fields
   * Verifies that all required registration input fields and submit button are present.
   */
  test('5. Register page shows username, email, password fields', async ({ page }) => {
    const registerCard = page.locator('.auth-card');
    await expect(registerCard).toBeVisible({ timeout: 15_000 });

    // Verify username input
    const usernameInput = page.locator('#register-username');
    await expect(usernameInput).toBeVisible({ timeout: 10_000 });
    await expect(usernameInput).toBeEditable();
    await expect(usernameInput).toHaveAttribute('placeholder', 'Choose a username');

    // Verify email input
    const emailInput = page.locator('#register-email');
    await expect(emailInput).toBeVisible({ timeout: 10_000 });
    await expect(emailInput).toBeEditable();
    await expect(emailInput).toHaveAttribute('type', 'email');
    await expect(emailInput).toHaveAttribute('placeholder', 'your@email.com');

    // Verify password input
    const passwordInput = page.locator('#register-password');
    await expect(passwordInput).toBeVisible({ timeout: 10_000 });
    await expect(passwordInput).toBeEditable();
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await expect(passwordInput).toHaveAttribute('placeholder', 'Min. 6 characters');

    // Verify register submit button
    const submitBtn = page.locator('#register-submit-btn');
    await expect(submitBtn).toBeVisible();
    await expect(submitBtn).toBeEnabled();
    await expect(submitBtn).toHaveText(/Create Account/i);
  });

  /**
   * Test 6: Register page has a link to login page
   * Verifies the footer link allowing users with existing accounts to navigate back to /login.
   */
  test('6. Register page has a link to login page', async ({ page }) => {
    const loginLink = page.locator('.auth-footer a[routerlink="/login"], .auth-footer a.auth-link');
    await expect(loginLink).toBeVisible({ timeout: 15_000 });
    await expect(loginLink).toHaveText(/Sign in/i);

    // Verify the link targets the login route
    const href = await loginLink.getAttribute('href');
    expect(href).toMatch(/login/);
  });

  /**
   * Test 7: Register page shows validation requirements
   * Tests client-side validation feedback without sending registration payload to production:
   *  - Password input hints at minimum length requirement ("Min. 6 characters")
   *  - Empty submission displays "Please fill in all fields."
   *  - Short password (< 6 chars) displays "Password must be at least 6 characters."
   */
  test('7. Register page shows validation requirements', async ({ page }) => {
    const passwordInput = page.locator('#register-password');
    const submitBtn = page.locator('#register-submit-btn');
    const errorAlert = page.locator('.auth-error[role="alert"]');

    // 1. Verify placeholder explicitly states requirement
    await expect(passwordInput).toHaveAttribute('placeholder', /Min\. 6 characters/i);

    // 2. Test empty submission feedback
    await page.locator('#register-username').fill('');
    await page.locator('#register-email').fill('');
    await passwordInput.fill('');
    await submitBtn.click();

    await expect(errorAlert).toBeVisible({ timeout: 10_000 });
    await expect(errorAlert).toHaveText(/Please fill in all fields\./i);

    // 3. Test short password requirement (< 6 characters)
    // Note: Component checks `if (p.length < 6) return;` so NO network request is dispatched
    await page.locator('#register-username').fill('validuser');
    await page.locator('#register-email').fill('valid@example.com');
    await passwordInput.fill('123'); // Under 6 characters
    await submitBtn.click();

    await expect(errorAlert).toBeVisible({ timeout: 10_000 });
    await expect(errorAlert).toHaveText(/Password must be at least 6 characters\./i);

    // Verify that the page URL remains /register
    expect(page.url()).toContain('/register');
  });
});

// =============================================================================
// 3. Auth Guard Tests (/pp-documents-agent)
// =============================================================================
test.describe('Auth Guard Tests', () => {
  /**
   * Test 8: Navigating to /pp-documents-agent without auth redirects to /login
   * Uses an isolated fresh browser context (WITHOUT storageState) to simulate an unauthenticated user.
   * Angular's authGuard must intercept the navigation and redirect to /login.
   */
  test('8. Navigating to /pp-documents-agent without auth redirects to /login', async ({ browser, baseURL }) => {
    // Create an isolated context with NO stored authentication state
    const unauthContext = await browser.newContext({ storageState: undefined });
    const unauthPage = await unauthContext.newPage();

    try {
      const protectedUrl = resolveUrl('/pp-documents-agent', baseURL);

      // Attempt navigating directly to the protected documents agent page
      await unauthPage.goto(protectedUrl, { waitUntil: 'domcontentloaded' });
      await waitForAngularApp(unauthPage);

      // Angular authGuard should redirect to /login
      await unauthPage.waitForURL(/.*\/login/, { timeout: 20_000 });
      expect(unauthPage.url()).toContain('/login');

      // Verify that the login page elements are shown
      const loginCard = unauthPage.locator('.auth-card');
      await expect(loginCard).toBeVisible({ timeout: 15_000 });
      await expect(unauthPage.locator('#login-username')).toBeVisible();
      await expect(unauthPage.locator('#login-password')).toBeVisible();
    } finally {
      await unauthContext.close();
    }
  });

  /**
   * Test 9: With auth state injected (storageState), /pp-documents-agent should load the documents page
   * Uses the test's default page fixture which inherits the project storageState.
   * Angular authGuard verifies auth.isLoggedIn() is true and allows route activation.
   */
  test('9. With auth state injected (storageState), /pp-documents-agent should load the documents page', async ({ page, baseURL }) => {
    const protectedUrl = resolveUrl('/pp-documents-agent', baseURL);
    await page.goto(protectedUrl, { waitUntil: 'domcontentloaded' });
    await waitForAngularApp(page);

    // Assert that the page does NOT redirect to /login
    await expect(page).not.toHaveURL(/.*\/login/, { timeout: 15_000 });
    expect(page.url()).toContain('/pp-documents-agent');

    // Verify key UI elements of the PP Documents Agent page
    const docsTitle = page.locator('#pp-docs-title, .pp-docs__title');
    await expect(docsTitle).toBeVisible({ timeout: 20_000 });

    // Verify search input is present on the page
    const searchInput = page.locator('#pp-docs-search-input');
    await expect(searchInput).toBeVisible({ timeout: 15_000 });

    // Verify filter tabs container is rendered
    const filterTabs = page.locator('.pp-docs__tabs, nav[role="tablist"]');
    await expect(filterTabs).toBeVisible({ timeout: 15_000 });
  });
});

// =============================================================================
// 4. Session Management
// =============================================================================
test.describe('Session Management', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    // Navigate to any page where sidebar is mounted (e.g., /ai-agent)
    const agentUrl = resolveUrl('/ai-agent', baseURL);
    await page.goto(agentUrl, { waitUntil: 'domcontentloaded' });
    await waitForAngularApp(page);
  });

  /**
   * Test 10: When authenticated, sidebar shows user avatar/name
   * Verifies that the sidebar component detects the logged-in state and displays
   * the user card containing the avatar initial and username.
   */
  test('10. When authenticated, sidebar shows user avatar/name', async ({ page }) => {
    const sidebar = page.locator('app-sidebar');
    await expect(sidebar).toBeVisible({ timeout: 20_000 });

    // The user card is rendered when auth.isLoggedIn() is true
    const userCard = sidebar.locator('.sidebar__user-card');
    await expect(userCard).toBeVisible({ timeout: 15_000 });

    // Verify avatar circle with initial letter
    const userAvatar = userCard.locator('.sidebar__user-avatar');
    await expect(userAvatar).toBeVisible();
    const avatarText = (await userAvatar.textContent())?.trim();
    expect(avatarText).toBeTruthy();
    expect(avatarText!.length).toBe(1);

    // Verify user display name
    const userName = userCard.locator('.sidebar__user-name');
    await expect(userName).toBeVisible();
    const displayName = (await userName.textContent())?.trim();
    expect(displayName).toBeTruthy();
  });

  /**
   * Test 11: When authenticated, sidebar shows logout button
   * Verifies the presence of the logout button with proper accessibility attributes and icon.
   * Note: We test presence and accessibility non-destructively without clicking it to preserve session.
   */
  test('11. When authenticated, sidebar shows logout button', async ({ page }) => {
    const sidebar = page.locator('app-sidebar');
    await expect(sidebar).toBeVisible({ timeout: 20_000 });

    // Locate logout button inside the user card
    const logoutBtn = sidebar.locator('#sidebar-logout-btn, .sidebar__logout-btn');
    await expect(logoutBtn).toBeVisible({ timeout: 15_000 });
    await expect(logoutBtn).toBeEnabled();

    // Verify accessible name and attributes
    const ariaLabel = await logoutBtn.getAttribute('aria-label');
    const title = await logoutBtn.getAttribute('title');
    expect(ariaLabel || title).toMatch(/Sign out|Logout/i);

    // Verify logout icon inside button
    const icon = logoutBtn.locator('svg');
    await expect(icon).toBeVisible();
  });

  /**
   * Test 12: Verify localStorage contains yiyicat_access_token when authenticated
   * Checks that the client session storage holds a valid JWT token string.
   */
  test('12. Verify localStorage contains yiyicat_access_token when authenticated', async ({ page }) => {
    const token = await page.evaluate(() => localStorage.getItem('yiyicat_access_token'));

    // Assert that the token is present and non-empty
    expect(token).toBeTruthy();
    expect(typeof token).toBe('string');
    expect(token!.trim().length).toBeGreaterThan(0);

    // Also inspect yiyicat_user_info if present in localStorage
    const userInfoRaw = await page.evaluate(() => localStorage.getItem('yiyicat_user_info'));
    if (userInfoRaw) {
      const userInfo = JSON.parse(userInfoRaw);
      expect(userInfo).toHaveProperty('username');
      expect(typeof userInfo.username).toBe('string');
    }
  });
});
