import { test, expect } from '@playwright/test';

test.describe('Mobile Layout Tests (390x844)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/api/**', async (route) => {
      const { pathname } = new URL(route.request().url());
      let body = {};
      if (pathname === '/api/auth/signup' || pathname === '/api/auth/login') {
        const submitted = route.request().postDataJSON() || {};
        body = {
          token: 'playwright-session-token',
          user: {
            id: 'playwright-user',
            name: submitted.name || 'Mobile Tester',
            email: submitted.email || 'mobile-test@example.com',
            role: 'FAN',
          },
        };
      } else if (pathname === '/api/live/matches') {
        body = { matches: [], upcomingMatches: [] };
      } else if (pathname.endsWith('/scorecard')) {
        body = {
          scorecardAvailable: true,
          dataSource: 'simulator',
          providerStatus: 'active',
          currentInnings: 1,
          currentOver: 1,
          runs: 0,
          wickets: 0,
          overs: '0.0',
          runRate: 0,
          ballsInCurrentOver: 0,
        };
      } else if (pathname.endsWith('/balls')) {
        body = { balls: [] };
      } else if (pathname.endsWith('/predictions') || pathname.endsWith('/leaderboard') || pathname.endsWith('/chat')) {
        body = [];
      } else if (pathname === '/api/matches/demo') {
        body = { _id: 'demo', status: 'LIVE', currentInnings: 1, currentOver: 1, lockedOvers: [] };
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
    });
    await page.routeWebSocket('ws://localhost:5173/ws*', () => {});
  });

  // Helper: sign up on the landing page and land on the match centre.
  async function signup(page, email, name) {
    await page.goto('/');
    // Switch the auth card to signup mode.
    await page.click('[data-testid="mode-toggle"]');
    await page.fill('[data-testid="auth-email"]', email);
    await page.fill('[data-testid="auth-password"]', 'password123');
    await page.fill('[data-testid="signup-name"]', name);
    await page.click('[data-testid="auth-submit"]');
    // Wait for client-side navigation to the match centre.
    await page.waitForURL('/match');
  }

  test('signup/login/logout flow works', async ({ page }) => {
    // Use a unique email per run so repeated runs don't hit "email already registered".
    const uniqueEmail = `mobile-test-${Date.now()}@example.com`;
    await signup(page, uniqueEmail, 'Mobile Tester');

    // Logged in → match centre shows the signed-in user's name.
    await expect(page.locator('text=Mobile Tester')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBe('playwright-session-token');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('user')).name)).toBe('Mobile Tester');

    // Logout is reachable from the mobile header.
    await page.getByTestId('logout-button').click();
    await expect(page).toHaveURL('/');

    // Back on the landing page, the auth form is shown again.
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();

    await page.fill('[data-testid="auth-email"]', uniqueEmail);
    await page.fill('[data-testid="auth-password"]', 'password123');
    await page.click('[data-testid="auth-submit"]');
    await page.waitForURL('/match');
    await expect(page.locator('text=Mobile Tester')).toBeVisible();
    await page.getByTestId('logout-button').click();
    await expect(page.locator('[data-testid="auth-submit"]')).toBeVisible();
  });

  test('wicket notifications require an explicit opt-in', async ({ page }) => {
    await page.addInitScript(() => {
      let permission = 'default';
      window.__permissionRequests = 0;
      function MockNotification() {}
      Object.defineProperty(MockNotification, 'permission', { get: () => permission });
      MockNotification.requestPermission = async () => {
        window.__permissionRequests += 1;
        permission = 'granted';
        return permission;
      };
      Object.defineProperty(window, 'Notification', { configurable: true, value: MockNotification });
    });

    await signup(page, `notification-${Date.now()}@example.com`, 'Notification Tester');
    await expect(page.getByTestId('wicket-notification-toggle')).toBeVisible();
    expect(await page.evaluate(() => window.__permissionRequests)).toBe(0);

    await page.getByTestId('wicket-notification-toggle').click();
    await expect(page.getByTestId('wicket-notification-toggle')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => window.__permissionRequests)).toBe(1);
  });

  test('offers text input when browser speech recognition is unsupported', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: undefined });
      Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: undefined });
    });
    await signup(page, `voice-${Date.now()}@example.com`, 'Voice Tester');
    await page.getByRole('button', { name: 'chat', exact: true }).click();
    await expect(page.getByRole('status').filter({
      hasText: 'Voice input is not supported in this browser. Type your question instead.',
    })).toBeVisible();
  });

  test('refreshes chat history when switching matches and ignores other-match chat events', async ({ page }) => {
    await page.route('**/api/live/matches', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          matches: [
            { id: 'fixture-a', name: 'Fixture A' },
            { id: 'fixture-b', name: 'Fixture B' },
          ],
          upcomingMatches: [],
        }),
      });
    });
    await page.route('**/api/live/matches/select', async (route) => {
      const { fixtureId } = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ matchId: fixtureId }),
      });
    });
    await page.route('**/api/matches/fixture-a/chat', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ messages: [{ id: 'a-message', matchId: 'fixture-a', userId: 'fan-a', userName: 'Fan A', text: 'Chat from fixture A' }] }),
      });
    });
    await page.route('**/api/matches/fixture-b/chat', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ messages: [{ id: 'b-message', matchId: 'fixture-b', userId: 'fan-b', userName: 'Fan B', text: 'Chat from fixture B' }] }),
      });
    });

    await signup(page, `chat-match-${Date.now()}@example.com`, 'Chat Tester');
    await page.getByRole('button', { name: 'chat', exact: true }).click();
    await expect(page.getByText('Chat from fixture A')).toBeVisible();

    await page.evaluate(() => window.dispatchEvent(new CustomEvent('krikbuzz-chat', {
      detail: { id: 'wrong-match', matchId: 'fixture-b', userName: 'Other Fan', text: 'Wrong match message' },
    })));
    await expect(page.getByText('Wrong match message')).not.toBeVisible();

    await page.getByLabel('Select live match').selectOption('fixture-b');
    await expect(page.getByText('Chat from fixture B')).toBeVisible();
    await expect(page.getByText('Chat from fixture A')).not.toBeVisible();
  });

  test('offers the next unlocked over for predictions', async ({ page }) => {
    await page.route('**/api/matches/demo', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          _id: 'demo',
          status: 'LIVE',
          currentInnings: 1,
          currentOver: 1,
          lockedOvers: ['1-1'],
        }),
      });
    });

    await signup(page, `prediction-${Date.now()}@example.com`, 'Prediction Tester');
    await page.getByRole('button', { name: 'predict', exact: true }).click();
    await expect(page.getByTestId('prediction-box')).toContainText('Ov 2');
    await expect(page.getByRole('button', { name: 'Predict 0–5 runs for over 2' })).toBeEnabled();
  });

  test('no horizontal overflow on mobile', async ({ page }) => {
    await page.goto('/');

    const body = page.locator('body');
    const boundingBox = await body.boundingBox();
    expect(boundingBox.width).toBeLessThanOrEqual(400);
  });

  test('keyboard navigation works', async ({ page }) => {
    await page.goto('/');

    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');

    const activeElement = page.locator(':focus');
    await expect(activeElement).toBeVisible();
  });

  test('aria labels are present for accessibility', async ({ page }) => {
    await page.goto('/');

    const buttons = page.locator('button[aria-label]');
    const inputWithLabel = page.locator('input[aria-label], input[aria-labelledby]');

    const hasAccessibleElements = await buttons.count() > 0 || await inputWithLabel.count() > 0;
    expect(hasAccessibleElements).toBeTruthy();
  });
});
