import { Page, Route } from '@playwright/test';

export const SESSION_A = '11111111-1111-1111-1111-111111111111';
export const SESSION_B = '22222222-2222-2222-2222-222222222222';

export const MOCK_USER = { id: 'user-1', username: 'e2euser', email: 'e2e@example.com' };
export const MOCK_TOKEN = 'e2e-test-jwt-token';

const nowIso = () => new Date().toISOString();

function makeSession(id: string, title: string, question: string) {
  return {
    id,
    title,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    messages: [
      { id: `${id}-m1`, content: question, type: 'user', timestamp: nowIso() },
      { id: `${id}-m2`, content: `Answer for ${title}`, type: 'assistant', timestamp: nowIso() },
    ],
  };
}

export const SESSION_LIST = [
  makeSession(SESSION_A, 'Alpha resolution question', 'Alpha question about resolution 130'),
  makeSession(SESSION_B, 'Beta constitution question', 'Beta question about convention'),
];

export async function fulfillJson(route: Route, status: number, body: unknown) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/** Installs deterministic API mocks for all /api requests; returns request log. */
export async function installApiMocks(
  page: Page,
  overrides?: {
    sessions?: unknown[];
    loginStatus?: number;
    feedbackStatus?: number;
  },
) {
  const log: Array<{ method: string; url: string; body?: unknown }> = [];
  const sessions = overrides?.sessions ?? SESSION_LIST;

  await page.route('**/api/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    let parsedBody: unknown;
    try {
      parsedBody = req.postDataJSON();
    } catch {
      parsedBody = undefined;
    }
    log.push({ method: req.method(), url: path + url.search, body: parsedBody });

    if (path === '/api/v1/auth/login' && req.method() === 'POST') {
      const st = overrides?.loginStatus ?? 200;
      if (st === 200) return fulfillJson(route, 200, { access_token: MOCK_TOKEN, token_type: 'bearer' });
      return fulfillJson(route, st, { detail: 'Invalid credentials' });
    }
    if (path === '/api/v1/auth/register' && req.method() === 'POST') {
      return fulfillJson(route, 201, MOCK_USER);
    }
    if (path === '/api/v1/auth/me') {
      return fulfillJson(route, 200, MOCK_USER);
    }
    if (path === '/api/v1/feedback' && req.method() === 'POST') {
      const st = overrides?.feedbackStatus ?? 201;
      if (st === 201) {
        return fulfillJson(route, 201, { id: 'fb-0001', created_at: nowIso() });
      }
      return fulfillJson(route, st, { detail: 'Feedback unavailable' });
    }
    if (path === '/api/v1/pp-docs/sessions' && req.method() === 'GET') {
      return fulfillJson(route, 200, sessions);
    }
    if (path === '/api/v1/pp-docs/sessions' && req.method() === 'POST') {
      return fulfillJson(route, 201, sessions[0] ?? SESSION_LIST[0]);
    }
    if (path.startsWith('/api/v1/pp-docs/sessions/') && req.method() === 'GET') {
      const id = path.split('/').pop() || '';
      const found = sessions.find((s: any) => s.id === id) as any;
      return fulfillJson(route, found ? 200 : 404, found ?? { detail: 'Not found' });
    }
    if (path.includes('/messages/stream')) {
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: `data: ${JSON.stringify({ id: 'm-1', content: 'Mock reply', done: true, sources: [] })}\n\n`,
      });
    }
    if (req.method() === 'DELETE') {
      return fulfillJson(route, 200, { success: true });
    }
    return fulfillJson(route, 200, {});
  });

  return log;
}

export async function setLoggedIn(page: Page) {
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem('yiyicat_access_token', token);
    localStorage.setItem('yiyicat_user_info', JSON.stringify(user));
  }, { token: MOCK_TOKEN, user: MOCK_USER });
}
