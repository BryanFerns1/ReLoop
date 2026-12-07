import { useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, CheckCircle2 } from 'lucide-react';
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
import { exchangeApi, inquiryApi, qk, shipmentApi } from '@/services/api';
import { errorMessage, formatDateTime, formatQuantity, titleCase } from '@/lib/format';
import type {
  ExchangeDetail,
  ExchangeRead,
  InquiryDetail,
  InquiryRead,
  InquiryStatus,
  ShipmentRead,
} from '@/types/api';

const PAGE_SIZE = 8;

const INQUIRY_TARGETS: Record<string, Record<'supplier' | 'buyer', InquiryStatus[]>> = {
  pending: { supplier: ['reviewed', 'accepted', 'declined'], buyer: ['withdrawn'] },
  reviewed: { supplier: ['accepted', 'declined'], buyer: ['withdrawn'] },
  accepted: { supplier: [], buyer: [] },
  declined: { supplier: [], buyer: [] },
  withdrawn: { supplier: [], buyer: [] },
};

// Prefer the forward path as the default option; destructive transitions last.
const STATUS_ORDER = [
  'reviewed',
  'accepted',
  'confirmed',
  'in_transit',
  'delivered',
  'completed',
  'rejected',
  'declined',
  'cancelled',
  'failed',
  'withdrawn',
];

function orderStatuses(statuses: string[]): string[] {
  return [...statuses].sort((a, b) => {
    const indexA = STATUS_ORDER.indexOf(a);
    const indexB = STATUS_ORDER.indexOf(b);
    return (indexA === -1 ? 99 : indexA) - (indexB === -1 ? 99 : indexB);
  });
}

const SHIPMENT_TARGETS: Record<string, string[]> = {
  scheduled: ['in_transit', 'cancelled'],
  in_transit: ['delivered', 'failed'],
  delivered: [],
  cancelled: [],
  failed: [],
};

export function ExchangesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { activeOrganisation, canWrite } = useWorkspace();

  const [inquiryPage, setInquiryPage] = useState(1);
  const [inquiryRole, setInquiryRole] = useState<'all' | 'supplier' | 'buyer'>('all');
  const [exchangePage, setExchangePage] = useState(1);
  const [statusTarget, setStatusTarget] = useState<InquiryRead | null>(null);
  const [targetStatus, setTargetStatus] = useState<InquiryStatus>('reviewed');
  const [statusReason, setStatusReason] = useState('');
  const [statusError, setStatusError] = useState('');

  const [draft, setDraft] = useState<InquiryDetail | null>(null);
  const [draftLoadingId, setDraftLoadingId] = useState<string | null>(null);
  const [draftQuantity, setDraftQuantity] = useState('');
  const [includeShipment, setIncludeShipment] = useState(true);
  const [carrier, setCarrier] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [createError, setCreateError] = useState('');

  const [openExchangeId, setOpenExchangeId] = useState<string | null>(null);
  const [transitionTarget, setTransitionTarget] = useState('');
  const [transitionReason, setTransitionReason] = useState('');
  const [actionError, setActionError] = useState('');
  const [shipmentForm, setShipmentForm] = useState({ carrier_name: '', origin_text: '', destination_text: '' });
  const idempotencyKeys = useRef<Record<string, string>>({});

  const keyFor = (scope: string) => {
    if (!idempotencyKeys.current[scope]) idempotencyKeys.current[scope] = crypto.randomUUID();
    return idempotencyKeys.current[scope];
  };

  const inquiries = useQuery({
    queryKey: qk.inquiries({ page: inquiryPage, role: inquiryRole }),
    queryFn: () =>
      inquiryApi.list({
        page: inquiryPage,
        page_size: PAGE_SIZE,
        role: inquiryRole === 'all' ? undefined : inquiryRole,
      }),
    placeholderData: keepPreviousData,
  });

  const exchanges = useQuery({
    queryKey: qk.exchanges({ page: exchangePage }),
    queryFn: () => exchangeApi.list({ page: exchangePage, page_size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const exchangeDetail = useQuery({
    queryKey: qk.exchange(openExchangeId ?? 'none'),
    queryFn: () => exchangeApi.get(openExchangeId!),
    enabled: Boolean(openExchangeId),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['inquiries'] });
    void queryClient.invalidateQueries({ queryKey: ['exchanges'] });
    void queryClient.invalidateQueries({ queryKey: ['traceability'] });
    void queryClient.invalidateQueries({ queryKey: ['impact'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['listings'] });
    void queryClient.invalidateQueries({ queryKey: ['matches'] });
  };

  const setInquiryStatus = useMutation({
    mutationFn: async () => {
      if (!statusTarget) throw new Error('No inquiry selected.');
      return inquiryApi.setStatus(
        statusTarget.id,
        { status: targetStatus, reason: statusReason.trim() || null },
        keyFor(`inquiry:${statusTarget.id}:${targetStatus}`)
      );
    },
    onSuccess: () => {
      refresh();
      toast({ title: 'Inquiry updated', description: `Status set to ${titleCase(targetStatus)}.`, variant: 'success' });
      setStatusTarget(null);
      setStatusReason('');
    },
    onError: (caught) => setStatusError(errorMessage(caught)),
  });

  const openDraft = async (inquiry: InquiryRead) => {
    setDraftLoadingId(inquiry.id);
    setCreateError('');
    try {
      const detail = await inquiryApi.get(inquiry.id);
      setDraft(detail);
      setDraftQuantity(String(detail.requested_quantity));
      setCarrier('Regional Flatbed Fleet');
      setOrigin('');
      setDestination('');
      setIncludeShipment(true);
    } catch (caught) {
      toast({ title: 'Could not load inquiry', description: errorMessage(caught), variant: 'error' });
    } finally {
      setDraftLoadingId(null);
    }
  };

  const createExchange = useMutation({
    mutationFn: async () => {
      if (!draft) throw new Error('No inquiry selected.');
      return exchangeApi.create(
        {
          listing_id: draft.listing_id,
          inquiry_id: draft.id,
          quantity: draftQuantity,
          unit_code: draft.unit_code,
          receiver_organisation_id: draft.buyer_organisation_id,
          shipment:
            includeShipment && carrier.trim() && origin.trim() && destination.trim()
              ? {
                  carrier_name: carrier.trim(),
                  origin_text: origin.trim(),
                  destination_text: destination.trim(),
                }
              : null,
        },
        keyFor(`exchange:create:${draft.id}`)
      );
    },
    onSuccess: (exchange) => {
      refresh();
      toast({
        title: 'Exchange requested',
        description: 'Inventory is reserved while the exchange is open.',
        variant: 'success',
      });
      setOpenExchangeId(exchange.id);
      setDraft(null);
      setDraftQuantity('');
    },
    onError: (caught) => setCreateError(errorMessage(caught)),
  });

  const transitionExchange = useMutation({
    mutationFn: async (target: string) => {
      if (!openExchangeId) throw new Error('No exchange selected.');
      return exchangeApi.transition(
        openExchangeId,
        { to_status: target as ExchangeRead['status'], reason: transitionReason.trim() || null },
        keyFor(`exchange:${openExchangeId}:${target}`)
      );
    },
    onSuccess: (exchange) => {
      refresh();
      void queryClient.invalidateQueries({ queryKey: qk.exchange(exchange.id) });
      toast({ title: `Exchange ${titleCase(exchange.status)}`, variant: 'success' });
      setTransitionReason('');
      setTransitionTarget('');
    },
    onError: (caught) => setActionError(errorMessage(caught)),
  });

  const addShipment = useMutation({
    mutationFn: async () => {
      if (!openExchangeId) throw new Error('No exchange selected.');
      return exchangeApi.createShipment(openExchangeId, {
        carrier_name: shipmentForm.carrier_name.trim(),
        origin_text: shipmentForm.origin_text.trim(),
        destination_text: shipmentForm.destination_text.trim(),
      });
    },
    onSuccess: () => {
      refresh();
      void queryClient.invalidateQueries({ queryKey: qk.exchange(openExchangeId!) });
      toast({ title: 'Shipment created', variant: 'success' });
      setShipmentForm({ carrier_name: '', origin_text: '', destination_text: '' });
    },
    onError: (caught) => setActionError(errorMessage(caught)),
  });

  const transitionShipment = useMutation({
    mutationFn: async ({ shipment, target }: { shipment: ShipmentRead; target: string }) =>
      shipmentApi.transition(
        shipment.id,
        { to_status: target as ShipmentRead['status'], reason: null },
        keyFor(`shipment:${shipment.id}:${target}`)
      ),
    onSuccess: () => {
      refresh();
      if (openExchangeId) void queryClient.invalidateQueries({ queryKey: qk.exchange(openExchangeId) });
      toast({ title: 'Shipment updated', variant: 'success' });
    },
    onError: (caught) => setActionError(errorMessage(caught)),
  });

  const rows = inquiries.data?.items ?? [];
  const side = (inquiry: InquiryRead): 'supplier' | 'buyer' | null => {
    if (!activeOrganisation) return null;
    if (inquiry.supplier_organisation_id === activeOrganisation.id) return 'supplier';
    if (inquiry.buyer_organisation_id === activeOrganisation.id) return 'buyer';
    return null;
  };

  const openStatusDialog = (inquiry: InquiryRead) => {
    const actor = side(inquiry);
    if (!actor) return;
    const targets = INQUIRY_TARGETS[inquiry.status]?.[actor] ?? [];
    setStatusError('');
    setStatusReason('');
    setStatusTarget(inquiry);
    setTargetStatus(targets[0] ?? 'reviewed');
  };

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Commerce · State machine enforced"
        title="Inquiries & Exchanges"
        description="Accept or decline inquiries, initiate exchanges, and move them through the documented lifecycle."
      />

      {/* Inquiries */}
      <section className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold">Inquiries</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Sellers accept inquiries; only the listing owner can create an exchange from an accepted inquiry.
            </p>
          </div>
          <div className="w-full sm:w-44">
            <Select
              value={inquiryRole}
              onValueChange={(value) => {
                setInquiryRole(value as 'all' | 'supplier' | 'buyer');
                setInquiryPage(1);
              }}
              options={[
                { value: 'all', label: 'All roles' },
                { value: 'supplier', label: 'As supplier' },
                { value: 'buyer', label: 'As buyer' },
              ]}
            />
          </div>
        </div>

        {inquiries.isPending ? (
          <LoadingIndicator label="Loading inquiries" />
        ) : inquiries.isError ? (
          <ErrorState error={inquiries.error} onRetry={() => void inquiries.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No inquiries"
            description="Inquiries submitted from the marketplace appear here for both parties."
          />
        ) : (
          <div className="space-y-4">
            <DataTable
              data={rows}
              keyExtractor={(row) => row.id}
              columns={[
                {
                  key: 'id',
                  header: 'Inquiry',
                  render: (row) => <span className="font-mono-tech text-xs">{row.id.slice(0, 8)}</span>,
                },
                {
                  key: 'side',
                  header: 'Your side',
                  render: (row) => <Badge variant="outline">{titleCase(side(row) ?? '—')}</Badge>,
                },
                {
                  key: 'requested_quantity',
                  header: 'Volume',
                  render: (row) => formatQuantity(row.requested_quantity, row.unit_code),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row) => (
                    <Badge variant={row.status === 'accepted' ? 'accent' : 'outline'}>{titleCase(row.status)}</Badge>
                  ),
                },
                {
                  key: 'created_at',
                  header: 'Received',
                  render: (row) => formatDateTime(row.created_at),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  render: (row) => {
                    const actor = side(row);
                    const targets = actor ? INQUIRY_TARGETS[row.status]?.[actor] ?? [] : [];
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {canWrite && targets.length > 0 && (
                          <Button size="sm" variant="outline" onClick={() => openStatusDialog(row)}>
                            Update status
                          </Button>
                        )}
                        {canWrite && actor === 'supplier' && row.status === 'accepted' && (
                          <Button size="sm" variant="primary" disabled={draftLoadingId === row.id} onClick={() => void openDraft(row)}>
                            {draftLoadingId === row.id ? 'Loading…' : 'Create exchange'}
                          </Button>
                        )}
                      </div>
                    );
                  },
                },
              ]}
            />
            <Pagination
              page={inquiries.data!.page}
              pages={inquiries.data!.pages}
              total={inquiries.data!.total}
              hasNext={inquiries.data!.has_next}
              onPageChange={setInquiryPage}
              itemLabel="inquiries"
            />
          </div>
        )}
      </section>

      {/* Exchanges */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-xl font-semibold">Exchanges</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            requested → accepted → confirmed → in transit → delivered → completed, plus rejected/cancelled.
          </p>
        </div>

        {exchanges.isPending ? (
          <LoadingIndicator label="Loading exchanges" />
        ) : exchanges.isError ? (
          <ErrorState error={exchanges.error} onRetry={() => void exchanges.refetch()} />
        ) : (exchanges.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            icon={<ArrowLeftRight className="h-8 w-8" />}
            title="No exchanges yet"
            description="Accept a buyer inquiry, then create an exchange to reserve inventory."
          />
        ) : (
          <>
            <DataTable
              data={exchanges.data!.items}
              keyExtractor={(row) => row.id}
              columns={[
                {
                  key: 'id',
                  header: 'Exchange',
                  render: (row) => <span className="font-mono-tech text-xs">{row.id.slice(0, 8)}</span>,
                },
                {
                  key: 'quantity',
                  header: 'Volume',
                  render: (row) => formatQuantity(row.quantity, row.unit_code),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row) => (
                    <Badge
                      variant={
                        row.status === 'completed'
                          ? 'accent'
                          : ['rejected', 'cancelled'].includes(row.status)
                            ? 'outline'
                            : 'warm'
                      }
                    >
                      {titleCase(row.status)}
                    </Badge>
                  ),
                },
                {
                  key: 'requested_at',
                  header: 'Requested',
                  render: (row) => formatDateTime(row.requested_at),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  render: (row) => (
                    <Button size="sm" variant="outline" onClick={() => {
                      setOpenExchangeId(row.id);
                      setActionError('');
                      setTransitionTarget('');
                    }}>
                      Manage
                    </Button>
                  ),
                },
              ]}
            />
            <Pagination
              page={exchanges.data!.page}
              pages={exchanges.data!.pages}
              total={exchanges.data!.total}
              hasNext={exchanges.data!.has_next}
              onPageChange={setExchangePage}
              itemLabel="exchanges"
            />
          </>
        )}
      </section>

      {/* Inquiry status dialog */}
      <Dialog open={Boolean(statusTarget)} onOpenChange={(open) => !open && setStatusTarget(null)}>
        <DialogContent title="Update inquiry status" description="Every change is recorded in the audit history.">
          {statusTarget && (
            <div className="space-y-3">
              {statusError && <FormAlert message={statusError} />}
              <Select
                value={targetStatus}
                onValueChange={(value) => setTargetStatus(value as InquiryStatus)}
                options={(INQUIRY_TARGETS[statusTarget.status]?.[side(statusTarget)!] ?? []).map((status) => ({
                  value: status,
                  label: titleCase(status),
                }))}
              />
              <Textarea
                value={statusReason}
                onChange={(event) => setStatusReason(event.target.value)}
                placeholder="Reason (recorded with the change)"
                aria-label="Reason"
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setStatusTarget(null)}>
                  Cancel
                </Button>
                <Button variant="primary" disabled={setInquiryStatus.isPending} onClick={() => setInquiryStatus.mutate()}>
                  {setInquiryStatus.isPending ? 'Saving…' : 'Update inquiry'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Create exchange dialog */}
      <Dialog open={Boolean(draft)} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent
          title="Create exchange"
          description={draft ? `Receiver: ${draft.buyer_organisation_name ?? 'buyer'} · ${draft.listing_title ?? 'listing'}` : ''}
        >
          {draft && (
            <div className="space-y-3">
              {createError && <FormAlert message={createError} />}
              <div>
                <label htmlFor="exchange-quantity" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Quantity ({draft.unit_code})
                </label>
                <Input
                  id="exchange-quantity"
                  inputMode="decimal"
                  value={draftQuantity}
                  onChange={(event) => setDraftQuantity(event.target.value)}
                />
                <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                  Requested by the buyer: {formatQuantity(draft.requested_quantity, draft.unit_code)}. The
                  quantity is reserved from inventory immediately.
                </p>
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={includeShipment}
                  onChange={(event) => setIncludeShipment(event.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                Plan a shipment now
              </label>

              {includeShipment && (
                <div className="space-y-2 border-l-2 border-[var(--border)] pl-3">
                  <Input
                    value={carrier}
                    onChange={(event) => setCarrier(event.target.value)}
                    placeholder="Carrier name"
                    aria-label="Carrier name"
                  />
                  <Input
                    value={origin}
                    onChange={(event) => setOrigin(event.target.value)}
                    placeholder="Origin (e.g. Udyambag, Belagavi)"
                    aria-label="Origin"
                  />
                  <Input
                    value={destination}
                    onChange={(event) => setDestination(event.target.value)}
                    placeholder="Destination (e.g. Kakati, Belagavi)"
                    aria-label="Destination"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={createExchange.isPending}
                  onClick={() => {
                    const numeric = Number(draftQuantity);
                    if (!draftQuantity || Number.isNaN(numeric) || numeric <= 0) {
                      setCreateError('Enter a quantity greater than zero.');
                      return;
                    }
                    if (includeShipment && (!carrier.trim() || !origin.trim() || !destination.trim())) {
                      setCreateError('Fill in the carrier, origin and destination, or skip the shipment.');
                      return;
                    }
                    setCreateError('');
                    createExchange.mutate();
                  }}
                >
                  {createExchange.isPending ? 'Creating…' : 'Create exchange'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Exchange management dialog */}
      <Dialog open={Boolean(openExchangeId)} onOpenChange={(open) => !open && setOpenExchangeId(null)}>
        <DialogContent
          title={exchangeDetail.data ? `Exchange ${exchangeDetail.data.id.slice(0, 8)}` : 'Exchange'}
          description={exchangeDetail.data?.listing_title ?? 'Loading exchange…'}
          className="max-w-2xl"
        >
          {exchangeDetail.isPending ? (
            <LoadingIndicator label="Loading exchange" />
          ) : exchangeDetail.isError ? (
            <ErrorState error={exchangeDetail.error} onRetry={() => void exchangeDetail.refetch()} />
          ) : (
            exchangeDetail.data && (
              <ExchangePanel
                exchange={exchangeDetail.data}
                canWrite={canWrite}
                actionError={actionError}
                transitionTarget={transitionTarget}
                setTransitionTarget={setTransitionTarget}
                transitionReason={transitionReason}
                setTransitionReason={setTransitionReason}
                onTransition={(target) => {
                  if (['rejected', 'cancelled'].includes(target) && !transitionReason.trim()) {
                    setActionError('A reason is required to reject or cancel an exchange.');
                    return;
                  }
                  setActionError('');
                  transitionExchange.mutate(target);
                }}
                transitionPending={transitionExchange.isPending}
                shipmentForm={shipmentForm}
                setShipmentForm={setShipmentForm}
                onAddShipment={() => {
                  if (
                    shipmentForm.carrier_name.trim().length < 2 ||
                    shipmentForm.origin_text.trim().length < 2 ||
                    shipmentForm.destination_text.trim().length < 2
                  ) {
                    setActionError('Carrier, origin and destination are required.');
                    return;
                  }
                  setActionError('');
                  addShipment.mutate();
                }}
                addShipmentPending={addShipment.isPending}
                onShipmentTransition={(shipment, target) => {
                  setActionError('');
                  transitionShipment.mutate({ shipment, target });
                }}
                shipmentPending={transitionShipment.isPending}
                onTraceability={() => {
                  setOpenExchangeId(null);
                  navigate(`/app/traceability?exchange=${exchangeDetail.data!.id}`);
                }}
              />
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ExchangePanel({
  exchange,
  canWrite,
  actionError,
  transitionTarget,
  setTransitionTarget,
  transitionReason,
  setTransitionReason,
  onTransition,
  transitionPending,
  shipmentForm,
  setShipmentForm,
  onAddShipment,
  addShipmentPending,
  onShipmentTransition,
  shipmentPending,
  onTraceability,
}: {
  exchange: ExchangeDetail;
  canWrite: boolean;
  actionError: string;
  transitionTarget: string;
  setTransitionTarget: (value: string) => void;
  transitionReason: string;
  setTransitionReason: (value: string) => void;
  onTransition: (target: string) => void;
  transitionPending: boolean;
  shipmentForm: { carrier_name: string; origin_text: string; destination_text: string };
  setShipmentForm: (value: { carrier_name: string; origin_text: string; destination_text: string }) => void;
  onAddShipment: () => void;
  addShipmentPending: boolean;
  onShipmentTransition: (shipment: ShipmentRead, target: string) => void;
  shipmentPending: boolean;
  onTraceability: () => void;
}) {
  const transitions = orderStatuses(exchange.allowed_transitions ?? []);
  const shipments = exchange.shipments ?? [];
  const history = exchange.history ?? [];

  return (
    <div className="space-y-4">
      {actionError && <FormAlert message={actionError} />}

      <div className="grid gap-3 rounded-md bg-[var(--surface-tertiary)] p-3 text-xs sm:grid-cols-2">
        <p><span className="text-[var(--text-secondary)]">Status:</span> {titleCase(exchange.status)}</p>
        <p><span className="text-[var(--text-secondary)]">Volume:</span> {formatQuantity(exchange.quantity, exchange.unit_code)}</p>
        <p><span className="text-[var(--text-secondary)]">Supplier:</span> {exchange.supplier_organisation_name ?? '—'}</p>
        <p><span className="text-[var(--text-secondary)]">Receiver:</span> {exchange.receiver_organisation_name ?? '—'}</p>
      </div>

      {canWrite && transitions.length > 0 && (
        <div className="space-y-2 rounded-md border border-[var(--border)] p-3">
          <p className="text-xs font-medium">Next step</p>
          <Select
            value={transitionTarget || (transitions[0] ?? '')}
            onValueChange={setTransitionTarget}
            options={transitions.map((status) => ({ value: status, label: titleCase(status) }))}
          />
          {['rejected', 'cancelled'].includes(transitionTarget || transitions[0] || '') && (
            <Textarea
              value={transitionReason}
              onChange={(event) => setTransitionReason(event.target.value)}
              placeholder="Reason (required to reject or cancel)"
              aria-label="Transition reason"
            />
          )}
          <Button
            size="sm"
            variant="primary"
            disabled={transitionPending}
            onClick={() => onTransition(transitionTarget || transitions[0])}
          >
            {transitionPending ? 'Saving…' : `Move to ${titleCase(transitionTarget || transitions[0] || '')}`}
          </Button>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Only transitions permitted for your organisation's side are shown. The server enforces the
            same rules.
          </p>
        </div>
      )}

      <div className="space-y-2">
        <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
          Shipments
        </p>
        {shipments.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No shipment planned.</p>
        ) : (
          shipments.map((shipment) => (
            <div key={shipment.id} className="rounded-md border border-[var(--border)] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {shipment.origin_text} → {shipment.destination_text}
                </span>
                <Badge variant={shipment.status === 'delivered' ? 'accent' : 'outline'}>
                  {titleCase(shipment.status)}
                </Badge>
              </div>
              <p className="mt-1 text-[var(--text-secondary)]">
                {shipment.carrier_name}
                {shipment.dispatch_at ? ` · dispatch ${formatDateTime(shipment.dispatch_at)}` : ''}
                {shipment.delivered_at ? ` · delivered ${formatDateTime(shipment.delivered_at)}` : ''}
              </p>
              {canWrite && (SHIPMENT_TARGETS[shipment.status] ?? []).filter((target) => target === 'in_transit' || target === 'delivered').length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(SHIPMENT_TARGETS[shipment.status] ?? [])
                    .filter((target) => target === 'in_transit' || target === 'delivered')
                    .map((target) => (
                      <Button
                        key={target}
                        size="sm"
                        variant="outline"
                        disabled={shipmentPending}
                        onClick={() => onShipmentTransition(shipment, target)}
                      >
                        Mark {titleCase(target)}
                      </Button>
                    ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {exchange.status === 'requested' || exchange.status === 'accepted' || exchange.status === 'confirmed' ? (
        canWrite ? (
          <div className="space-y-2 rounded-md border border-dashed border-[var(--border)] p-3">
            <p className="text-xs font-medium">Add shipment</p>
            <Input
              value={shipmentForm.carrier_name}
              onChange={(event) => setShipmentForm({ ...shipmentForm, carrier_name: event.target.value })}
              placeholder="Carrier name"
              aria-label="New shipment carrier"
            />
            <Input
              value={shipmentForm.origin_text}
              onChange={(event) => setShipmentForm({ ...shipmentForm, origin_text: event.target.value })}
              placeholder="Origin"
              aria-label="New shipment origin"
            />
            <Input
              value={shipmentForm.destination_text}
              onChange={(event) => setShipmentForm({ ...shipmentForm, destination_text: event.target.value })}
              placeholder="Destination"
              aria-label="New shipment destination"
            />
            <Button size="sm" variant="outline" disabled={addShipmentPending} onClick={onAddShipment}>
              {addShipmentPending ? 'Adding…' : 'Add shipment'}
            </Button>
          </div>
        ) : null
      ) : null}

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
            Audit history
          </p>
          <Button size="sm" variant="ghost" onClick={onTraceability}>
            Open traceability
          </Button>
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">No audit events yet.</p>
        ) : (
          history.map((event) => (
            <div key={event.id} className="flex flex-col gap-0.5 border-b border-[var(--border)] py-1.5 text-xs last:border-0">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3 w-3 text-[var(--accent)]" />
                {titleCase(event.action)}
                {event.from_state && event.to_state ? ` · ${titleCase(event.from_state)} → ${titleCase(event.to_state)}` : ''}
              </span>
              <span className="text-[var(--text-secondary)]">
                {formatDateTime(event.created_at)}
                {event.reason ? ` · ${event.reason}` : ''}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
