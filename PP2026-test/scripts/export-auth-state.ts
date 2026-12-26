/**
 * Export authentication state from the user's Edge browser profile.
 *
 * This script launches a Playwright persistent browser context using the
 * user's Edge profile directory, navigates to the PPAssistant site,
 * reads the JWT token from localStorage, and saves it as a Playwright-
 * compatible storageState JSON file.
 *
 * Usage: npx ts-node scripts/export-auth-state.ts
 */
import { chromium } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import os from 'os';

const SITE_URL = (process.env.BASE_URL || 'http://localhost:4200').replace(/\/+$/, '') + '/ai-agent';
const OUTPUT_PATH = path.join(__dirname, '..', 'auth-state.json');

// Edge profile path on Windows
const EDGE_USER_DATA_DIR = path.join(
  os.homedir(),
  'AppData', 'Local', 'Microsoft', 'Edge', 'User Data'
);

async function exportAuthState() {
  console.log('🔍 Looking for Edge user data at:', EDGE_USER_DATA_DIR);

  if (!fs.existsSync(EDGE_USER_DATA_DIR)) {
    console.error('❌ Edge user data directory not found. Please make sure Edge is installed.');
    process.exit(1);
  }

  // Use a temporary copy of Edge profile to avoid locking issues with running Edge
  const tempProfileDir = path.join(__dirname, '..', '.edge-profile-temp');

  console.log('🚀 Launching Edge with user profile...');
  console.log('   (Edge browser should NOT be running, or we use a temp profile)');

  let context;
  try {
    // Try launching with the user's Edge profile directory
    // Note: Edge must be closed for this to work
    context = await chromium.launchPersistentContext(EDGE_USER_DATA_DIR, {
      channel: 'msedge',
      headless: false,
      args: [
        '--profile-directory=Default',
        '--disable-blink-features=AutomationControlled',
      ],
      timeout: 30_000,
    });
  } catch (e) {
    console.log('⚠️  Could not open Edge profile directly (browser may be running).');
    console.log('   Trying alternative approach: launching fresh Edge and reading cookies...');

    // Alternative: launch a fresh context and manually check
    const browser = await chromium.launch({
      channel: 'msedge',
      headless: false,
    });
    context = await browser.newContext();
  }

  const page = context.pages()[0] || await context.newPage();

  console.log('📄 Navigating to PPAssistant...');
  await page.goto(SITE_URL, { waitUntil: 'networkidle', timeout: 30_000 });

  // Wait for Angular to bootstrap
  await page.waitForSelector('app-root', { timeout: 15_000 });
  await page.waitForTimeout(3000); // Extra time for SPA to stabilize

  // Extract localStorage auth data
  const authData = await page.evaluate(() => {
    return {
      accessToken: localStorage.getItem('yiyicat_access_token'),
      userInfo: localStorage.getItem('yiyicat_user_info'),
    };
  });

  if (!authData.accessToken) {
    console.log('⚠️  No auth token found in localStorage.');
    console.log('   The user may not be logged in on this Edge profile.');
    console.log('   Creating minimal auth-state.json without tokens...');
  } else {
    console.log('✅ Found auth token!');
    console.log('   Token prefix:', authData.accessToken.substring(0, 20) + '...');
    if (authData.userInfo) {
      try {
        const user = JSON.parse(authData.userInfo);
        console.log('   User:', user.username || user.email || 'unknown');
      } catch { /* ignore parse errors */ }
    }
  }

  // Build storageState-compatible JSON
  const origin = new URL(SITE_URL).origin;
  const storageState = {
    cookies: await context.cookies(),
    origins: [
      {
        origin,
        localStorage: [
          ...(authData.accessToken
            ? [{ name: 'yiyicat_access_token', value: authData.accessToken }]
            : []),
          ...(authData.userInfo
            ? [{ name: 'yiyicat_user_info', value: authData.userInfo }]
            : []),
        ],
      },
    ],
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(storageState, null, 2), 'utf-8');
  console.log(`\n💾 Auth state saved to: ${OUTPUT_PATH}`);
  console.log(`   Cookies: ${storageState.cookies.length}`);
  console.log(`   LocalStorage entries: ${storageState.origins[0].localStorage.length}`);

  await context.close();
  console.log('\n✅ Done! You can now run tests with: npx playwright test');
}

exportAuthState().catch((err) => {
  console.error('❌ Failed to export auth state:', err.message);
  process.exit(1);
});
