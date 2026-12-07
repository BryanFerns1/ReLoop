import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { GitBranch } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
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
import { exchangeApi, qk, traceabilityApi } from '@/services/api';
import { errorMessage, formatDateTime, formatQuantity, titleCase } from '@/lib/format';
import type { TraceabilityEventRead } from '@/types/api';

const PAGE_SIZE = 20;

export function TraceabilityPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { canWrite } = useWorkspace();
  const [page, setPage] = useState(1);
  const [exchangeId, setExchangeId] = useState(searchParams.get('exchange') ?? '');
  const [correcting, setCorrecting] = useState<TraceabilityEventRead | null>(null);
  const [reason, setReason] = useState('');
  const [detail, setDetail] = useState('');
  const [error, setError] = useState('');

  const exchanges = useQuery({
    queryKey: qk.exchanges({ page: 1, page_size: 100 }),
    queryFn: () => exchangeApi.list({ page: 1, page_size: 100 }),
  });

  const exchangeRows = exchanges.data?.items ?? [];
  useEffect(() => {
    if (!exchangeId && exchangeRows.length > 0) setExchangeId(exchangeRows[0].id);
  }, [exchangeRows, exchangeId]);

  useEffect(() => {
    if (exchangeId) setSearchParams({ exchange: exchangeId }, { replace: true });
  }, [exchangeId, setSearchParams]);

  const events = useQuery({
    queryKey: qk.traceability({ exchangeId, page }),
    queryFn: () =>
      exchangeId
        ? traceabilityApi.forExchange(exchangeId, { page, page_size: PAGE_SIZE })
        : traceabilityApi.list({ page, page_size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const sorted = useMemo(
    () =>
      [...(events.data?.items ?? [])].sort(
        (a, b) => new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime()
      ),
    [events.data]
  );

  const correct = useMutation({
    mutationFn: async () => {
      if (!correcting || !exchangeId) throw new Error('No event selected.');
      return traceabilityApi.correct(exchangeId, correcting.id, {
        reason: reason.trim(),
        detail: detail.trim() || null,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.traceability({ exchangeId, page }) });
      toast({
        title: 'Correction appended',
        description: 'The original event is immutable; the correction references it.',
        variant: 'success',
      });
      setCorrecting(null);
      setReason('');
      setDetail('');
    },
    onError: (caught) => setError(errorMessage(caught)),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Chain of custody · Append-only"
        title="Material Traceability"
        description="Chronological origin, listing, dispatch, delivery and completion events for an exchange."
      />

      <div className="flex flex-col gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex-1">
          <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">Exchange</p>
          {exchanges.isPending ? (
            <LoadingIndicator label="Loading exchanges" />
          ) : exchangeRows.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No exchanges are visible to this organisation yet.
            </p>
          ) : (
            <Select
              value={exchangeId}
              onValueChange={(value) => {
                setExchangeId(value);
                setPage(1);
              }}
              options={exchangeRows.map((row) => ({
                value: row.id,
                label: `${row.id.slice(0, 8)} · ${formatQuantity(row.quantity, row.unit_code)} · ${titleCase(row.status)}`,
              }))}
            />
          )}
        </div>
        {exchangeId && (
          <Badge variant="outline">{sorted.length} events on this page</Badge>
        )}
      </div>

      {error && <FormAlert message={error} />}

      {events.isPending ? (
        <LoadingIndicator label="Loading events" />
      ) : events.isError ? (
        <ErrorState error={events.error} onRetry={() => void events.refetch()} />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={<GitBranch className="h-8 w-8" />}
          title="No traceability events"
          description="Events are recorded as an exchange moves through its lifecycle and shipments progress."
        />
      ) : (
        <div className="space-y-4">
          <ol className="relative space-y-0 border-l border-[var(--border)] pl-5">
            {sorted.map((event) => (
              <li key={event.id} className="relative pb-5 last:pb-0">
                <span className="absolute -left-[27px] top-1 flex h-3 w-3 items-center justify-center rounded-full border border-[var(--accent)] bg-[var(--background)]" />
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {event.title}
                      {event.corrects_event_id && (
                        <Badge variant="warm" className="ml-2">
                          Correction
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {event.detail ?? event.event_type}
                      {event.reason ? ` · ${event.reason}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                      {formatDateTime(event.occurred_at)}
                    </span>
                    {canWrite && !event.corrects_event_id && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setCorrecting(event);
                          setError('');
                          setReason('');
                          setDetail('');
                        }}
                      >
                        Correct
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <Pagination
            page={events.data!.page}
            pages={events.data!.pages}
            total={events.data!.total}
            hasNext={events.data!.has_next}
            onPageChange={setPage}
            itemLabel="events"
          />
          {events.data!.pages > 1 && (
            <p className="text-[11px] text-[var(--text-secondary)]">
              Events are ordered oldest first on each page. Use pagination to read the full history.
            </p>
          )}
        </div>
      )}

      <Dialog open={Boolean(correcting)} onOpenChange={(open) => !open && setCorrecting(null)}>
        <DialogContent
          title="Append a correction"
          description={correcting ? `Corrects: ${correcting.title}` : ''}
        >
          <div className="space-y-3">
            <p className="text-[11px] text-[var(--text-secondary)]">
              Nothing is rewritten. A new event referencing the original is appended to the chain of
              custody.
            </p>
            <div>
              <label htmlFor="correction-reason" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Reason
              </label>
              <Input
                id="correction-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Why this event is being corrected"
              />
            </div>
            <Textarea
              value={detail}
              onChange={(event) => setDetail(event.target.value)}
              placeholder="Corrected detail (optional)"
              aria-label="Correction detail"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCorrecting(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={correct.isPending}
                onClick={() => {
                  if (reason.trim().length < 3) {
                    setError('A reason of at least 3 characters is required.');
                    return;
                  }
                  setError('');
                  correct.mutate();
                }}
              >
                {correct.isPending ? 'Saving…' : 'Append correction'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
