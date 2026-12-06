import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Bookmark,
  Bot,
  CheckCircle2,
  Compass,
  FileUp,
  GitBranch,
  Search,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { DataTable } from '@/components/shared/DataTable';
import { StatCard } from '@/components/shared/StatCard';
import { EmptyState } from '@/components/shared/EmptyState';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/Dialog';
import { useToast } from '@/components/ui/Toast';
import { demoService } from '@/services/demoService';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import type { Match, MaterialListing, ShipmentState } from '@/types/platform';

/* ---------------- WORKFLOW B: MARKETPLACE ---------------- */
const inquirySchema = z.object({
  buyerOrg: z.string().min(2, 'Organisation name is required'),
  requestedVolume: z.string().min(1, 'Requested volume is required'),
  message: z.string().min(8, 'Provide at least 8 characters of context'),
});
type InquiryFormValues = z.infer<typeof inquirySchema>;

export function MarketplacePage() {
  const { toast } = useToast();
  const savedListingIds = useWorkspaceStore((s) => s.savedListingIds);
  const toggleSavedListing = useWorkspaceStore((s) => s.toggleSavedListing);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [selected, setSelected] = useState<MaterialListing | null>(null);

  const { data: listings = [], isLoading } = useQuery({
    queryKey: ['marketplace'],
    queryFn: () => demoService.listMarketplace(),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<InquiryFormValues>({
    resolver: zodResolver(inquirySchema),
  });

  const filtered = useMemo(() => {
    return listings.filter((item) => {
      const matchesSearch =
        item.title.toLowerCase().includes(search.toLowerCase()) ||
        item.location.toLowerCase().includes(search.toLowerCase());
      const matchesCat = category === 'ALL' || item.category === category;
      return matchesSearch && matchesCat;
    });
  }, [listings, search, category]);

  const onInquirySubmit = async (values: InquiryFormValues) => {
    if (!selected) return;
    await demoService.submitInquiry({
      listingId: selected.id,
      listingTitle: selected.title,
      ...values,
    });
    toast({
      title: 'Inquiry submitted (Demo)',
      description: `Request for ${selected.title} recorded.`,
      variant: 'success',
    });
    reset();
    setSelected(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketplace · Sample Data"
        title="Industrial Material Marketplace"
        description="Browse, filter, save, and inquire on verified secondary materials across Belagavi."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--text-secondary)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by material or location..."
            className="pl-9"
          />
        </div>
        <div className="w-full sm:w-56">
          <Select
            value={category}
            onValueChange={setCategory}
            options={[
              { value: 'ALL', label: 'All Categories' },
              { value: 'Mineral Fines', label: 'Mineral Fines' },
              { value: 'Non-Ferrous Metal', label: 'Non-Ferrous Metal' },
              { value: 'Polymers', label: 'Polymers' },
            ]}
          />
        </div>
      </div>

      {isLoading ? (
        <LoadingIndicator label="Loading marketplace" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching materials"
          description="Try clearing your search or selecting another category."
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
        <DataTable
          data={filtered}
          keyExtractor={(r) => r.id}
          columns={[
            { key: 'id', header: 'ID' },
            { key: 'title', header: 'Material' },
            { key: 'category', header: 'Category' },
            { key: 'quantity', header: 'Volume' },
            { key: 'location', header: 'Location' },
            {
              key: 'actions',
              header: 'Actions',
              render: (row) => {
                const isSaved = savedListingIds.includes(row.id);
                return (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => setSelected(row)}>
                      Inspect
                    </Button>
                    <Button
                      size="sm"
                      variant={isSaved ? 'primary' : 'ghost'}
                      onClick={() => toggleSavedListing(row.id)}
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
      )}

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent
          title={selected?.title ?? 'Material Listing'}
          description={selected ? `${selected.category} · ${selected.quantity} · ${selected.location}` : ''}
        >
          {selected && (
            <form onSubmit={handleSubmit(onInquirySubmit)} className="space-y-3.5">
              <div className="rounded-md bg-[var(--surface-tertiary)] p-3 text-xs text-[var(--text-secondary)]">
                Grade: <strong className="text-[var(--text-primary)]">{selected.grade}</strong>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Your Organisation
                </label>
                <Input {...register('buyerOrg')} error={errors.buyerOrg?.message} placeholder="e.g. Kakati Precast" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Requested Volume
                </label>
                <Input {...register('requestedVolume')} error={errors.requestedVolume?.message} placeholder="e.g. 15 MT" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Application / Inquiry Note
                </label>
                <Textarea {...register('message')} error={errors.message?.message} placeholder="Describe intended reuse..." />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={() => setSelected(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={isSubmitting}>
                  Submit Inquiry
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ---------------- WORKFLOW A: INVENTORY ---------------- */
const listingSchema = z.object({
  title: z.string().min(3, 'Material title must be at least 3 characters'),
  category: z.string().min(2, 'Category is required'),
  quantity: z.string().min(1, 'Volume is required'),
  grade: z.string().min(2, 'Grade specification is required'),
  location: z.string().min(3, 'Location is required'),
});
type ListingFormValues = z.infer<typeof listingSchema>;

export function InventoryPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const activeOrgId = useWorkspaceStore((s) => s.activeOrgId);
  const [openAdd, setOpenAdd] = useState(false);

  const { data: listings = [] } = useQuery({
    queryKey: ['inventory'],
    queryFn: () => demoService.listInventory(),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ListingFormValues>({
    resolver: zodResolver(listingSchema),
    defaultValues: {
      category: 'Mineral Fines',
      location: 'Udyambag, Belagavi',
    },
  });

  const createMutation = useMutation({
    mutationFn: (values: ListingFormValues) =>
      demoService.addMaterialListing({
        organisationId: activeOrgId,
        ...values,
        publishNow: false,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['marketplace'] });
      toast({ title: 'Material added as Draft', variant: 'success' });
      reset();
      setOpenAdd(false);
    },
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => demoService.publishListing(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inventory'] });
      qc.invalidateQueries({ queryKey: ['marketplace'] });
      toast({ title: 'Listing published to Marketplace', variant: 'success' });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Inventory · Sample Data"
        title="My Facility Inventory"
        description="Add residual materials, save drafts, and publish verified listings."
        actions={
          <Dialog open={openAdd} onOpenChange={setOpenAdd}>
            <DialogTrigger asChild>
              <Button variant="primary" size="sm">+ Add Material</Button>
            </DialogTrigger>
            <DialogContent title="Add Material Stream" description="Create a new material listing (Demo).">
              <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="space-y-3">
                {isDirty && (
                  <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--accent)]">
                    Unsaved changes
                  </p>
                )}
                <Input {...register('title')} error={errors.title?.message} placeholder="Material title" />
                <Input {...register('category')} error={errors.category?.message} placeholder="Category" />
                <Input {...register('quantity')} error={errors.quantity?.message} placeholder="Quantity (e.g. 20 MT)" />
                <Input {...register('grade')} error={errors.grade?.message} placeholder="Grade / Specs" />
                <Input {...register('location')} error={errors.location?.message} placeholder="Location" />
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="ghost" onClick={() => setOpenAdd(false)}>Cancel</Button>
                  <Button type="submit" variant="primary">Save Draft</Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      <DataTable
        data={listings}
        keyExtractor={(r) => r.id}
        columns={[
          { key: 'id', header: 'ID' },
          { key: 'title', header: 'Material' },
          { key: 'quantity', header: 'Volume' },
          {
            key: 'status',
            header: 'Status',
            render: (r) => <Badge variant={r.status === 'Active' ? 'accent' : 'outline'}>{r.status}</Badge>,
          },
          {
            key: 'action',
            header: 'Action',
            render: (r) =>
              r.status === 'Draft' ? (
                <Button size="sm" variant="primary" onClick={() => publishMutation.mutate(r.id)}>
                  Publish
                </Button>
              ) : (
                <span className="text-xs text-[var(--text-secondary)]">Published</span>
              ),
          },
        ]}
      />
    </div>
  );
}

/* ---------------- WORKFLOW C: AI MATCHES ---------------- */
export function MatchesPage() {
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const { data: matches = [] } = useQuery({
    queryKey: ['matches'],
    queryFn: () => demoService.listMatches(),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence · Sample Data"
        title="AI Compatibility Matches"
        description="Inspect property-to-specification alignment and missing evidence."
      />
      <DataTable
        data={matches}
        keyExtractor={(r) => r.id}
        columns={[
          { key: 'material', header: 'Material' },
          { key: 'targetIndustry', header: 'Target Industry' },
          { key: 'compatibilityScore', header: 'Score (%)' },
          {
            key: 'inspect',
            header: 'Compatibility',
            render: (r) => (
              <Button size="sm" variant="outline" onClick={() => setSelectedMatch(r)}>
                Compare Properties
              </Button>
            ),
          },
        ]}
      />

      <Dialog open={!!selectedMatch} onOpenChange={(o) => !o && setSelectedMatch(null)}>
        <DialogContent
          title={selectedMatch?.material ?? 'Compatibility'}
          description={selectedMatch ? `Target: ${selectedMatch.targetIndustry} (${selectedMatch.compatibilityScore}%)` : ''}
        >
          {selectedMatch && (
            <div className="space-y-4">
              <div className="space-y-2">
                {selectedMatch.propertyComparison.map((p) => (
                  <div
                    key={p.property}
                    className="flex items-center justify-between rounded-md border border-[var(--border)] px-3 py-2 text-xs"
                  >
                    <span className="font-medium">{p.property}</span>
                    <span className="text-[var(--text-secondary)]">
                      {p.source} vs {p.target}
                    </span>
                    {p.aligned ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--status-success)]" />
                    ) : (
                      <XCircle className="h-4 w-4 text-[var(--status-warning)]" />
                    )}
                  </div>
                ))}
              </div>
              <div className="rounded-md bg-[var(--surface-tertiary)] p-3 text-xs">
                <p className="font-medium text-[var(--text-primary)]">Missing Evidence</p>
                <ul className="mt-1 list-disc pl-4 text-[var(--text-secondary)]">
                  {selectedMatch.missingEvidence.map((ev) => (
                    <li key={ev}>{ev}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ---------------- WORKFLOW D: VERIFICATION ---------------- */
export function VerificationPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [materialName, setMaterialName] = useState('Foundry Silica Sand (Reclaimed)');

  const { data: verifications = [] } = useQuery({
    queryKey: ['verifications'],
    queryFn: () => demoService.listVerifications(),
  });

  const uploadMutation = useMutation({
    mutationFn: (fileName: string) => demoService.uploadSampleReport(fileName, materialName),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['verifications'] });
      toast({ title: 'Simulated extraction complete', variant: 'success' });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'Confirmed' | 'Rejected' }) =>
      demoService.updateVerificationStatus(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['verifications'] });
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadMutation.mutate(file.name);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assay & QA · Sample Data"
        title="Material Verification"
        description="Upload a sample lab report to review simulated property extraction."
      />

      <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-medium text-[var(--text-primary)]">Upload Sample Assay Report</p>
          <p className="text-xs text-[var(--text-secondary)]">Simulated extraction for demo verification</p>
        </div>
        <div className="flex items-center gap-3">
          <Input
            value={materialName}
            onChange={(e) => setMaterialName(e.target.value)}
            className="w-56 h-9 text-xs"
          />
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-[var(--btn-primary-bg)] px-3 py-2 text-xs font-medium text-[var(--btn-primary-fg)] hover:bg-[var(--btn-primary-hover)]">
            <FileUp className="h-4 w-4" />
            <span>Select File</span>
            <input type="file" className="hidden" onChange={handleFileChange} />
          </label>
        </div>
      </div>

      <DataTable
        data={verifications}
        keyExtractor={(r) => r.id}
        columns={[
          { key: 'batchCode', header: 'Batch' },
          { key: 'material', header: 'Material' },
          {
            key: 'extractedProperties',
            header: 'Simulated Extraction',
            render: (r) =>
              r.extractedProperties
                ? r.extractedProperties.map((p) => `${p.key}: ${p.value}`).join(' · ')
                : '—',
          },
          {
            key: 'labStatus',
            header: 'Status',
            render: (r) => <Badge variant={r.labStatus === 'Confirmed' || r.labStatus === 'Verified' ? 'accent' : 'outline'}>{r.labStatus}</Badge>,
          },
          {
            key: 'review',
            header: 'Review',
            render: (r) => (
              <div className="flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => statusMutation.mutate({ id: r.id, status: 'Confirmed' })}>
                  Confirm
                </Button>
                <Button size="sm" variant="ghost" onClick={() => statusMutation.mutate({ id: r.id, status: 'Rejected' })}>
                  Reject
                </Button>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

/* ---------------- WORKFLOW E: LOGISTICS & TRACEABILITY ---------------- */
export function LogisticsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data: shipments = [] } = useQuery({
    queryKey: ['shipments'],
    queryFn: () => demoService.listShipments(),
  });

  const createExchangeMutation = useMutation({
    mutationFn: () =>
      demoService.createExchange({
        material: 'Foundry Silica Sand',
        receiverOrg: 'Kakati Precast Systems (Sample)',
        volume: '10 MT',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shipments'] });
      qc.invalidateQueries({ queryKey: ['traceability'] });
      toast({ title: 'Sample exchange & shipment created', variant: 'success' });
    },
  });

  const updateStateMutation = useMutation({
    mutationFn: ({ id, state }: { id: string; state: ShipmentState }) =>
      demoService.updateShipmentState(id, state),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['shipments'] });
      qc.invalidateQueries({ queryKey: ['traceability'] });
      toast({ title: 'Shipment state updated', variant: 'success' });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Transport · Sample Data"
        title="Regional Logistics"
        description="Create sample exchanges and update shipment states."
        actions={
          <Button variant="primary" size="sm" onClick={() => createExchangeMutation.mutate()}>
            + Create Sample Exchange
          </Button>
        }
      />
      <DataTable
        data={shipments}
        keyExtractor={(r) => r.id}
        columns={[
          { key: 'id', header: 'Shipment' },
          { key: 'route', header: 'Route' },
          { key: 'material', header: 'Cargo' },
          {
            key: 'state',
            header: 'State',
            render: (r) => <Badge variant={r.state === 'Delivered' ? 'accent' : 'outline'}>{r.state}</Badge>,
          },
          {
            key: 'update',
            header: 'Update Status',
            render: (r) => (
              <Select
                value={r.state}
                onValueChange={(v) => updateStateMutation.mutate({ id: r.id, state: v as ShipmentState })}
                options={[
                  { value: 'Scheduled', label: 'Scheduled' },
                  { value: 'In Transit', label: 'In Transit' },
                  { value: 'Delivered', label: 'Delivered' },
                ]}
                className="h-8 w-36 text-xs"
              />
            ),
          },
        ]}
      />
    </div>
  );
}

export function TraceabilityPage() {
  const { data: events = [] } = useQuery({
    queryKey: ['traceability'],
    queryFn: () => demoService.listTraceabilityEvents(),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Chain of Custody · Sample Data"
        title="Material Traceability"
        description="Live timeline of exchange and shipment events."
      />
      {events.length === 0 ? (
        <EmptyState
          icon={<GitBranch className="h-8 w-8" />}
          title="No traceability events"
          description="Create an exchange in Logistics to record chain-of-custody events."
        />
      ) : (
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          {events.map((ev) => (
            <div key={ev.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">{ev.title}</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  {ev.actor} · {ev.detail}
                </p>
              </div>
              <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">{ev.timestamp}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AlternativesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Discovery"
        title="Alternative Reuse Discovery"
        description="Explore cross-industry substitution pathways for hard-to-place residual streams."
      />
      <EmptyState
        icon={<Compass className="h-8 w-8" />}
        title="Select a material stream to explore alternatives"
        description="Choose an active inventory item to run cross-sector reuse discovery."
      />
    </div>
  );
}

export function ImpactPage() {
  const { data: records = [] } = useQuery({
    queryKey: ['impact'],
    queryFn: () => demoService.listImpactRecords(),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Metrics · Sample Data"
        title="Circularity Impact"
        description="Illustrative regional diversion and material recovery indicators."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        {records.map((rec) => (
          <StatCard key={rec.id} label={rec.label} value={rec.value} delta={rec.note} />
        ))}
      </div>
    </div>
  );
}

export function AssistantPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence"
        title="ReLoop AI Assistant"
        description="Ask about material compatibility, specification thresholds, or reuse pathways."
      />
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          <Bot className="h-4 w-4 text-[var(--accent)]" />
          <span>Assistant UI ready for backend integration in a later phase.</span>
        </div>
        <div className="flex gap-2">
          <Input placeholder="Ask about a material stream or compatibility spec..." />
          <Button variant="primary">Send</Button>
        </div>
      </div>
    </div>
  );
}

export function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Organisation Settings"
        description="Manage facility details, notification preferences, and team access."
      />
      <div className="max-w-lg rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
            Organisation Name
          </label>
          <Input defaultValue="Belagavi Precision Castings (Sample)" />
        </div>
        <Button variant="primary">Save Preferences</Button>
      </div>
    </div>
  );
}

export function ProfilePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="User Profile"
        description="Manage your personal details and role within the organisation."
      />
      <div className="max-w-lg rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
            Full Name
          </label>
          <Input defaultValue="Aarav Kulkarni (Sample)" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
            Business Email
          </label>
          <Input defaultValue="operations@facility.com" />
        </div>
        <Button variant="primary">Update Profile</Button>
      </div>
    </div>
  );
}
