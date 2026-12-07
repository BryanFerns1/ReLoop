import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatCard } from '@/components/shared/StatCard';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { ErrorState, FormAlert } from '@/components/shared/ErrorState';
import { Pagination } from '@/components/shared/Pagination';
import { Badge } from '@/components/ui/Badge';
import { impactApi, qk } from '@/services/api';
import { formatDateTime, formatQuantity, titleCase } from '@/lib/format';

const PAGE_SIZE = 10;

export function ImpactPage() {
  const [page, setPage] = useState(1);

  const summary = useQuery({
    queryKey: qk.impactSummary,
    queryFn: impactApi.summary,
  });
  const records = useQuery({
    queryKey: qk.impactRecords({ page }),
    queryFn: () => impactApi.records({ page, page_size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const divertedEntries = Object.entries(summary.data?.diverted_quantity_by_unit ?? {});
  const methodology = (summary.data?.methodology ?? {}) as Record<string, unknown>;
  const estimates = (summary.data?.estimates ?? {}) as Record<string, unknown>;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Metrics · Measured and estimated"
        title="Circularity Impact"
        description="Diverted material is measured from completed exchanges. Estimates appear only with a sourced factor."
      />

      {summary.isPending ? (
        <LoadingIndicator label="Loading impact summary" />
      ) : summary.isError ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Diverted volume (measured)"
              value={
                divertedEntries.length === 0
                  ? 'None yet'
                  : divertedEntries.map(([unit, value]) => formatQuantity(String(value), unit)).join(' · ')
              }
              delta="Completed exchanges"
            />
            <StatCard
              label="CO₂e avoided"
              value={
                summary.data?.co2e_available
                  ? `${Number(summary.data.co2e_avoided_kg ?? 0).toLocaleString('en-IN')} kg`
                  : 'Not reported'
              }
              delta={summary.data?.co2e_available ? 'Sourced factor applied' : 'No sourced factor'}
            />
            <StatCard label="Completed exchanges" value={String(summary.data?.completed_exchanges ?? 0)} />
            <StatCard label="Active listings" value={String(summary.data?.verified_listings ?? 0)} />
          </div>

          {!summary.data?.co2e_available && (
            <FormAlert
              tone="warning"
              message={
                (estimates.disclosure as string) ??
                'CO₂e is not reported because no emission factor with a source covers these materials. The platform does not invent one.'
              }
            />
          )}

          <section className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 className="font-display text-lg font-semibold">Methodology</h2>
            <dl className="grid gap-3 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-medium text-[var(--text-secondary)]">Version</dt>
                <dd>{summary.data?.methodology_version ?? 'No impact records yet'}</dd>
              </div>
              <div>
                <dt className="font-medium text-[var(--text-secondary)]">Functional unit</dt>
                <dd>{String(methodology.functional_unit ?? '—')}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-medium text-[var(--text-secondary)]">Boundary</dt>
                <dd>{String(methodology.boundary ?? '—')}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-medium text-[var(--text-secondary)]">Baseline</dt>
                <dd>{String(methodology.baseline ?? '—')}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-medium text-[var(--text-secondary)]">Exclusions</dt>
                <dd>
                  {Array.isArray(methodology.exclusions)
                    ? (methodology.exclusions as string[]).join(' · ')
                    : '—'}
                </dd>
              </div>
            </dl>
            <p className="text-[11px] text-[var(--text-secondary)]">
              These figures are not a verified carbon credit, compliance statement or certification.
            </p>
          </section>
        </>
      )}

      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold">Impact records</h2>
        {records.isPending ? (
          <LoadingIndicator label="Loading impact records" />
        ) : records.isError ? (
          <ErrorState error={records.error} onRetry={() => void records.refetch()} />
        ) : (records.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            icon={<BarChart3 className="h-8 w-8" />}
            title="No impact records"
            description="A record is created when an exchange completes. Until then there is nothing to measure."
          />
        ) : (
          <>
            <DataTable
              data={records.data!.items}
              keyExtractor={(row) => row.id}
              columns={[
                {
                  key: 'diverted_quantity',
                  header: 'Diverted',
                  render: (row) => formatQuantity(row.diverted_quantity, row.unit_code),
                },
                {
                  key: 'co2e_avoided_kg',
                  header: 'CO₂e avoided',
                  render: (row) =>
                    row.co2e_avoided_kg === null
                      ? <Badge variant="outline">Not reported</Badge>
                      : `${Number(row.co2e_avoided_kg).toLocaleString('en-IN')} kg`,
                },
                {
                  key: 'quality',
                  header: 'Quality',
                  render: (row) => (
                    <Badge variant="outline">
                      {titleCase(String((row.assumptions ?? {}).quality ?? 'measured'))}
                    </Badge>
                  ),
                },
                {
                  key: 'methodology_version',
                  header: 'Method',
                  render: (row) => row.methodology_version,
                },
                {
                  key: 'computed_at',
                  header: 'Computed',
                  render: (row) => formatDateTime(row.computed_at),
                },
              ]}
            />
            <Pagination
              page={records.data!.page}
              pages={records.data!.pages}
              total={records.data!.total}
              hasNext={records.data!.has_next}
              onPageChange={setPage}
              itemLabel="records"
            />
          </>
        )}
      </section>
    </div>
  );
}
