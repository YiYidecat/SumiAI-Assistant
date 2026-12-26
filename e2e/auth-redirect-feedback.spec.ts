import { test, expect } from '@playwright/test';
import { installApiMocks, setLoggedIn, MOCK_USER, SESSION_A } from './helpers/mock-api';

test.describe('登录回跳白名单与认证守卫', () => {
  test('authGuard 拦截受保护路由并携带 redirect，登录成功后回到原页面（含 query）', async ({ page }) => {
    await installApiMocks(page);
    await page.goto('/pp-documents-agent');
    await expect(page).toHaveURL(/\/login\?redirect=%2Fpp-documents-agent$/);

    await page.goto('/login?redirect=%2Fpp-documents-agent%2Fchat%2F' + SESSION_A + '%3Fcategory%3Dresolutions');
    await page.fill('#login-username', 'e2euser');
    await page.fill('#login-password', 'secret123');
    await page.click('#login-submit-btn');
    await expect(page).toHaveURL(new RegExp(`/pp-documents-agent/chat/${SESSION_A}\\?category=resolutions`));
  });

  for (const bad of [
    'https://evil.com/phish',
    '//evil.com/phish',
    '/\\evil.com',
    '/login',
    'https%3A%2F%2Fevil.com',
  ]) {
    test(`非法 redirect=${bad} 被拒绝并回退默认落地页`, async ({ page }) => {
      await installApiMocks(page);
      await page.goto(`/login?redirect=${encodeURIComponent(bad)}`);
      await page.fill('#login-username', 'e2euser');
      await page.fill('#login-password', 'secret123');
      await page.click('#login-submit-btn');
      await expect(page).toHaveURL(/\/pp-documents-agent$/);
      expect(page.url()).not.toContain('evil.com');
    });
  }

  test('login 页 Create one 与 register 页 Sign in 链接保留合法 redirect，注册后跳登录携带 redirect', async ({ page }) => {
    await installApiMocks(page);
    await page.goto('/login?redirect=%2Fai-agent');
    const createLink = page.locator('a[href*="/register"]');
    await expect(createLink).toHaveAttribute('href', /redirect=%2Fai-agent/);

    await page.goto('/register?redirect=%2Fai-agent');
    const signInLink = page.locator('a[href*="/login"]');
    await expect(signInLink).toHaveAttribute('href', /redirect=%2Fai-agent/);

    await page.fill('#register-username', 'newuser');
    await page.fill('#register-email', 'newuser@example.com');
    await page.fill('#register-password', 'secret123');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/login\?redirect=%2Fai-agent/, { timeout: 10_000 });
  });

  test('携带 Token 访问非认证 API 收到 401 时清登录态并携带当前路径回跳；登录接口 401 不清旧态不误踢', async ({ page }) => {
    await setLoggedIn(page);
    await installApiMocks(page);
    await page.goto('/ai-agent');

    await page.route('**/api/v1/feedback', route =>
      route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ detail: 'expired' }) })
    );

    await page.click('button[aria-label="Open feedback"]');
    await page.locator('.feedback-textarea').fill('trigger 401');
    await page.click('.feedback-submit');
    await expect(page).toHaveURL(/\/login\?reason=session_expired&redirect=%2Fai-agent|\/login\?redirect=%2Fai-agent&reason=session_expired/);
    await expect(page.locator('.auth-info')).toContainText('session has expired');

    // 登录接口自身 401 不清除已有 token（避免误踢）
    await page.route('**/api/v1/auth/login', route =>
      route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ detail: 'bad credentials' }) })
    );
    await page.goto('/login');
    await page.evaluate(() => localStorage.setItem('yiyicat_access_token', 'still-valid'));
    await page.fill('#login-username', 'wrong');
    await page.fill('#login-password', 'wrong');
    await page.click('#login-submit-btn');
    await expect(page.locator('.auth-error')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('yiyicat_access_token'))).toBe('still-valid');
  });
});

test.describe('未登录不误踢与 Toast 样式遮挡', () => {
  test('游客访问 /ai-agent 显示 Sign In 引导、不发 /sessions 请求、不发生跳转', async ({ page }) => {
    const log = await installApiMocks(page);
    await page.goto('/ai-agent');
    await expect(page.locator('.history-panel__guest')).toBeVisible();
    await expect(page.locator('.history-panel__signin-btn')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(page.url()).toContain('/ai-agent');
    expect(page.url()).not.toContain('/login');
    const sessionCalls = log.filter(e => e.method === 'GET' && e.url.startsWith('/api/v1/pp-docs/sessions'));
    expect(sessionCalls).toHaveLength(0);
  });

  test('Feedback 真实 POST 后端并弹出不透明置顶居中 Toast，不被移动端抽屉或遮罩遮挡，不写 localStorage', async ({ page }) => {
    const log = await installApiMocks(page);
    await page.goto('/ai-agent');

    await page.click('button[aria-label="Open feedback"]');
    await page.locator('.feedback-tag').first().click();
    await page.locator('.feedback-textarea').fill('E2E feedback body');
    await page.click('.feedback-submit');

    const toast = page.locator('[data-testid="app-toast"]');
    await expect(toast).toBeVisible();
    await expect(toast).toHaveClass(/app-toast--success/);

    const post = log.find(e => e.method === 'POST' && e.url === '/api/v1/feedback');
    expect(post).toBeTruthy();
    expect(post!.body).toMatchObject({ tags: ['incorrect'], text: 'E2E feedback body', page: '/ai-agent' });
    expect(await page.evaluate(() => localStorage.getItem('yiyicat_feedback_inbox'))).toBeNull();

    const styles = await page.evaluate(() => {
      const t = document.querySelector('[data-testid="app-toast"]')!;
      const container = t.parentElement!;
      const ts = getComputedStyle(t);
      const cs = getComputedStyle(container);
      return {
        bg: ts.backgroundColor,
        containerPos: cs.position,
        zIndex: Number(cs.zIndex),
        rect: t.getBoundingClientRect().toJSON(),
        innerWidth: window.innerWidth,
      };
    });
    expect(styles.containerPos).toBe('fixed');
    expect(styles.zIndex).toBeGreaterThanOrEqual(10000);
    expect(styles.bg).not.toMatch(/rgba\([^)]*,\s*0(\.0+)?\s*\)/);
    expect(Math.abs((styles.rect.x + styles.rect.width / 2) - styles.innerWidth / 2)).toBeLessThan(5);
    expect(styles.rect.top).toBeLessThan(80);

    const cx = Math.round(styles.rect.x + styles.rect.width / 2);
    const cy = Math.round(styles.rect.y + styles.rect.height / 2);
    const hitInsideToast = await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="app-toast"]'),
      [cx, cy]
    );
    expect(hitInsideToast).toBe(true);
  });
});

test.describe('移动端反馈失败 Toast 不被抽屉遮挡', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('反馈 429 失败时弹 error Toast 并保留输入内容，抽屉打开时 Toast 在顶层', async ({ page }) => {
    await installApiMocks(page, { feedbackStatus: 429 });
    await page.goto('/ai-agent');

    await page.click('button[aria-label="Open navigation menu"]');
    await page.click('button[aria-label="Open feedback"]');
    await page.locator('.feedback-textarea').fill('keep my draft');
    await page.click('.feedback-submit');

    const toast = page.locator('[data-testid="app-toast"].app-toast--error');
    await expect(toast).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('yiyicat_feedback_inbox'))).toBeNull();
    await expect(page.locator('.feedback-textarea')).toHaveValue('keep my draft');

    await page.locator('button[aria-label="Toggle settings panel"]').evaluate((el: HTMLButtonElement) => el.click());
    await expect(page.locator('.history-layer')).toHaveClass(/history-layer--mobile-open/);

    const check = await page.evaluate(() => {
      const t = document.querySelector('[data-testid="app-toast"]')!;
      const r = t.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        inside: !!el?.closest('[data-testid="app-toast"]'),
        pos: getComputedStyle(t.parentElement!).position,
        z: Number(getComputedStyle(t.parentElement!).zIndex),
      };
    });
    expect(check.inside).toBe(true);
    expect(check.pos).toBe('fixed');
    expect(check.z).toBeGreaterThan(205);
  });
});
