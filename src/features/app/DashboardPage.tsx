import { Link } from 'react-router-dom';
import { ArrowUpRight, Boxes, Sparkles, Truck, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { SectionHeader } from '@/components/shared/SectionHeader';
import { StatCard } from '@/components/shared/StatCard';
import { DataTable } from '@/components/shared/DataTable';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SAMPLE_ACTIVITY, SAMPLE_LISTINGS, SAMPLE_MATCHES } from '@/services/sampleData';

export function DashboardPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Workspace Overview · Sample Data"
        title="Industrial Resource Dashboard"
        description="Monitor active material listings, AI compatibility matches, pending inquiries, and regional exchange activity."
        actions={
          <Link to="/app/inventory">
            <Button variant="primary" size="sm">
              + List Material
            </Button>
          </Link>
        }
      />

      {/* Primary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Material Listings"
          value="12"
          delta="Sample"
          icon={<Boxes className="h-4 w-4" />}
        />
        <StatCard
          label="Potential Matches"
          value="8"
          delta="94% avg"
          icon={<Sparkles className="h-4 w-4" />}
        />
        <StatCard
          label="Pending Inquiries"
          value="3"
          delta="2 active"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <StatCard
          label="Material Exchanged"
          value="64.5 MT"
          delta="Sample YTD"
          icon={<Truck className="h-4 w-4" />}
        />
      </div>

      {/* Recommended Opportunities + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-4">
          <SectionHeader
            title="Recommended Opportunities"
            subtitle="Top regional compatibility matches (sample data)"
            action={
              <Link to="/app/matches">
                <Button variant="ghost" size="sm">
                  View all
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            }
          />
          <DataTable
            data={SAMPLE_MATCHES}
            keyExtractor={(row) => row.id}
            columns={[
              { key: 'material', header: 'Material' },
              { key: 'targetIndustry', header: 'Receiving Industry' },
              {
                key: 'compatibilityScore',
                header: 'Score',
                render: (row) => (
                  <span className="font-mono-tech text-xs font-semibold text-[var(--accent)]">
                    {row.compatibilityScore}%
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (row) => (
                  <Badge variant={row.status === 'Recommended' ? 'accent' : 'outline'}>
                    {row.status}
                  </Badge>
                ),
              },
            ]}
          />
        </div>

        <div className="lg:col-span-4 space-y-4">
          <SectionHeader title="Recent Activity" subtitle="Latest workspace events" />
          <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {SAMPLE_ACTIVITY.map((item) => (
              <div key={item.id} className="p-4">
                <p className="text-sm font-medium text-[var(--text-primary)]">{item.action}</p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{item.subject}</p>
                <span className="mt-2 inline-block font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  {item.timestamp}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Marketplace Overview & Impact Metrics */}
      <div className="space-y-4">
        <SectionHeader
          title="Marketplace Overview"
          subtitle="Current regional listings in Belagavi (sample data)"
          action={
            <Link to="/app/marketplace">
              <Button variant="outline" size="sm">
                Open Marketplace
              </Button>
            </Link>
          }
        />
        <DataTable
          data={SAMPLE_LISTINGS}
          keyExtractor={(row) => row.id}
          columns={[
            { key: 'id', header: 'ID' },
            { key: 'title', header: 'Material Stream' },
            { key: 'category', header: 'Category' },
            { key: 'quantity', header: 'Volume' },
            { key: 'location', header: 'Location' },
            {
              key: 'status',
              header: 'Status',
              render: (row) => (
                <Badge variant={row.status === 'Active' ? 'accent' : 'outline'}>
                  {row.status}
                </Badge>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
