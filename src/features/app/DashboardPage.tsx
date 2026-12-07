import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Boxes, Sparkles, Truck, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { SectionHeader } from '@/components/shared/SectionHeader';
import { StatCard } from '@/components/shared/StatCard';
import { DataTable } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { ErrorState } from '@/components/shared/ErrorState';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useWorkspace } from '@/hooks/useWorkspace';
import {
  impactApi,
  inquiryApi,
  listingApi,
  qk,
  requirementApi,
  traceabilityApi,
} from '@/services/api';
import { formatQuantity, relativeTime, titleCase } from '@/lib/format';

export function DashboardPage() {
  const { activeOrganisation } = useWorkspace();
  const enabled = Boolean(activeOrganisation);

  const ownListings = useQuery({
    queryKey: qk.listings({ own_only: true, page: 1, page_size: 5 }),
    queryFn: () => listingApi.list({ own_only: true, page: 1, page_size: 5 }),
    enabled,
  });

  const marketplace = useQuery({
    queryKey: qk.listings({ page: 1, page_size: 5, scope: 'market' }),
    queryFn: () => listingApi.list({ page: 1, page_size: 5 }),
    enabled,
  });

  const matches = useQuery({
    queryKey: qk.matches({ page: 1, page_size: 5 }),
    queryFn: () => requirementApi.allMatches({ page: 1, page_size: 5 }),
    enabled,
  });

  const requirements = useQuery({
    queryKey: qk.requirements({ page: 1, page_size: 50 }),
    queryFn: () => requirementApi.list({ page: 1, page_size: 50 }),
    enabled,
  });

  const inquiries = useQuery({
    queryKey: qk.inquiries({ role: 'supplier', status: 'pending', page: 1 }),
    queryFn: () => inquiryApi.list({ role: 'supplier', status: 'pending', page: 1, page_size: 5 }),
    enabled,
  });

  const impact = useQuery({
    queryKey: qk.impactSummary,
    queryFn: impactApi.summary,
    enabled,
  });

  const activity = useQuery({
    queryKey: qk.traceability({ page: 1, page_size: 6 }),
    queryFn: () => traceabilityApi.list({ page: 1, page_size: 6 }),
    enabled,
  });

  const requirementTitle = (id: string) =>
    requirements.data?.items.find((item) => item.id === id)?.title ?? `Requirement ${id.slice(0, 8)}`;

  const diverted = Object.entries(impact.data?.diverted_quantity_by_unit ?? {})
    .map(([unit, value]) => formatQuantity(String(value), unit))
    .join(' · ');

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Workspace Overview · Live data"
        title="Industrial Resource Dashboard"
        description="Active listings, compatibility matches, pending inquiries and verified exchange activity for this organisation."
        actions={
          <Link to="/app/inventory">
            <Button variant="primary" size="sm">
              + List Material
            </Button>
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Material Listings"
          value={ownListings.isPending ? '—' : String(ownListings.data?.total ?? 0)}
          delta="This organisation"
          icon={<Boxes className="h-4 w-4" />}
        />
        <StatCard
          label="Compatibility Matches"
          value={matches.isPending ? '—' : String(matches.data?.total ?? 0)}
          delta="Rule-based"
          icon={<Sparkles className="h-4 w-4" />}
        />
        <StatCard
          label="Pending Inquiries"
          value={inquiries.isPending ? '—' : String(inquiries.data?.total ?? 0)}
          delta="Awaiting your review"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <StatCard
          label="Material Diverted"
          value={impact.isPending ? '—' : diverted || 'None yet'}
          delta="Measured, completed"
          icon={<Truck className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <SectionHeader
            title="Recommended Opportunities"
            subtitle="Top ranked matches generated from your requirements"
            action={
              <Link to="/app/matches">
                <Button variant="ghost" size="sm">
                  View all
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            }
          />
          {matches.isPending ? (
            <LoadingIndicator label="Loading matches" />
          ) : matches.isError ? (
            <ErrorState error={matches.error} onRetry={() => void matches.refetch()} />
          ) : (matches.data?.items.length ?? 0) === 0 ? (
            <EmptyState
              title="No matches yet"
              description="Create a buyer requirement to rank published listings against it."
              action={
                <Link to="/app/matches">
                  <Button size="sm" variant="outline">Go to AI Matches</Button>
                </Link>
              }
            />
          ) : (
            <DataTable
              data={matches.data!.items}
              keyExtractor={(row) => row.id}
              columns={[
                {
                  key: 'requirement_id',
                  header: 'Requirement',
                  render: (row) => requirementTitle(row.requirement_id),
                },
                {
                  key: 'score',
                  header: 'Score',
                  render: (row) => (
                    <span className="font-mono-tech text-xs font-semibold text-[var(--accent)]">
                      {Number(row.score).toFixed(0)}%
                    </span>
                  ),
                },
                {
                  key: 'classification',
                  header: 'Class',
                  render: (row) => (
                    <Badge variant={row.classification === 'exact' ? 'accent' : 'outline'}>
                      {titleCase(row.classification)}
                    </Badge>
                  ),
                },
                {
                  key: 'status',
                  header: 'Review',
                  render: (row) => <Badge variant="outline">{titleCase(row.status)}</Badge>,
                },
              ]}
            />
          )}
        </div>

        <div className="space-y-4 lg:col-span-4">
          <SectionHeader title="Recent Activity" subtitle="Chain-of-custody events" />
          {activity.isPending ? (
            <LoadingIndicator label="Loading activity" />
          ) : activity.isError ? (
            <ErrorState error={activity.error} onRetry={() => void activity.refetch()} />
          ) : (activity.data?.items.length ?? 0) === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              No traceability events yet. They appear as exchanges progress.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
              {activity.data!.items.map((item) => (
                <div key={item.id} className="p-4">
                  <p className="text-sm font-medium text-[var(--text-primary)]">{item.title}</p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {item.detail ?? item.event_type}
                  </p>
                  <span className="mt-2 inline-block font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    {relativeTime(item.occurred_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4">
        <SectionHeader
          title="Marketplace Overview"
          subtitle="Recently updated listings across the network"
          action={
            <Link to="/app/marketplace">
              <Button variant="outline" size="sm">
                Open Marketplace
              </Button>
            </Link>
          }
        />
        {marketplace.isPending ? (
          <LoadingIndicator label="Loading marketplace" />
        ) : marketplace.isError ? (
          <ErrorState error={marketplace.error} onRetry={() => void marketplace.refetch()} />
        ) : (marketplace.data?.items.length ?? 0) === 0 ? (
          <EmptyState title="No published listings" description="Publish inventory to appear here." />
        ) : (
          <DataTable
            data={marketplace.data!.items}
            keyExtractor={(row) => row.id}
            columns={[
              { key: 'title', header: 'Material Stream' },
              { key: 'visibility', header: 'Visibility', render: (row) => titleCase(row.visibility) },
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
                render: (row) => relativeTime(row.updated_at),
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
