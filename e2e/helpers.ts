import { expect, type APIRequestContext, type Page } from '@playwright/test';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:8000';
const REVIEWER_EMAIL = 'reviewer@e2e.reloop.local';

export const PASSWORDS = 'e2e-synthetic-password';

export function uniqueId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface Account {
  name: string;
  email: string;
  company: string;
  industry: string;
  address: string;
}

export function makeAccount(role: 'Supplier' | 'Buyer'): Account {
  const id = uniqueId();
  return {
    name: `${role} ${id} (E2E)`,
    email: `${role.toLowerCase()}-${id}@e2e.reloop.local`,
    company: `E2E ${role} Facility ${id}`,
    industry: role === 'Supplier' ? 'Foundry & Metallurgy' : 'Construction & Precast',
    address: role === 'Supplier' ? 'Udyambag Industrial Area' : 'Kakati Industrial Zone',
  };
}

export async function selectComboboxOption(page: Page, triggerSelector: string, option: string) {
  await page.locator(triggerSelector).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** Sign up (dev auth) and complete onboarding through the real UI. */
export async function registerAndOnboard(page: Page, account: Account): Promise<void> {
  await page.goto('/sign-up');

  await page.getByLabel('Full Name').fill(account.name);
  await page.getByLabel('Business Email').fill(account.email);
  await page.getByLabel('Company', { exact: true }).fill(account.company);
  await page.getByLabel('Industry', { exact: true }).fill(account.industry);
  await page.getByLabel('Password').fill(PASSWORDS);
  await page.getByRole('button', { name: 'Create Account' }).click();

  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel('Registered Organisation Name').fill(account.company);
  await page.getByRole('button', { name: 'Continue' }).click();

  // Industry step: the only combobox on the step.
  await page.getByRole('combobox').click();
  await page.getByRole('option', { name: account.industry, exact: true }).click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Facility Address').fill(account.address);
  await page.getByRole('button', { name: 'Continue' }).click(); // location
  await page.getByRole('button', { name: 'Continue' }).click(); // role (defaults to Both)
  await page.getByRole('button', { name: 'Continue' }).click(); // material interests

  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Enter Workspace' }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
  await expect(page.getByRole('heading', { name: 'Industrial Resource Dashboard' })).toBeVisible();
}

export async function addInventoryAndPublish(
  page: Page,
  options: {
    title: string;
    category?: string;
    quantity?: string;
    grade?: string;
    location?: string;
    properties?: string;
    publish?: boolean;
  }
): Promise<void> {
  const {
    title,
    publish = true,
    category = 'Mineral Fines',
    quantity = '40',
    grade = 'Grade A - <2% moisture',
    location = 'Udyambag Industrial Area, Belagavi',
    properties = 'SiO2: 96.4%\nmoisture: 1.8%',
  } = options;

  await page.getByRole('link', { name: 'My Inventory', exact: true }).click();
  await page.getByRole('button', { name: /Add Material/ }).click();
  const dialog = page.getByRole('dialog');

  await dialog.getByLabel('Material title').fill(title);
  await dialog.getByRole('combobox').first().click();
  await page.getByRole('option', { name: category, exact: true }).click();
  await dialog.getByLabel('Quantity', { exact: true }).fill(quantity);
  await dialog.getByLabel('Grade / Specification').fill(grade);
  await dialog.getByLabel('Storage location').fill(location);
  await dialog
    .getByLabel('Declared properties (one key: value per line)')
    .fill(properties);
  if (!publish) {
    await dialog.getByLabel('Publish to the marketplace immediately').uncheck();
  }
  await dialog
    .getByRole('button', { name: publish ? 'Save & Publish' : 'Save Draft' })
    .click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole('cell', { name: title })).toBeVisible();
}

/**
 * Resolve the platform-reviewer step outside the product UI (the frontend
 * intentionally exposes no platform administration surface). Reviewer
 * identity is configured by token subject in the local staging environment.
 */
export async function verifyActiveOrganisation(
  page: Page,
  request: APIRequestContext
): Promise<void> {
  const session = await page.evaluate(() => {
    const raw = localStorage.getItem('reloop-session');
    if (!raw) throw new Error('No session stored');
    const state = JSON.parse(raw).state as {
      tokens: { accessToken: string } | null;
      activeOrganisationId: string | null;
    };
    return state;
  });
  expect(session.activeOrganisationId).toBeTruthy();

  const tokenResponse = await request.post(`${API_URL}/api/v1/auth/dev-token`, {
    data: { email: REVIEWER_EMAIL },
  });
  expect(tokenResponse.ok()).toBeTruthy();
  const reviewerToken = (await tokenResponse.json()).data.access_token as string;
  const reviewerHeaders = { Authorization: `Bearer ${reviewerToken}` };

  // GET /me provisions the reviewer user on first use.
  expect((await request.get(`${API_URL}/api/v1/me`, { headers: reviewerHeaders })).ok()).toBeTruthy();

  const review = await request.post(
    `${API_URL}/api/v1/organisations/${session.activeOrganisationId}/verification-review`,
    {
      headers: reviewerHeaders,
      data: {
        status: 'verified',
        reason: 'E2E staging fixture: synthetic evidence reviewed by the platform reviewer.',
      },
    }
  );
  expect(review.status()).toBe(200);
}

export async function createRequirement(
  page: Page,
  options: { title: string; minimum?: string; category?: string }
): Promise<void> {
  const { title, minimum = '5', category = 'Mineral Fines' } = options;

  await page.getByRole('link', { name: 'AI Matches', exact: true }).click();
  await page.getByRole('button', { name: /New Requirement/ }).click();
  const dialog = page.getByRole('dialog');

  await dialog.getByLabel('Requirement title').fill(title);
  await dialog.getByRole('combobox').first().click();
  await page.getByRole('option', { name: category, exact: true }).click();
  await dialog.getByLabel('Minimum').fill(minimum);
  await dialog.getByLabel('Target industry').fill('Precast Concrete & Paver Manufacturing');
  await dialog.getByLabel('Max distance (km)').fill('50');
  await dialog
    .getByLabel('Required properties (one key: value per line)')
    .fill('SiO2: >= 92%');
  await dialog.getByRole('button', { name: 'Create requirement' }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Profile menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
}
