import { test, expect, Page } from '@playwright/test';
import { installApiMocks, setLoggedIn, SESSION_A, SESSION_B } from './helpers/mock-api';

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

async function openHistoryOnMobile(page: Page) {
  await page.locator('button[aria-label="Toggle settings panel"]').first().click();
  await expect(page.locator('.history-layer')).toHaveClass(/history-layer--mobile-open/);
  await expect
    .poll(async () => {
      const b = await page.locator('.history-panel').boundingBox();
      return b ? Math.abs(b.x + b.width - 390) : 9999;
    })
    .toBeLessThanOrEqual(2);
}

test.describe('历史栏对齐、开合与上下文跳转（桌面端）', () => {
  test('landing 与 pp-documents 右栏贴合主列无重叠，桌面折叠/展开可切换', async ({ page }) => {
    await setLoggedIn(page);
    await installApiMocks(page);

    await page.goto('/ai-agent');
    const landingPanel = page.locator('app-conversation-history-panel');
    await expect(landingPanel).toBeVisible();
    await expect(page.locator('.history-panel__list')).toBeVisible();

    const sec = (await page.locator('section.landing').boundingBox())!;
    const pan = (await landingPanel.boundingBox())!;
    expect(sec.x + sec.width).toBeLessThanOrEqual(pan.x + 1);
    expect(pan.width).toBeGreaterThanOrEqual(200);
    expect(pan.width).toBeLessThanOrEqual(330);
    expect(pan.y + pan.height).toBeGreaterThan(sec.y + sec.height * 0.85);
    expect(pan.x + pan.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
    await expectNoHorizontalOverflow(page);

    await page.locator('button.history-toggle-btn').first().click();
    await expect(landingPanel).toBeHidden();
    await expect(landingPanel).toHaveClass(/history-host--desktop-closed/);
    await page.locator('button.history-toggle-btn').first().click();
    await expect(landingPanel).toBeVisible();

    await page.goto('/pp-documents-agent');
    await expect(landingPanel).toBeVisible();
    const docsSec = (await page.locator('section.pp-docs').boundingBox())!;
    const docsPan = (await landingPanel.boundingBox())!;
    expect(docsSec.x + docsSec.width).toBeLessThanOrEqual(docsPan.x + 1);
    expect(docsPan.x + docsPan.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
    await expectNoHorizontalOverflow(page);
  });

  test('chat 会话页右栏与主对话区不重叠，历史点击按所在模块跳转上下文', async ({ page }) => {
    await setLoggedIn(page);
    await installApiMocks(page);

    await page.goto(`/ai-agent/chat/${SESSION_B}`);
    await expect(page.locator('app-conversation-history-panel')).toBeVisible();
    await expect(page.locator('.conversation__message-text').first()).toContainText('Beta question');

    const mainArea = (await page.locator('.conversation__main-col').boundingBox())!;
    const chatPanel = (await page.locator('app-conversation-history-panel').boundingBox())!;
    expect(mainArea.x + mainArea.width).toBeLessThanOrEqual(chatPanel.x + 1);
    expect(chatPanel.width).toBeGreaterThanOrEqual(200);

    await page.locator('.history-item', { hasText: 'Alpha resolution question' }).first().click();
    await expect(page).toHaveURL(new RegExp(`/ai-agent/chat/${SESSION_A}`));
    await expect(page.locator('.conversation__message-text').first()).toContainText('Alpha question');

    await page.goto('/pp-documents-agent');
    await expect(page.locator('.history-panel__list')).toBeVisible();
    await page.locator('.history-item', { hasText: 'Beta constitution question' }).first().click();
    await expect(page).toHaveURL(new RegExp(`/pp-documents-agent/chat/${SESSION_B}`));
    await expect(page.locator('.conversation__message-text').first()).toContainText('Beta question');
  });
});

test.describe('移动端宽度、抽屉开合与上下文跳转', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('默认历史抽屉移出屏幕、页面无横向溢出，打开/遮罩/关闭按钮均可正确开合', async ({ page }) => {
    await setLoggedIn(page);
    await installApiMocks(page);
    await page.goto('/ai-agent');
    await expect(page.locator('app-conversation-history-panel')).toBeAttached();

    await expectNoHorizontalOverflow(page);
    const initialBox = (await page.locator('.history-panel').boundingBox())!;
    expect(initialBox.x).toBeGreaterThanOrEqual(389);
    expect(initialBox.width).toBeLessThanOrEqual(390 * 0.9);

    await openHistoryOnMobile(page);
    const openBox = (await page.locator('.history-panel').boundingBox())!;
    expect(openBox.width).toBeLessThanOrEqual(390 * 0.9);
    expect(openBox.x + openBox.width).toBeLessThanOrEqual(391);

    await page.locator('button[aria-label="Close history panel"]').click();
    await expect(page.locator('.history-layer--mobile-open')).toHaveCount(0);
    await expect
      .poll(async () => (await page.locator('.history-panel').boundingBox())?.x ?? 0)
      .toBeGreaterThanOrEqual(389);

    await openHistoryOnMobile(page);
    await page.locator('.history-backdrop').click({ position: { x: 5, y: 200 } });
    await expect(page.locator('.history-layer--mobile-open')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });

  test('移动端抽屉选择会话后跳转当前模块并自动关闭抽屉', async ({ page }) => {
    await setLoggedIn(page);
    await installApiMocks(page);
    await page.goto('/pp-documents-agent');
    await expect(page.locator('app-conversation-history-panel')).toBeAttached();

    await openHistoryOnMobile(page);
    await page.locator('.history-item', { hasText: 'Alpha resolution question' }).first().click();

    await expect(page).toHaveURL(new RegExp(`/pp-documents-agent/chat/${SESSION_A}`));
    await expect(page.locator('.history-layer--mobile-open')).toHaveCount(0);
    await expect(page.locator('.conversation__message-text').first()).toContainText('Alpha question');
    await expectNoHorizontalOverflow(page);
  });
});
