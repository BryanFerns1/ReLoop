import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '@/hooks/useTheme';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { demoService } from '@/services/demoService';

describe('ReLoop Phase 05 Frontend', () => {
  it('toggles theme and persists to localStorage', () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    );

    const btn = screen.getByRole('button', { name: /switch to dark theme/i });
    fireEvent.click(btn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('reloop-theme')).toBe('dark');
  });

  it('supports Workflow A: add material draft and publish listing', async () => {
    const created = await demoService.addMaterialListing({
      organisationId: 'org-1',
      title: 'Test Foundry Slag',
      category: 'Mineral Fines',
      quantity: '10 MT',
      grade: 'Grade B',
      location: 'Udyambag',
      publishNow: false,
    });
    expect(created.status).toBe('Draft');

    const published = await demoService.publishListing(created.id);
    expect(published?.status).toBe('Active');
  });

  it('supports Workflow D & E: simulated verification and shipment traceability', async () => {
    const ver = await demoService.uploadSampleReport('assay.pdf', 'Silica Sand');
    expect(ver.extractedProperties?.length).toBeGreaterThan(0);

    const exchange = await demoService.createExchange({
      material: 'Silica Sand',
      receiverOrg: 'Kakati Precast',
      volume: '12 MT',
    });
    expect(exchange.status).toBe('Active');

    const events = await demoService.listTraceabilityEvents();
    expect(events.some((e) => e.exchangeId === exchange.id)).toBe(true);
  });
});
