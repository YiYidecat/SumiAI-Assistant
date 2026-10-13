import { test, expect } from '@playwright/test';

const BASE = '/assistant/pp-26';

/**
 * TC-12: Error Handling & 404 Page Tests
 * Verifies that invalid routes show the error page and recovery navigation works.
 */
test.describe('TC-12: Error Handling & 404 Page', () => {
  test('TC-12-01: Non-existent route shows error/404 page', async ({ page }) => {
    await page.goto(`${BASE}/this-page-does-not-exist`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('app-root', { timeout: 15_000 });
    await page.waitForTimeout(2000);

    // Error page component should render
    const errorPage = page.locator('app-error-page').first();
    await expect(errorPage).toBeAttached({ timeout: 10_000 });
  });

  test('TC-12-02: Error page displays error visual/icon', async ({ page }) => {
    await page.goto(`${BASE}/nonexistent-route-xyz`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('app-root', { timeout: 15_000 });
    await page.waitForTimeout(2000);

    // Look for an icon/image on the error page
    const icon = page.locator('app-error-page svg, app-error-page img, [class*="error-page"] svg, [class*="error-page"] img').first();
    await expect(icon).toBeAttached({ timeout: 10_000 });
  });

  test('TC-12-03: Error page shows "Nothing to see here" message', async ({ page }) => {
    await page.goto(`${BASE}/404-test-route`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('app-root', { timeout: 15_000 });
    await page.waitForTimeout(2000);

    const heading = page.getByText('Nothing to see here', { exact: false });
    await expect(heading).toBeVisible({ timeout: 10_000 });
  });

  test('TC-12-04: Error page shows subtitle about starting a new conversation', async ({ page }) => {
    await page.goto(`${BASE}/invalid-path`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('app-root', { timeout: 15_000 });
    await page.waitForTimeout(2000);

    const subtitle = page.getByText('Start a new conversation', { exact: false });
    await expect(subtitle).toBeVisible({ timeout: 10_000 });
  });

  test('TC-12-05: Error page has "New conversation" button', async ({ page }) => {
    await page.goto(`${BASE}/missing-page`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('app-root', { timeout: 15_000 });
    await page.waitForTimeout(2000);

    const newConvBtn = page.getByRole('button', { name: /new conversation/i })
      .or(page.getByRole('link', { name: /new conversation/i }))
      .or(page.locator('a, button').filter({ hasText: /new conversation/i }));
    await expect(newConvBtn.first()).toBeVisible({ timeout: 10_000 });
  });

  test('TC-12-06: Clicking "New conversation" navigates to /info-desk or /ai-agent', async ({ page }) => {
    await page.goto(`${BASE}/error-page-test`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('app-root', { timeout: 15_000 });
    await page.waitForTimeout(2000);

    const newConvBtn = page.locator('a, button').filter({ hasText: /new conversation/i }).first();
    await newConvBtn.click();

    await page.waitForURL(/\/(info-desk|ai-agent)/, { timeout: 15_000 });
    expect(page.url()).toMatch(/\/(info-desk|ai-agent)/);
  });

  test('TC-12-07: /disclaimer page loads and renders content', async ({ page }) => {
    await page.goto(`${BASE}/disclaimer`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('app-root', { timeout: 15_000 });
    await page.waitForTimeout(2000);

    // Disclaimer page uses the error page component internally
    const disclaimerComponent = page.locator('app-disclaimer, app-error-page, [class*="error-page"], [class*="disclaimer"]');
    await expect(disclaimerComponent.first()).toBeAttached({ timeout: 10_000 });

    // Verify the page has content
    const pageText = await page.textContent('main, [class*="content"], app-root') || '';
    expect(pageText.length).toBeGreaterThan(10);
  });

  test('TC-12-08: Multiple random invalid URLs all resolve to the error page', async ({ page }) => {
    const invalidPaths = [
      '/random-abc-123',
      '/foo/bar/baz',
      '/does-not-exist',
      '/admin/secret',
    ];

    for (const path of invalidPaths) {
      await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('app-root', { timeout: 15_000 });
      await page.waitForTimeout(1500);

      // Each should render the error page
      const errorContent = page.getByText('Nothing to see here', { exact: false })
        .or(page.locator('app-error-page'));
      await expect(errorContent.first()).toBeAttached({ timeout: 10_000 });
    }
  });
});
