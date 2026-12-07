import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Compass } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { EmptyState } from '@/components/shared/EmptyState';
import { LoadingIndicator } from '@/components/shared/LoadingIndicator';
import { ErrorState, FormAlert } from '@/components/shared/ErrorState';
import { Pagination } from '@/components/shared/Pagination';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { useWorkspace } from '@/hooks/useWorkspace';
import { alternativeApi, qk, requirementApi } from '@/services/api';
import { errorMessage, titleCase } from '@/lib/format';
import type { AlternativeRead } from '@/types/api';

export function AlternativesPage() {
  const { canManage } = useWorkspace();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [includeUnapproved, setIncludeUnapproved] = useState(false);
  const [requirementId, setRequirementId] = useState<string>('');
  const [curatedPage, setCuratedPage] = useState(1);
  const [error, setError] = useState('');

  const requirements = useQuery({
    queryKey: qk.requirements({ page: 1, page_size: 50 }),
    queryFn: () => requirementApi.list({ page: 1, page_size: 50 }),
  });

  const requirementRows = requirements.data?.items ?? [];
  useEffect(() => {
    if (!requirementId && requirementRows.length > 0) setRequirementId(requirementRows[0].id);
  }, [requirementRows, requirementId]);

  const suggestions = useQuery({
    queryKey: qk.alternatives(requirementId),
    queryFn: () => requirementApi.suggestions(requirementId, includeUnapproved),
    enabled: Boolean(requirementId),
  });

  const curated = useQuery({
    queryKey: [...qk.curatedAlternatives, curatedPage],
    queryFn: () => alternativeApi.list({ page: curatedPage, page_size: 10, include_suppressed: true }),
    placeholderData: keepPreviousData,
  });

  const review = useMutation({
    mutationFn: ({ id, approved, suppressed }: { id: string; approved?: boolean; suppressed?: boolean }) =>
      alternativeApi.review(id, {
        approved,
        suppressed,
        note: approved ? 'Approved for discovery suggestions.' : 'Suppressed by a curator.',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.curatedAlternatives });
      void queryClient.invalidateQueries({ queryKey: ['requirements'] });
      toast({ title: 'Curation updated', variant: 'success' });
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  const selectedRequirement = requirementRows.find((item) => item.id === requirementId);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Discovery · Advisory only"
        title="Alternative Reuse Discovery"
        description="Cross-industry substitution candidates with known gaps and the checks a qualified reviewer must run."
      />

      {error && <FormAlert message={error} />}

      {requirements.isPending ? (
        <LoadingIndicator label="Loading requirements" />
      ) : requirements.isError ? (
        <ErrorState error={requirements.error} onRetry={() => void requirements.refetch()} />
      ) : requirementRows.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-8 w-8" />}
          title="Create a requirement first"
          description="Discovery suggestions are generated for a specific buyer requirement on the AI Matches page."
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex-1">
              <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">Requirement</p>
              <Select
                value={requirementId}
                onValueChange={setRequirementId}
                options={requirementRows.map((item) => ({ value: item.id, label: item.title }))}
              />
            </div>
            {canManage && (
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={includeUnapproved}
                  onChange={(event) => setIncludeUnapproved(event.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                Include unapproved mappings
              </label>
            )}
          </div>

          {selectedRequirement && (
            <section className="space-y-3">
              <h2 className="font-display text-xl font-semibold">
                Suggestions for {selectedRequirement.title}
              </h2>
              {suggestions.isPending ? (
                <LoadingIndicator label="Discovering alternatives" />
              ) : suggestions.isError ? (
                <ErrorState error={suggestions.error} onRetry={() => void suggestions.refetch()} />
              ) : (suggestions.data?.length ?? 0) === 0 ? (
                <EmptyState
                  title="No discovery suggestions"
                  description="No curated or taxonomy alternatives exist for this category yet."
                />
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {(suggestions.data ?? []).map((suggestion) => (
                    <article
                      key={`${suggestion.source}-${suggestion.name}`}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium">{suggestion.name}</p>
                        <div className="flex gap-2">
                          <Badge variant={suggestion.approved ? 'accent' : 'outline'}>
                            {suggestion.approved ? 'Approved' : titleCase(suggestion.source)}
                          </Badge>
                          <Badge variant="outline">
                            {Math.round(suggestion.confidence * 100)}% confidence
                          </Badge>
                        </div>
                      </div>
                      {suggestion.description && (
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">{suggestion.description}</p>
                      )}
                      {Object.keys(suggestion.known_properties ?? {}).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {Object.entries(suggestion.known_properties ?? {}).map(([key, value]) => (
                            <Badge key={key} variant="outline">
                              {key}: {String(value)}
                            </Badge>
                          ))}
                        </div>
                      )}
                      {(suggestion.missing_information ?? []).length > 0 && (
                        <div className="mt-3">
                          <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                            Missing information
                          </p>
                          <ul className="mt-1 list-disc pl-4 text-xs text-[var(--text-secondary)]">
                            {(suggestion.missing_information ?? []).map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {(suggestion.required_checks ?? []).length > 0 && (
                        <div className="mt-3">
                          <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                            Required checks
                          </p>
                          <ul className="mt-1 list-disc pl-4 text-xs text-[var(--text-secondary)]">
                            {(suggestion.required_checks ?? []).map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {suggestion.evidence_note && (
                        <p className="mt-3 text-[11px] text-[var(--text-secondary)]">{suggestion.evidence_note}</p>
                      )}
                      <p className="mt-3 rounded-md bg-[var(--surface-tertiary)] p-2 text-[11px] text-[var(--text-secondary)]">
                        {suggestion.disclaimer}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold">Curated mappings</h2>
            {curated.isPending ? (
              <LoadingIndicator label="Loading curated mappings" />
            ) : curated.isError ? (
              <ErrorState error={curated.error} onRetry={() => void curated.refetch()} />
            ) : (curated.data?.items.length ?? 0) === 0 ? (
              <EmptyState
                title="No curated mappings"
                description="Organisation owners and admins can approve discovery mappings here once they exist."
              />
            ) : (
              <>
                <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
                  {(curated.data?.items ?? []).map((row: AlternativeRead) => (
                    <div key={row.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-medium">{row.name}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {row.description ?? 'No description'} {row.evidence_note ? `· ${row.evidence_note}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={row.suppressed ? 'outline' : row.approved ? 'accent' : 'warm'}>
                          {row.suppressed ? 'Suppressed' : row.approved ? 'Approved' : 'Proposed'}
                        </Badge>
                        {canManage && !row.suppressed && (
                          <>
                            {!row.approved && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={review.isPending}
                                onClick={() => review.mutate({ id: row.id, approved: true })}
                              >
                                Approve
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={review.isPending}
                              onClick={() => review.mutate({ id: row.id, suppressed: true })}
                            >
                              Suppress
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <Pagination
                  page={curated.data!.page}
                  pages={curated.data!.pages}
                  total={curated.data!.total}
                  hasNext={curated.data!.has_next}
                  onPageChange={setCuratedPage}
                  itemLabel="mappings"
                />
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
