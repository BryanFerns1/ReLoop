import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Search } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { ErrorState, FormAlert } from '@/components/shared/ErrorState';
import { Pagination } from '@/components/shared/Pagination';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { Dialog, DialogContent } from '@/components/ui/Dialog';
import { useToast } from '@/components/ui/Toast';
import { useWorkspace } from '@/hooks/useWorkspace';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { catalogApi, listingApi, qk } from '@/services/api';
import { ApiError, isApiError } from '@/services/http';
import { errorMessage, formatQuantity, titleCase, unitLabel } from '@/lib/format';

const PAGE_SIZE = 10;

export function MarketplacePage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { activeOrganisation, canWrite } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const savedListingIds = useWorkspaceStore((state) => state.savedListingIds);
  const toggleSavedListing = useWorkspaceStore((state) => state.toggleSavedListing);

  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [category, setCategory] = useState(searchParams.get('category') ?? 'ALL');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('');
  const [message, setMessage] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [inquiryError, setInquiryError] = useState('');
  const idempotencyKey = useRef<string>('');

  const debouncedSearch = useDebouncedValue(search.trim());
  const categoryCode = category === 'ALL' ? undefined : category;

  useEffect(() => {
    setPage(1);
    const next = new URLSearchParams();
    if (search.trim()) next.set('q', search.trim());
    if (category !== 'ALL') next.set('category', category);
    setSearchParams(next, { replace: true });
  }, [debouncedSearch, category, search, setSearchParams]);

  const categories = useQuery({
    queryKey: qk.categories,
    queryFn: catalogApi.categories,
    staleTime: 5 * 60_000,
  });

  const listings = useQuery({
    queryKey: qk.listings({ page, q: debouncedSearch, category: categoryCode }),
    queryFn: () =>
      listingApi.list({ page, page_size: PAGE_SIZE, q: debouncedSearch || undefined, category: categoryCode }),
    placeholderData: keepPreviousData,
  });

  const detail = useQuery({
    queryKey: qk.listing(selectedId ?? 'none'),
    queryFn: () => listingApi.get(selectedId!),
    enabled: Boolean(selectedId),
  });

  const categoryName = (categoryId: string) =>
    categories.data?.find((item) => item.id === categoryId)?.name ?? 'Uncategorised';

  const openListing = (listingId: string) => {
    idempotencyKey.current = crypto.randomUUID();
    setSelectedId(listingId);
    setQuantity('');
    setMessage('');
    setFormErrors({});
    setInquiryError('');
  };

  const inquiry = useMutation({
    mutationFn: async () => {
      if (!selectedId || !detail.data) throw new Error('Listing is not loaded.');
      return listingApi.inquire(
        selectedId,
        {
          requested_quantity: quantity,
          unit_code: detail.data.unit_code ?? undefined,
          message: message.trim(),
        },
        idempotencyKey.current
      );
    },
    onSuccess: () => {
      toast({
        title: 'Inquiry submitted',
        description: 'The supplier can now review your request.',
        variant: 'success',
      });
      void queryClient.invalidateQueries({ queryKey: ['inquiries'] });
      setSelectedId(null);
    },
    onError: (caught) => {
      setFormErrors(isApiError(caught) && caught.code === 'VALIDATION_ERROR' ? caught.fieldErrors : {});
      setInquiryError(inquiryErrorMessage(caught));
    },
  });

  const submitInquiry = (event: React.FormEvent) => {
    event.preventDefault();
    if (inquiry.isPending) return;
    const errors: Record<string, string> = {};
    const numeric = Number(quantity);
    if (!quantity || Number.isNaN(numeric) || numeric <= 0) {
      errors.requested_quantity = 'Enter a quantity greater than zero.';
    }
    if (message.trim().length < 8) errors.message = 'Provide at least 8 characters of context.';
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setInquiryError('');
    inquiry.mutate();
  };

  const rows = listings.data?.items ?? [];
  const isOwnListing = detail.data && activeOrganisation && detail.data.organisation_id === activeOrganisation.id;
  const available = detail.data?.quantity_available;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketplace · Live data"
        title="Industrial Material Marketplace"
        description="Browse, filter, save, and inquire on secondary materials shared across the network."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--text-secondary)]" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter by material title..."
            className="pl-9"
            aria-label="Search listings"
          />
        </div>
        <div className="w-full sm:w-56">
          <Select
            value={category}
            onValueChange={setCategory}
            options={[
              { value: 'ALL', label: 'All Categories' },
              ...(categories.data ?? []).map((item) => ({ value: item.code, label: item.name })),
            ]}
          />
        </div>
      </div>

      {listings.isPending ? (
        <LoadingIndicator label="Loading marketplace" />
      ) : listings.isError ? (
        <ErrorState error={listings.error} onRetry={() => void listings.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No matching materials"
          description="Try clearing your search, or publish a listing from My Inventory."
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearch('');
                setCategory('ALL');
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          <DataTable
            data={rows}
            keyExtractor={(row) => row.id}
            columns={[
              { key: 'title', header: 'Material' },
              {
                key: 'category_id',
                header: 'Category',
                render: (row) => categoryName(row.category_id),
              },
              {
                key: 'status',
                header: 'Status',
                render: (row) => (
                  <Badge variant={row.status === 'active' ? 'accent' : 'outline'}>
                    {titleCase(row.status)}
                  </Badge>
                ),
              },
              {
                key: 'updated_at',
                header: 'Updated',
                render: (row) => new Date(row.updated_at).toLocaleDateString('en-IN'),
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (row) => {
                  const isSaved = savedListingIds.includes(row.id);
                  return (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => openListing(row.id)}>
                        Inspect
                      </Button>
                      <Button
                        size="sm"
                        variant={isSaved ? 'primary' : 'ghost'}
                        onClick={() => toggleSavedListing(row.id)}
                        aria-pressed={isSaved}
                      >
                        <Bookmark className="h-3.5 w-3.5" />
                        {isSaved ? 'Saved' : 'Save'}
                      </Button>
                    </div>
                  );
                },
              },
            ]}
          />
          <Pagination
            page={listings.data!.page}
            pages={listings.data!.pages}
            total={listings.data!.total}
            hasNext={listings.data!.has_next}
            onPageChange={setPage}
            itemLabel="listings"
          />
        </div>
      )}

      <Dialog open={Boolean(selectedId)} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent
          title={detail.data?.title ?? 'Material Listing'}
          description={
            detail.data
              ? [categoryName(detail.data.category_id), formatQuantity(available, detail.data.unit_code), detail.data.location_text]
                  .filter(Boolean)
                  .join(' · ')
              : 'Loading listing…'
          }
        >
          {detail.isPending ? (
            <LoadingIndicator label="Loading listing" />
          ) : detail.isError ? (
            <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
          ) : (
            detail.data && (
              <div className="space-y-4">
                <div className="space-y-1 rounded-md bg-[var(--surface-tertiary)] p-3 text-xs text-[var(--text-secondary)]">
                  <p>
                    Grade:{' '}
                    <strong className="text-[var(--text-primary)]">{detail.data.grade ?? 'Not declared'}</strong>
                  </p>
                  <p>
                    Available:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {formatQuantity(detail.data.quantity_available, detail.data.unit_code)}
                    </strong>{' '}
                    of {formatQuantity(detail.data.quantity, detail.data.unit_code)}
                  </p>
                  <p>Visibility: {titleCase(detail.data.visibility)}</p>
                </div>

                {Object.keys(detail.data.properties ?? {}).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(detail.data.properties ?? {}).map(([key, value]) => (
                      <Badge key={key} variant="outline">
                        {key}: {String(value)}
                      </Badge>
                    ))}
                  </div>
                )}

                {isOwnListing ? (
                  <FormAlert tone="info" message="This is your organisation's listing. Inquiries are raised by other organisations." />
                ) : !canWrite ? (
                  <FormAlert tone="warning" message="Your role is read-only, so you cannot submit inquiries." />
                ) : (
                  <form onSubmit={submitInquiry} className="space-y-3.5" noValidate>
                    {inquiryError && <FormAlert message={inquiryError} />}
                    <div>
                      <label htmlFor="inquiry-quantity" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        Requested Volume ({unitLabel(detail.data.unit_code)})
                      </label>
                      <Input
                        id="inquiry-quantity"
                        inputMode="decimal"
                        value={quantity}
                        onChange={(event) => setQuantity(event.target.value)}
                        error={formErrors.requested_quantity}
                        placeholder={available ? `Up to ${formatQuantity(available)}` : 'e.g. 15'}
                      />
                    </div>
                    <div>
                      <label htmlFor="inquiry-message" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        Application / Inquiry Note
                      </label>
                      <Textarea
                        id="inquiry-message"
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        error={formErrors.message}
                        placeholder="Describe the intended reuse and any specification questions."
                      />
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Requesting as {activeOrganisation?.name ?? 'your organisation'}.
                    </p>
                    <div className="flex justify-end gap-2 pt-2">
                      <Button variant="ghost" onClick={() => setSelectedId(null)}>
                        Cancel
                      </Button>
                      <Button type="submit" variant="primary" disabled={inquiry.isPending}>
                        {inquiry.isPending ? 'Submitting…' : 'Submit Inquiry'}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function inquiryErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'INSUFFICIENT_QUANTITY') {
      const available = error.context.available;
      const unit = error.context.unit;
      return `Requested quantity exceeds what is available${
        available ? ` (${formatQuantity(String(available), typeof unit === 'string' ? unit : null)})` : ''
      }.`;
    }
    if (error.code === 'OWN_LISTING') return 'You cannot inquire about your own listing.';
    if (error.code === 'DUPLICATE_INQUIRY') {
      return 'An open inquiry for this listing already exists. Check Exchanges to follow it up.';
    }
    if (error.code === 'LISTING_NOT_ACCEPTING') {
      return 'This listing is no longer accepting inquiries.';
    }
    if (error.code === 'UNIT_MISMATCH') return 'The requested unit must match the listing unit.';
  }
  return errorMessage(error);
}
