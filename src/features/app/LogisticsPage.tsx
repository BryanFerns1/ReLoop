import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { ErrorState, FormAlert } from '@/components/shared/ErrorState';
import { Pagination } from '@/components/shared/Pagination';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { useWorkspace } from '@/hooks/useWorkspace';
import { logisticsApi, qk } from '@/services/api';
import { errorMessage, formatDateTime } from '@/lib/format';

const PAGE_SIZE = 10;

export function LogisticsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { activeOrganisation } = useWorkspace();
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({
    origin_lat: activeOrganisation?.latitude ? String(activeOrganisation.latitude) : '',
    origin_lon: activeOrganisation?.longitude ? String(activeOrganisation.longitude) : '',
    destination_lat: '15.8497',
    destination_lon: '74.5076',
    origin_label: activeOrganisation?.name ?? '',
    destination_label: '',
  });
  const [error, setError] = useState('');

  const estimates = useQuery({
    queryKey: [...qk.estimates, page],
    queryFn: () => logisticsApi.estimates({ page, page_size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const consolidation = useQuery({
    queryKey: qk.consolidation,
    queryFn: logisticsApi.consolidation,
  });

  const createEstimate = useMutation({
    mutationFn: () =>
      logisticsApi.createEstimate({
        origin_lat: Number(form.origin_lat),
        origin_lon: Number(form.origin_lon),
        destination_lat: Number(form.destination_lat),
        destination_lon: Number(form.destination_lon),
        origin_label: form.origin_label || null,
        destination_label: form.destination_label || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.estimates });
      toast({ title: 'Route estimate created', variant: 'success' });
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const submitEstimate = (event: React.FormEvent) => {
    event.preventDefault();
    if (createEstimate.isPending) return;
    const values = [form.origin_lat, form.origin_lon, form.destination_lat, form.destination_lon];
    if (values.some((value) => value === '' || Number.isNaN(Number(value)))) {
      setError('All four coordinates are required and must be numeric.');
      return;
    }
    if (Math.abs(Number(form.origin_lat)) > 90 || Math.abs(Number(form.destination_lat)) > 90) {
      setError('Latitude must be between -90 and 90.');
      return;
    }
    if (Math.abs(Number(form.origin_lon)) > 180 || Math.abs(Number(form.destination_lon)) > 180) {
      setError('Longitude must be between -180 and 180.');
      return;
    }
    setError('');
    createEstimate.mutate();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Transport · Provider or approximation"
        title="Regional Logistics"
        description="Request a road-route estimate and review advisory consolidation suggestions."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-3 lg:col-span-5">
          <h2 className="font-display text-xl font-semibold">Route estimate</h2>
          <form onSubmit={submitEstimate} className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4" noValidate>
            {error && <FormAlert message={error} />}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="origin-lat" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Origin latitude</label>
                <Input id="origin-lat" inputMode="decimal" value={form.origin_lat} onChange={(event) => setForm({ ...form, origin_lat: event.target.value })} />
              </div>
              <div>
                <label htmlFor="origin-lon" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Origin longitude</label>
                <Input id="origin-lon" inputMode="decimal" value={form.origin_lon} onChange={(event) => setForm({ ...form, origin_lon: event.target.value })} />
              </div>
              <div>
                <label htmlFor="dest-lat" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Destination latitude</label>
                <Input id="dest-lat" inputMode="decimal" value={form.destination_lat} onChange={(event) => setForm({ ...form, destination_lat: event.target.value })} />
              </div>
              <div>
                <label htmlFor="dest-lon" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">Destination longitude</label>
                <Input id="dest-lon" inputMode="decimal" value={form.destination_lon} onChange={(event) => setForm({ ...form, destination_lon: event.target.value })} />
              </div>
            </div>
            <Input value={form.origin_label} onChange={(event) => setForm({ ...form, origin_label: event.target.value })} placeholder="Origin label (optional)" aria-label="Origin label" />
            <Input value={form.destination_label} onChange={(event) => setForm({ ...form, destination_label: event.target.value })} placeholder="Destination label (optional)" aria-label="Destination label" />
            <Button type="submit" variant="primary" size="sm" disabled={createEstimate.isPending}>
              {createEstimate.isPending ? 'Estimating…' : 'Estimate route'}
            </Button>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Without a configured routing provider the API returns a straight-line approximation labelled
              as such. It is not a routing, capacity or compliance assessment.
            </p>
          </form>

          <h2 className="pt-2 font-display text-xl font-semibold">Consolidation suggestions</h2>
          {consolidation.isPending ? (
            <LoadingIndicator label="Loading suggestions" />
          ) : consolidation.isError ? (
            <ErrorState error={consolidation.error} onRetry={() => void consolidation.refetch()} />
          ) : (consolidation.data?.length ?? 0) === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              No open shipments share a destination, so there is nothing to consolidate.
            </p>
          ) : (
            consolidation.data!.map((suggestion) => (
              <div key={suggestion.destination_label} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-xs">
                <p className="font-medium text-[var(--text-primary)]">{suggestion.destination_label}</p>
                <p className="mt-1 text-[var(--text-secondary)]">{suggestion.reason}</p>
                <p className="mt-2 text-[var(--text-secondary)]">{suggestion.shipment_ids.length} shipments · ids {suggestion.shipment_ids.map((id) => id.slice(0, 8)).join(', ')}</p>
                <p className="mt-2 rounded-md bg-[var(--surface-tertiary)] p-2">{suggestion.disclaimer}</p>
              </div>
            ))
          )}
        </section>

        <section className="space-y-3 lg:col-span-7">
          <h2 className="font-display text-xl font-semibold">Recent estimates</h2>
          {estimates.isPending ? (
            <LoadingIndicator label="Loading estimates" />
          ) : estimates.isError ? (
            <ErrorState error={estimates.error} onRetry={() => void estimates.refetch()} />
          ) : (estimates.data?.items.length ?? 0) === 0 ? (
            <EmptyState icon={<Truck className="h-8 w-8" />} title="No route estimates" description="Create an estimate to compare a supplier and receiver location." />
          ) : (
            <>
              <DataTable
                data={estimates.data!.items}
                keyExtractor={(row) => row.id}
                columns={[
                  {
                    key: 'route',
                    header: 'Route',
                    render: (row) => `${row.origin_label ?? 'Origin'} → ${row.destination_label ?? 'Destination'}`,
                  },
                  {
                    key: 'distance_km',
                    header: 'Distance',
                    render: (row) => (row.distance_km === null ? 'Not computed' : `${row.distance_km.toFixed(1)} km`),
                  },
                  {
                    key: 'provider',
                    header: 'Source',
                    render: (row) => (
                      <Badge variant={row.approximate ? 'warm' : 'accent'}>
                        {row.approximate ? 'Approximation' : row.provider}
                      </Badge>
                    ),
                  },
                  {
                    key: 'created_at',
                    header: 'Created',
                    render: (row) => formatDateTime(row.created_at),
                  },
                ]}
              />
              <Pagination
                page={estimates.data!.page}
                pages={estimates.data!.pages}
                total={estimates.data!.total}
                hasNext={estimates.data!.has_next}
                onPageChange={setPage}
                itemLabel="estimates"
              />
              {estimates.data!.items.some((row) => row.note) && (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {estimates.data!.items.find((row) => row.note)?.note}
                </p>
              )}
            </>
          )}

          <p className="text-[11px] text-[var(--text-secondary)]">
            Shipments and their status live on the Exchanges page. This panel never marks a delivery as
            confirmed.
          </p>
        </section>
      </div>
    </div>
  );
}
