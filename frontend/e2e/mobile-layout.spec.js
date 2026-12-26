import { test, expect } from '@playwright/test';

test.describe('Mobile Layout Tests (390x844)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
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

    // Logout is reachable from the mobile header.
    await page.click('text=Logout');

    // Back on the landing page, the auth form is shown again.
    await expect(page.locator('[data-testid="auth-submit"]')).toBeVisible();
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
