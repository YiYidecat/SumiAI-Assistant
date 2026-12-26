import { test, expect, request } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:4200';

/**
 * TC-13: API Health Check & Static Asset Verification
 * Uses Playwright's API request context (no browser needed) to verify
 * HTTP responses for static assets and API endpoints.
 */
test.describe('TC-13: API Health Check & Static Assets', () => {
  let apiContext: Awaited<ReturnType<typeof request.newContext>>;
  let indexHtml: string;

  test.beforeAll(async () => {
    apiContext = await request.newContext({
      ignoreHTTPSErrors: true,
    });

    // Fetch index.html to discover hashed asset filenames
    const response = await apiContext.get(`${BASE_URL}/`);
    indexHtml = await response.text();
  });

  test.afterAll(async () => {
    await apiContext.dispose();
  });

  test('TC-13-01: Base URL returns HTTP 200', async () => {
    const response = await apiContext.get(`${BASE_URL}/`);
    expect(response.status()).toBe(200);

    const contentType = response.headers()['content-type'] || '';
    expect(contentType).toContain('text/html');
  });

  test('TC-13-02: Main JavaScript bundle is served with HTTP 200', async () => {
    // Extract main.*.js filename from index.html
    const mainJsMatch = indexHtml.match(/src="(main\.[a-f0-9]+\.js)"/);
    expect(mainJsMatch).toBeTruthy();

    if (mainJsMatch) {
      const response = await apiContext.get(`${BASE_URL}/${mainJsMatch[1]}`);
      expect(response.status()).toBe(200);
    }
  });

  test('TC-13-03: Styles CSS file is served with HTTP 200', async () => {
    // Extract styles.*.css filename from index.html
    const cssMatch = indexHtml.match(/href="(styles\.[a-f0-9]+\.css)"/);
    expect(cssMatch).toBeTruthy();

    if (cssMatch) {
      const response = await apiContext.get(`${BASE_URL}/${cssMatch[1]}`);
      expect(response.status()).toBe(200);
    }
  });

  test('TC-13-04: ITU favicon is served with HTTP 200', async () => {
    const response = await apiContext.get(`${BASE_URL}/assets/ITU_favicon_2024.png`);
    expect(response.status()).toBe(200);

    const contentType = response.headers()['content-type'] || '';
    expect(contentType).toContain('image');
  });

  test('TC-13-05: Font file returns a response', async () => {
    // Extract font filename from index.html or CSS
    const fontMatch = indexHtml.match(/(Gibson-Regular\.[a-f0-9]+\.woff2)/);

    if (fontMatch) {
      const response = await apiContext.get(`${BASE_URL}/${fontMatch[1]}`);
      // Font should return 200 (may have incorrect MIME type but should be served)
      expect(response.status()).toBe(200);
    } else {
      // Try a known pattern
      const response = await apiContext.get(`${BASE_URL}/Gibson-Regular.3d28e371daffaf9b.woff2`);
      expect([200, 304]).toContain(response.status());
    }
  });

  test('TC-13-06: Runtime JS bundle is served', async () => {
    // Extract runtime.*.js from index.html
    const runtimeMatch = indexHtml.match(/src="(runtime\.[a-f0-9]+\.js)"/);
    expect(runtimeMatch).toBeTruthy();

    if (runtimeMatch) {
      const response = await apiContext.get(`${BASE_URL}/${runtimeMatch[1]}`);
      expect(response.status()).toBe(200);
    }
  });

  test('TC-13-07: Polyfills JS bundle is served', async () => {
    const polyfillsMatch = indexHtml.match(/src="(polyfills\.[a-f0-9]+\.js)"/);
    expect(polyfillsMatch).toBeTruthy();

    if (polyfillsMatch) {
      const response = await apiContext.get(`${BASE_URL}/${polyfillsMatch[1]}`);
      expect(response.status()).toBe(200);
    }
  });

  test('TC-13-08: SPA correctly serves index.html for all route paths', async () => {
    const routes = ['/ai-agent', '/editing-tool', '/translate', '/login', '/register'];

    for (const route of routes) {
      const response = await apiContext.get(`${BASE_URL}${route}`);
      expect(response.status()).toBe(200);

      const body = await response.text();
      // Should contain Angular app root tag
      expect(body).toContain('<app-root>');
      expect(body).toContain('PPAssistant');
    }
  });

  test('TC-13-09: API health endpoint returns a response', async () => {
    // The API may return 200 (healthy), 401 (auth required), or 404 (not configured)
    const response = await apiContext.get(`${BASE_URL}/api/v1/pp-docs/health`);
    const status = response.status();

    // Should not be a 5xx server error
    expect(status).toBeLessThan(500);

    // Log the actual status for the report
    console.log(`API health endpoint status: ${status}`);
  });

  test('TC-13-10: Auth login endpoint accepts POST (not 404)', async () => {
    // Send an empty POST to verify the endpoint exists (should return 422 or 400, not 404)
    const response = await apiContext.post(`${BASE_URL}/api/v1/auth/login`, {
      headers: { 'Content-Type': 'application/json' },
      data: {},
    });
    const status = response.status();

    // Endpoint should exist (not 404) — 400, 422, or 405 are acceptable
    expect(status).not.toBe(404);
    expect(status).toBeLessThan(500);

    console.log(`Auth login endpoint status for empty POST: ${status}`);
  });

  test('TC-13-11: Security headers check', async () => {
    const response = await apiContext.get(`${BASE_URL}/`);
    const headers = response.headers();

    // Log security headers for the report
    const securityHeaders = {
      'strict-transport-security': headers['strict-transport-security'] || 'MISSING',
      'x-frame-options': headers['x-frame-options'] || 'MISSING',
      'x-content-type-options': headers['x-content-type-options'] || 'MISSING',
      'content-security-policy': headers['content-security-policy'] || 'MISSING',
    };

    console.log('Security Headers:', JSON.stringify(securityHeaders, null, 2));

    // At minimum, the server should set some security headers
    // This is informational - we log what's present/missing
    expect(response.status()).toBe(200);
  });
});
