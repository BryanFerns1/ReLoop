import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Sparkles, XCircle } from 'lucide-react';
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
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/Dialog';
import { useToast } from '@/components/ui/Toast';
import { useWorkspace } from '@/hooks/useWorkspace';
import { catalogApi, qk, requirementApi } from '@/services/api';
import { errorMessage, fieldErrorsFrom, formatQuantity, titleCase } from '@/lib/format';
import {
  UNITS,
  type MatchRead,
  type MatchStatus,
  type RequirementRead,
  type UnitCode,
} from '@/types/api';

const PAGE_SIZE = 8;

interface RequirementForm {
  title: string;
  category_code: string;
  material: string;
  target_industry: string;
  application: string;
  quantity_min: string;
  quantity_max: string;
  unit_code: UnitCode;
  max_distance_km: string;
  required_properties: string;
  acceptable_alternatives: string;
}

const EMPTY_FORM: RequirementForm = {
  title: '',
  category_code: '',
  material: '',
  target_industry: '',
  application: '',
  quantity_min: '',
  quantity_max: '',
  unit_code: 'mt',
  max_distance_km: '',
  required_properties: '',
  acceptable_alternatives: '',
};

function parseProperties(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const index = trimmed.indexOf(':');
    if (index <= 0 || !trimmed.slice(index + 1).trim()) {
      throw new Error(`"${trimmed}" must be written as key: value.`);
    }
    result[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim();
  }
  return result;
}

const classificationVariant = (classification: string) =>
  classification === 'exact' ? 'accent' : classification === 'potential' ? 'warm' : 'outline';

export function MatchesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { canWrite } = useWorkspace();

  const [requirementPage, setRequirementPage] = useState(1);
  const [matchPage, setMatchPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<RequirementForm>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [statusError, setStatusError] = useState('');

  const categories = useQuery({
    queryKey: qk.categories,
    queryFn: catalogApi.categories,
    staleTime: 5 * 60_000,
  });

  const materials = useQuery({
    queryKey: ['catalog', 'materials', form.category_code],
    queryFn: () => catalogApi.materials({ category: form.category_code }),
    enabled: Boolean(form.category_code),
    staleTime: 5 * 60_000,
  });

  const requirements = useQuery({
    queryKey: qk.requirements({ page: requirementPage }),
    queryFn: () => requirementApi.list({ page: requirementPage, page_size: 10 }),
    placeholderData: keepPreviousData,
  });

  const requirementRows = requirements.data?.items ?? [];
  const activeRequirement: RequirementRead | undefined =
    requirementRows.find((item) => item.id === selectedId) ?? requirementRows[0];

  useEffect(() => {
    if (!selectedId && requirementRows.length > 0) setSelectedId(requirementRows[0].id);
  }, [requirementRows, selectedId]);

  const matches = useQuery({
    queryKey: qk.requirementMatches(activeRequirement?.id ?? 'none'),
    queryFn: () => requirementApi.matches(activeRequirement!.id, { page: matchPage, page_size: PAGE_SIZE }),
    enabled: Boolean(activeRequirement),
    placeholderData: keepPreviousData,
  });

  const categoryName = (categoryId: string) =>
    categories.data?.find((item) => item.id === categoryId)?.name ?? 'Uncategorised';

  const createRequirement = useMutation({
    mutationFn: async (values: RequirementForm) =>
      requirementApi.create({
        title: values.title.trim(),
        category_code: values.category_code,
        material_id: values.material || null,
        target_industry: values.target_industry.trim() || null,
        application: values.application.trim() || null,
        quantity_min: values.quantity_min,
        quantity_max: values.quantity_max || null,
        unit_code: values.unit_code,
        max_distance_km: values.max_distance_km ? Number(values.max_distance_km) : null,
        required_properties: parseProperties(values.required_properties),
        acceptable_alternatives: values.acceptable_alternatives
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      }),
    onSuccess: (requirement) => {
      void queryClient.invalidateQueries({ queryKey: ['requirements'] });
      void queryClient.invalidateQueries({ queryKey: ['matches'] });
      setSelectedId(requirement.id);
      setCreating(false);
      setForm(EMPTY_FORM);
      toast({
        title: 'Requirement created',
        description: 'Deterministic matches were generated from the current listings.',
        variant: 'success',
      });
    },
    onError: (caught) => {
      setFormErrors(fieldErrorsFrom(caught));
      setFormError(errorMessage(caught));
    },
  });

  const recompute = useMutation({
    mutationFn: (requirementId: string) => requirementApi.recompute(requirementId, { page: 1, page_size: PAGE_SIZE }),
    onSuccess: () => {
      if (activeRequirement) {
        void queryClient.invalidateQueries({ queryKey: qk.requirementMatches(activeRequirement.id) });
      }
      toast({ title: 'Matches recomputed', description: 'Inputs and scores are reproducible.', variant: 'success' });
    },
    onError: (caught) => setStatusError(errorMessage(caught)),
  });

  const changeRequirementStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'open' | 'paused' | 'closed' }) =>
      requirementApi.setStatus(id, { status, reason: `Set to ${status} from the workspace.` }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['requirements'] });
      toast({ title: 'Requirement updated', variant: 'success' });
    },
    onError: (caught) => setStatusError(errorMessage(caught)),
  });

  const setMatchStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: MatchStatus }) =>
      requirementApi.setMatchStatus(id, { status }),
    onSuccess: () => {
      if (activeRequirement) {
        void queryClient.invalidateQueries({ queryKey: qk.requirementMatches(activeRequirement.id) });
        void queryClient.invalidateQueries({ queryKey: ['matches'] });
      }
      toast({ title: 'Match review updated', variant: 'success' });
    },
    onError: (caught) => setStatusError(errorMessage(caught)),
  });

  const submitRequirement = (event: React.FormEvent) => {
    event.preventDefault();
    if (createRequirement.isPending) return;
    const errors: Record<string, string> = {};
    if (form.title.trim().length < 3) errors.title = 'At least 3 characters.';
    if (!form.category_code) errors.category_code = 'Select a category.';
    const minimum = Number(form.quantity_min);
    if (!form.quantity_min || Number.isNaN(minimum) || minimum <= 0)
      errors.quantity_min = 'Enter a minimum quantity greater than zero.';
    if (form.quantity_max) {
      const maximum = Number(form.quantity_max);
      if (Number.isNaN(maximum) || maximum < minimum)
        errors.quantity_max = 'Maximum must be at least the minimum.';
    }
    if (form.max_distance_km) {
      const distance = Number(form.max_distance_km);
      if (!Number.isInteger(distance) || distance < 0 || distance > 5000)
        errors.max_distance_km = 'Use a whole number between 0 and 5000.';
    }
    if (form.required_properties.trim()) {
      try {
        parseProperties(form.required_properties);
      } catch (caught) {
        errors.required_properties = caught instanceof Error ? caught.message : 'Invalid properties.';
      }
    }
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setFormError('');
    createRequirement.mutate(form);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence · Deterministic matching"
        title="AI Compatibility Matches"
        description="Rule-based, versioned ranking with stored inputs, factor weights and missing evidence."
        actions={
          canWrite ? (
            <Dialog open={creating} onOpenChange={setCreating}>
              <DialogTrigger asChild>
                <Button variant="primary" size="sm">
                  <Sparkles className="h-4 w-4" /> New Requirement
                </Button>
              </DialogTrigger>
              <DialogContent title="Buyer requirement" description="Matches are recomputed from live listings after saving.">
                <form onSubmit={submitRequirement} className="space-y-3" noValidate>
                  {formError && <FormAlert message={formError} />}
                  <div>
                    <label htmlFor="req-title" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Requirement title
                    </label>
                    <Input
                      id="req-title"
                      value={form.title}
                      onChange={(event) => setForm({ ...form, title: event.target.value })}
                      error={formErrors.title}
                      placeholder="Precast silica sand requirement"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">Category</p>
                      <Select
                        value={form.category_code}
                        onValueChange={(value) => setForm({ ...form, category_code: value, material: '' })}
                        placeholder={categories.isPending ? 'Loading…' : 'Select'}
                        options={(categories.data ?? []).map((item) => ({ value: item.code, label: item.name }))}
                      />
                      {formErrors.category_code && (
                        <p className="mt-1 text-xs text-[var(--status-error)]">{formErrors.category_code}</p>
                      )}
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">Specific material (optional)</p>
                      <Select
                        value={form.material}
                        onValueChange={(value) => setForm({ ...form, material: value })}
                        placeholder="Any in category"
                        options={(materials.data ?? []).map((item) => ({ value: item.id, label: item.name }))}
                      />
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor="req-min" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        Minimum
                      </label>
                      <Input
                        id="req-min"
                        inputMode="decimal"
                        value={form.quantity_min}
                        onChange={(event) => setForm({ ...form, quantity_min: event.target.value })}
                        error={formErrors.quantity_min}
                      />
                    </div>
                    <div>
                      <label htmlFor="req-max" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        Maximum
                      </label>
                      <Input
                        id="req-max"
                        inputMode="decimal"
                        value={form.quantity_max}
                        onChange={(event) => setForm({ ...form, quantity_max: event.target.value })}
                        error={formErrors.quantity_max}
                      />
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">Unit</p>
                      <Select
                        value={form.unit_code}
                        onValueChange={(value) => setForm({ ...form, unit_code: value as UnitCode })}
                        options={UNITS.map((unit) => ({ value: unit.value, label: unit.value }))}
                      />
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="req-industry" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        Target industry
                      </label>
                      <Input
                        id="req-industry"
                        value={form.target_industry}
                        onChange={(event) => setForm({ ...form, target_industry: event.target.value })}
                        placeholder="Precast Concrete"
                      />
                    </div>
                    <div>
                      <label htmlFor="req-distance" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        Max distance (km)
                      </label>
                      <Input
                        id="req-distance"
                        inputMode="numeric"
                        value={form.max_distance_km}
                        onChange={(event) => setForm({ ...form, max_distance_km: event.target.value })}
                        error={formErrors.max_distance_km}
                        placeholder="25"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="req-application" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Application
                    </label>
                    <Textarea
                      id="req-application"
                      value={form.application}
                      onChange={(event) => setForm({ ...form, application: event.target.value })}
                      placeholder="Paver base layer"
                    />
                  </div>
                  <div>
                    <label htmlFor="req-properties" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Required properties (one key: value per line)
                    </label>
                    <Textarea
                      id="req-properties"
                      value={form.required_properties}
                      onChange={(event) => setForm({ ...form, required_properties: event.target.value })}
                      error={formErrors.required_properties}
                      placeholder="SiO2: >= 92%"
                    />
                  </div>
                  <div>
                    <label htmlFor="req-alternatives" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                      Acceptable alternatives (comma separated)
                    </label>
                    <Input
                      id="req-alternatives"
                      value={form.acceptable_alternatives}
                      onChange={(event) => setForm({ ...form, acceptable_alternatives: event.target.value })}
                      placeholder="quarry dust, recycled glass fines"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="ghost" onClick={() => setCreating(false)}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" disabled={createRequirement.isPending}>
                      {createRequirement.isPending ? 'Saving…' : 'Create requirement'}
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          ) : undefined
        }
      />

      {statusError && <FormAlert message={statusError} />}

      {requirements.isPending ? (
        <LoadingIndicator label="Loading requirements" />
      ) : requirements.isError ? (
        <ErrorState error={requirements.error} onRetry={() => void requirements.refetch()} />
      ) : requirementRows.length === 0 ? (
        <EmptyState
          title="No buyer requirements yet"
          description="Create a requirement to rank live listings by property, quantity, distance and evidence quality."
          action={
            canWrite ? (
              <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                New requirement
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          <DataTable
            data={requirementRows}
            keyExtractor={(row) => row.id}
            columns={[
              {
                key: 'title',
                header: 'Requirement',
                render: (row) => (
                  <div>
                    <p className="font-medium">{row.title}</p>
                    <p className="text-xs text-[var(--text-secondary)]">{categoryName(row.category_id)}</p>
                  </div>
                ),
              },
              {
                key: 'quantity',
                header: 'Quantity',
                render: (row) =>
                  `${formatQuantity(row.quantity_min, row.unit_code)}${
                    row.quantity_max ? ` – ${formatQuantity(row.quantity_max, row.unit_code)}` : '+'
                  }`,
              },
              {
                key: 'status',
                header: 'Status',
                render: (row) => (
                  <Badge variant={row.status === 'open' ? 'accent' : 'outline'}>{titleCase(row.status)}</Badge>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                render: (row) => (
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant={row.id === activeRequirement?.id ? 'primary' : 'outline'}
                      onClick={() => {
                        setSelectedId(row.id);
                        setMatchPage(1);
                      }}
                    >
                      View matches
                    </Button>
                    {canWrite && row.status === 'open' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => changeRequirementStatus.mutate({ id: row.id, status: 'paused' })}
                      >
                        Pause
                      </Button>
                    )}
                    {canWrite && row.status === 'paused' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => changeRequirementStatus.mutate({ id: row.id, status: 'open' })}
                      >
                        Reopen
                      </Button>
                    )}
                    {canWrite && row.status !== 'closed' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => changeRequirementStatus.mutate({ id: row.id, status: 'closed' })}
                      >
                        Close
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
          <Pagination
            page={requirements.data!.page}
            pages={requirements.data!.pages}
            total={requirements.data!.total}
            hasNext={requirements.data!.has_next}
            onPageChange={setRequirementPage}
            itemLabel="requirements"
          />
        </div>
      )}

      {activeRequirement && (
        <section className="space-y-4">
          <div className="flex flex-col gap-2 border-b border-[var(--border)] pb-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                Matches for
              </p>
              <h2 className="font-display text-xl font-semibold">{activeRequirement.title}</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {categoryName(activeRequirement.category_id)} ·{' '}
                {formatQuantity(activeRequirement.quantity_min, activeRequirement.unit_code)}
                {activeRequirement.quantity_max
                  ? ` – ${formatQuantity(activeRequirement.quantity_max, activeRequirement.unit_code)}`
                  : '+'}
                {activeRequirement.max_distance_km ? ` · within ${activeRequirement.max_distance_km} km` : ''}
              </p>
            </div>
            {canWrite && (
              <Button
                size="sm"
                variant="outline"
                disabled={recompute.isPending}
                onClick={() => recompute.mutate(activeRequirement.id)}
              >
                {recompute.isPending ? 'Recomputing…' : 'Recompute matches'}
              </Button>
            )}
          </div>

          <FormAlert
            tone="info"
            message="Scores come from the versioned match-v1 rule set, not a language model. They are decision support — not technical, safety or regulatory approval."
          />

          {matches.isPending ? (
            <LoadingIndicator label="Loading matches" />
          ) : matches.isError ? (
            <ErrorState error={matches.error} onRetry={() => void matches.refetch()} />
          ) : (matches.data?.items.length ?? 0) === 0 ? (
            <EmptyState
              title="No eligible listings"
              description="Listings must match the category, unit, available quantity and distance filters. Missing evidence never increases a score."
            />
          ) : (
            <div className="space-y-4">
              {matches.data!.items.map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  canWrite={canWrite}
                  onStatus={(status) => setMatchStatus.mutate({ id: match.id, status })}
                  busy={setMatchStatus.isPending}
                />
              ))}
              <Pagination
                page={matches.data!.page}
                pages={matches.data!.pages}
                total={matches.data!.total}
                hasNext={matches.data!.has_next}
                onPageChange={setMatchPage}
                itemLabel="matches"
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function MatchCard({
  match,
  canWrite,
  onStatus,
  busy,
}: {
  match: MatchRead;
  canWrite: boolean;
  onStatus: (status: MatchStatus) => void;
  busy: boolean;
}) {
  const comparison = (match.property_comparison ?? []) as Array<{
    property: string;
    required: unknown;
    observed: unknown;
    status: string;
  }>;
  const factors = (match.factors ?? []) as Array<{
    label: string;
    weight: number;
    value: number | null;
    rationale: string;
    known: boolean;
  }>;

  return (
    <article className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-2xl font-semibold text-[var(--accent)]">
              {Number(match.score).toFixed(0)}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">/ 100</span>
            <Badge variant={classificationVariant(match.classification ?? 'requires_review')}>
              {titleCase(match.classification)}
            </Badge>
            <Badge variant="outline">{titleCase(match.status)}</Badge>
            <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
              {match.rule_version}
            </span>
          </div>
          <p className="mt-2 max-w-3xl text-sm text-[var(--text-secondary)]">{match.explanation}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {canWrite && match.status !== 'accepted' && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onStatus('accepted')}>
              Accept
            </Button>
          )}
          {canWrite && match.status !== 'in_review' && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onStatus('in_review')}>
              Mark in review
            </Button>
          )}
          {canWrite && match.status !== 'rejected' && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onStatus('rejected')}>
              Reject
            </Button>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
            Property comparison
          </p>
          {comparison.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">No properties were required.</p>
          ) : (
            comparison.map((row) => (
              <div
                key={row.property}
                className="flex items-center justify-between gap-2 rounded-md border border-[var(--border)] px-3 py-2 text-xs"
              >
                <span className="font-medium">{row.property}</span>
                <span className="text-[var(--text-secondary)]">
                  observed {String(row.observed ?? '—')} · required {String(row.required ?? '—')}
                </span>
                {row.status === 'match' ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--status-success)]" aria-label="match" />
                ) : (
                  <XCircle
                    className={`h-4 w-4 ${
                      row.status === 'mismatch' ? 'text-[var(--status-error)]' : 'text-[var(--status-warning)]'
                    }`}
                    aria-label={row.status}
                  />
                )}
              </div>
            ))
          )}
        </div>

        <div className="space-y-2">
          <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
            Ranking factors
          </p>
          {factors.map((factor) => (
            <div key={factor.label} className="rounded-md bg-[var(--surface-tertiary)] px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{factor.label}</span>
                <span className="font-mono-tech text-[10px] text-[var(--text-secondary)]">
                  w {factor.weight} · {factor.value === null ? 'unknown' : factor.value}
                </span>
              </div>
              <p className="mt-0.5 text-[var(--text-secondary)]">{factor.rationale}</p>
            </div>
          ))}
        </div>
      </div>

      {(match.missing_evidence ?? []).length > 0 && (
        <div className="mt-4 rounded-md border border-dashed border-[var(--status-warning)]/40 bg-[var(--status-warning)]/10 p-3 text-xs">
          <p className="font-medium text-[var(--text-primary)]">Missing evidence</p>
          <ul className="mt-1 list-disc pl-4 text-[var(--text-secondary)]">
            {(match.missing_evidence ?? []).map((item, index) => (
              <li key={index}>{String(item)}</li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
