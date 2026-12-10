import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  addInventoryAndPublish,
  createRequirement,
  makeAccount,
  registerAndOnboard,
  uniqueId,
  verifyActiveOrganisation,
} from './helpers';

const ASSAY = readFileSync(path.resolve(__dirname, 'fixtures/assay.txt'), 'utf8');

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test.describe('Supplier to buyer exchange', () => {
  test('completes listing, requirement, inquiry, exchange, delivery, traceability and impact', async ({
    browser,
    request,
  }) => {
    const supplierContext = await browser.newContext();
    const buyerContext = await browser.newContext();
    const supplier = await supplierContext.newPage();
    const buyer = await buyerContext.newPage();

    const supplierAccount = makeAccount('Supplier');
    const buyerAccount = makeAccount('Buyer');
    const listingTitle = `Reclaimed Foundry Sand ${uniqueId()} (E2E)`;
    const requirementTitle = `Precast sand requirement ${uniqueId()} (E2E)`;

    // ---------------------------------------------------------------- supplier
    await registerAndOnboard(supplier, supplierAccount);

    // Inventory starts as a draft until evidence has been reviewed and the
    // organisation has passed the platform verification step.
    await addInventoryAndPublish(supplier, { title: listingTitle, publish: false });

    // Upload evidence, extract values, then approve them as a human reviewer.
    await supplier.getByRole('link', { name: 'Verification', exact: true }).click();
    await supplier.getByRole('button', { name: /Upload report/ }).click();
    const uploadDialog = supplier.getByRole('dialog');
    await uploadDialog.locator('input[type=file]').setInputFiles({
      name: 'assay.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(ASSAY),
    });
    await uploadDialog.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(uploadDialog).toBeHidden();
    await expect(supplier.getByRole('heading', { name: 'assay.txt' })).toBeVisible();

    await supplier.getByRole('button', { name: 'Run extraction' }).click();
    await expect(supplier.getByRole('cell', { name: /Moisture/ })).toBeVisible();
    await supplier.getByLabel('Corrections').fill('laboratory: Belagavi Materials Laboratory');
    await supplier.getByLabel('Review note').fill('Checked against the uploaded source text.');
    await supplier.getByRole('button', { name: 'Approve extracted values' }).click();
    await expect(
      supplier.getByRole('row', { name: /assay\.txt/ }).getByText('Confirmed', { exact: true })
    ).toBeVisible();

    // Platform reviewer verifies the organisation; only then can the pending
    // listing become discoverable in the marketplace.
    await verifyActiveOrganisation(supplier, request);
    await supplier.getByRole('link', { name: 'My Inventory', exact: true }).click();
    const supplyRow = supplier.getByRole('row', { name: new RegExp(escapeRegExp(listingTitle)) });
    await supplyRow.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(supplyRow.getByText('Active', { exact: true })).toBeVisible();

    // ------------------------------------------------------------------- buyer
    await registerAndOnboard(buyer, buyerAccount);
    await createRequirement(buyer, { title: requirementTitle });
    await expect(buyer.getByRole('article').first()).toContainText(/decision support/i);
    await expect(buyer.getByRole('article').first()).toContainText(/Missing evidence|property/i);

    // Inquiry with an invalid quantity first: the error is actionable and the
    // typed value is preserved.
    await buyer.getByRole('link', { name: 'Marketplace', exact: true }).click();
    const listingRow = buyer.getByRole('row', { name: new RegExp(escapeRegExp(listingTitle)) });
    await expect(listingRow).toBeVisible();
    await listingRow.getByRole('button', { name: 'Inspect' }).click();
    const inquiryDialog = buyer.getByRole('dialog');
    await inquiryDialog.getByLabel(/Requested Volume/).fill('9999');
    await inquiryDialog
      .getByLabel('Application / Inquiry Note')
      .fill('Trial batch for paver base layer production.');
    await inquiryDialog.getByRole('button', { name: 'Submit Inquiry' }).click();
    await expect(inquiryDialog.getByText(/exceeds what is available/i)).toBeVisible();
    await expect(inquiryDialog.getByLabel(/Requested Volume/)).toHaveValue('9999');

    await inquiryDialog.getByLabel(/Requested Volume/).fill('10');
    await inquiryDialog.getByRole('button', { name: 'Submit Inquiry' }).click();
    await expect(inquiryDialog).toBeHidden();

    // -------------------------------------------------- supplier accepts inquiry
    await supplier.getByRole('link', { name: 'Exchanges', exact: true }).click();
    const inquiryRow = supplier
      .getByRole('row')
      .filter({ has: supplier.getByRole('button', { name: 'Update status' }) })
      .first();
    await inquiryRow.getByRole('button', { name: 'Update status' }).click();
    const statusDialog = supplier.getByRole('dialog');
    await statusDialog.getByRole('combobox').click();
    await supplier.getByRole('option', { name: 'Accepted', exact: true }).click();
    await statusDialog.getByLabel('Reason').fill('Trial accepted after spec review.');
    await statusDialog.getByRole('button', { name: 'Update inquiry' }).click();
    await expect(statusDialog).toBeHidden();
    const acceptedRow = supplier
      .getByRole('row')
      .filter({ has: supplier.getByRole('button', { name: 'Create exchange' }) })
      .first();
    await expect(acceptedRow.getByText('Accepted', { exact: true })).toBeVisible();

    await acceptedRow.getByRole('button', { name: 'Create exchange' }).click();
    const createDialog = supplier.getByRole('dialog');
    await createDialog.getByLabel('Origin', { exact: true }).fill('Udyambag, Belagavi');
    await createDialog.getByLabel('Destination', { exact: true }).fill('Kakati, Belagavi');
    await createDialog.getByRole('button', { name: 'Create exchange' }).click();

    // The management dialog opens on the new exchange.
    const supplierExchange = supplier.getByRole('dialog');
    await expect(
      supplierExchange.getByRole('button', { name: 'Move to Accepted' })
    ).toBeVisible();
    await supplierExchange.getByRole('button', { name: 'Move to Accepted' }).click();
    await expect(supplierExchange.getByRole('button', { name: 'Move to Confirmed' })).toBeVisible();
    await supplierExchange.getByRole('button', { name: 'Move to Confirmed' }).click();
    await expect(supplierExchange.getByRole('button', { name: 'Move to In Transit' })).toBeVisible();
    await supplierExchange.getByRole('button', { name: 'Move to In Transit' }).click();
    await expect(supplierExchange.getByRole('button', { name: 'Move to Delivered' })).toBeVisible();

    // Shipment progress is recorded separately from the exchange state.
    await expect(supplierExchange.getByRole('button', { name: 'Mark In Transit' })).toBeVisible();
    await supplierExchange.getByRole('button', { name: 'Mark In Transit' }).click();

    // Shipment status must reach delivered before the exchange can complete.
    await supplierExchange.getByRole('button', { name: 'Mark Delivered' }).click();
    await supplierExchange.getByRole('button', { name: 'Close dialog' }).click();

    // ------------------------------------------------- receiver confirms delivery
    await buyer.getByRole('link', { name: 'Exchanges', exact: true }).click();
    const exchangeRow = buyer
      .getByRole('row')
      .filter({ has: buyer.getByRole('button', { name: 'Manage' }) })
      .first();
    await exchangeRow.getByRole('button', { name: 'Manage' }).click();
    const buyerExchange = buyer.getByRole('dialog');
    await expect(buyerExchange.getByRole('button', { name: 'Move to Delivered' })).toBeVisible();
    await buyerExchange.getByRole('button', { name: 'Move to Delivered' }).click();
    await expect(buyerExchange.getByRole('button', { name: 'Move to Completed' })).toBeVisible();
    await buyerExchange.getByRole('button', { name: 'Move to Completed' }).click();
    await expect(buyerExchange.getByText('Completed', { exact: true }).first()).toBeVisible();

    // ------------------------------------------------------------- traceability
    await buyerExchange.getByRole('button', { name: 'Open traceability' }).click();
    await expect(buyer).toHaveURL(/\/app\/traceability/);
    for (const title of [
      'Exchange requested',
      'Exchange accepted',
      'Exchange confirmed',
      'Exchange in transit',
      'Exchange delivered',
      'Exchange completed',
    ]) {
      await expect(buyer.getByText(title, { exact: true })).toBeVisible();
    }

    // ------------------------------------------------------------------- impact
    await supplier.getByRole('link', { name: 'Impact', exact: true }).click();
    await expect(supplier.getByText('10 MT').first()).toBeVisible();
    await expect(supplier.getByText('Methodology')).toBeVisible();
    await expect(supplier.getByText('Not reported', { exact: true }).first()).toBeVisible();

    await supplierContext.close();
    await buyerContext.close();
  });
});
