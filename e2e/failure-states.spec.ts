import { expect, test } from '@playwright/test';
import { makeAccount, registerAndOnboard } from './helpers';

test.describe('Failure states', () => {
  test('network interruption shows a safe error and recovers on retry', async ({ page }) => {
    await registerAndOnboard(page, makeAccount('Buyer'));

    await page.route('**/api/v1/listings*', (route) => route.abort());
    await page.getByRole('link', { name: 'Marketplace', exact: true }).click();
    await expect(page.getByText(/Could not load this data/i)).toBeVisible();
    await expect(page.getByText(/could not be reached/i)).toBeVisible();

    await page.unroute('**/api/v1/listings*');
    await page.getByRole('button', { name: /Try again/i }).click();
    await expect(page.getByText(/Could not load this data/i)).toHaveCount(0);
    await expect(
      page.getByRole('row').filter({ has: page.getByRole('button', { name: 'Inspect' }) }).first()
    ).toBeVisible();
  });

  test('an unrecoverable session returns to sign in with an explanation', async ({ page }) => {
    await registerAndOnboard(page, makeAccount('Buyer'));

    await page.evaluate(() => {
      const raw = localStorage.getItem('reloop-session');
      if (!raw) throw new Error('No session stored');
      const parsed = JSON.parse(raw);
      parsed.state.tokens = {
        accessToken: 'not-a-valid-token',
        refreshToken: null,
        expiresAt: Date.now() + 3_600_000,
      };
      parsed.state.identity = null;
      localStorage.setItem('reloop-session', JSON.stringify(parsed));
    });

    await page.goto('/app/dashboard');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText(/session expired/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /^sign in$/i })).toBeVisible();
  });

  test('a cross-organisation exchange id is reported as not found', async ({ page }) => {
    await registerAndOnboard(page, makeAccount('Buyer'));

    await page.goto('/app/traceability?exchange=00000000-0000-4000-8000-000000000001');
    await expect(page.getByText(/Not found/i).first()).toBeVisible();
    await expect(page.getByText(/Traceability events|No traceability events/i)).toHaveCount(0);
  });

  test('the assistant degrades safely when no AI provider is configured', async ({ page }) => {
    await registerAndOnboard(page, makeAccount('Supplier'));

    await page.getByRole('link', { name: 'AI Assistant', exact: true }).click();
    await page.getByLabel('Question').fill('What exchanges are currently in progress?');
    await page.getByRole('button', { name: /Send/ }).click();

    await expect(page.getByText(/Deterministic fallback/i)).toBeVisible();
    await expect(page.getByText(/Provider unavailable; answered without a model/i)).toBeVisible();
    await expect(page.getByText(/decision support only/i).first()).toBeVisible();
  });
});
