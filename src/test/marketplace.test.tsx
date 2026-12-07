import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui/Toast';
import { ApiError } from '@/services/http';
import type { Page, ListingRead } from '@/types/api';

vi.mock('@/services/api', () => ({
  qk: {
    categories: ['catalog', 'categories'],
    listings: (params: unknown) => ['listings', params],
    listing: (id: string) => ['listing', id],
  },
  catalogApi: { categories: vi.fn() },
  listingApi: { list: vi.fn(), get: vi.fn(), inquire: vi.fn() },
}));

vi.mock('@/hooks/useWorkspace', () => ({
  useWorkspace: () => ({
    activeOrganisation: null,
    canWrite: true,
    canManage: true,
    isOwner: false,
    role: 'member',
    organisations: [],
    me: { data: undefined },
  }),
}));

import { MarketplacePage } from '@/features/app/MarketplacePage';
import { catalogApi, listingApi } from '@/services/api';

const emptyPage: Page<ListingRead> = {
  items: [],
  page: 1,
  page_size: 10,
  total: 0,
  pages: 0,
  has_next: false,
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/app/marketplace']}>
          <MarketplacePage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.mocked(catalogApi.categories).mockResolvedValue([]);
  vi.mocked(listingApi.list).mockReset();
});

describe('MarketplacePage states', () => {
  it('shows an empty state when no listings match', async () => {
    vi.mocked(listingApi.list).mockResolvedValue(emptyPage);
    renderPage();
    expect(await screen.findByText(/No matching materials/i)).toBeInTheDocument();
  });

  it('shows a retryable server error state', async () => {
    vi.mocked(listingApi.list).mockRejectedValue(
      new ApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.')
    );
    renderPage();
    expect(await screen.findByText(/Server unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});
