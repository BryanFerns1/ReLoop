/**
 * Typed endpoint functions. Paths and payloads mirror the generated OpenAPI
 * types; components never build a URL or hand-parse an envelope themselves.
 */
import { apiRequest } from './apiClient';
import type {
  AlternativeCreate,
  AlternativeRead,
  AlternativeReview,
  AlternativeSuggestion,
  AssistantAnswer,
  AssistantAsk,
  AuditEventRead,
  CategoryRead,
  ConsolidationSuggestion,
  DocumentCreate,
  DocumentExtractionRead,
  DocumentRead,
  DocumentUploadUrl,
  ExchangeCreate,
  ExchangeDetail,
  ExchangeRead,
  ExchangeStatus,
  ExchangeTransition,
  ExtractionReview,
  ExtractionRunRead,
  ImpactRecordRead,
  ImpactSummary,
  InquiryDetail,
  InquiryRead,
  InquiryStatus,
  InquiryStatusUpdate,
  InventoryItemCreate,
  InventoryItemRead,
  InventoryItemUpdate,
  ListingCreate,
  ListingDetail,
  ListingRead,
  ListingStatus,
  MatchRead,
  MatchStatus,
  MatchStatusUpdate,
  MaterialRead,
  MeResponse,
  MemberRead,
  MemberRole,
  MemberRoleUpdate,
  OrganisationCreate,
  OrganisationRead,
  OrganisationUpdate,
  Page,
  PageQuery,
  RequirementCreate,
  RequirementRead,
  RequirementStatus,
  RequirementStatusUpdate,
  RouteEstimateCreate,
  RouteEstimateRead,
  ShipmentCreate,
  ShipmentRead,
  ShipmentStatus,
  ShipmentTransition,
  TraceabilityCorrection,
  TraceabilityEventRead,
  UnitCode,
  UserRead,
  UserUpdate,
} from '@/types/api';

type Unit = UnitCode;

export const qk = {
  me: ['me'] as const,
  categories: ['catalog', 'categories'] as const,
  inventory: (params: Record<string, unknown> = {}) => ['inventory', params] as const,
  listings: (params: Record<string, unknown> = {}) => ['listings', params] as const,
  listing: (id: string) => ['listing', id] as const,
  requirements: (params: Record<string, unknown> = {}) => ['requirements', params] as const,
  requirement: (id: string) => ['requirement', id] as const,
  requirementMatches: (id: string) => ['requirement', id, 'matches'] as const,
  matches: (params: Record<string, unknown> = {}) => ['matches', params] as const,
  inquiries: (params: Record<string, unknown> = {}) => ['inquiries', params] as const,
  inquiry: (id: string) => ['inquiry', id] as const,
  exchanges: (params: Record<string, unknown> = {}) => ['exchanges', params] as const,
  exchange: (id: string) => ['exchange', id] as const,
  shipments: (params: Record<string, unknown> = {}) => ['shipments', params] as const,
  traceability: (params: Record<string, unknown> = {}) => ['traceability', params] as const,
  impactSummary: ['impact', 'summary'] as const,
  impactRecords: (params: Record<string, unknown> = {}) => ['impact', 'records', params] as const,
  documents: ['documents'] as const,
  extraction: (id: string) => ['documents', id, 'extraction'] as const,
  estimates: ['logistics', 'estimates'] as const,
  consolidation: ['logistics', 'consolidation'] as const,
  alternatives: (requirementId: string) => ['requirements', requirementId, 'alternatives'] as const,
  curatedAlternatives: ['alternatives'] as const,
};

/* ------------------------------------------------------------------ identity */
export const identityApi = {
  me: () => apiRequest<MeResponse>({ path: '/api/v1/me' }),
  updateMe: (body: UserUpdate) =>
    apiRequest<UserRead>({ method: 'PATCH', path: '/api/v1/me', body }),
  myOrganisations: () =>
    apiRequest<OrganisationRead[]>({ path: '/api/v1/me/organisations', auth: true }),
  createOrganisation: (body: OrganisationCreate) =>
    apiRequest<OrganisationRead>({ method: 'POST', path: '/api/v1/organisations', body }),
  getOrganisation: (id: string) =>
    apiRequest<OrganisationRead>({ path: `/api/v1/organisations/${id}` }),
  updateOrganisation: (id: string, body: OrganisationUpdate) =>
    apiRequest<OrganisationRead>({ method: 'PATCH', path: `/api/v1/organisations/${id}`, body }),
  listMembers: (id: string, params: PageQuery = {}) =>
    apiRequest<Page<MemberRead>>({
      path: `/api/v1/organisations/${id}/members`,
      query: params,
    }),
  updateMemberRole: (organisationId: string, memberId: string, body: MemberRoleUpdate) =>
    apiRequest<MemberRead>({
      method: 'PATCH',
      path: `/api/v1/organisations/${organisationId}/members/${memberId}`,
      body,
    }),
  listAuditEvents: (id: string, params: PageQuery = {}) =>
    apiRequest<Page<AuditEventRead>>({
      path: `/api/v1/organisations/${id}/audit-events`,
      query: params,
    }),
};

/* ------------------------------------------------------------------- catalog */
export const catalogApi = {
  categories: () => apiRequest<CategoryRead[]>({ path: '/api/v1/catalog/categories' }),
  materials: (params: { category?: string; q?: string } = {}) =>
    apiRequest<MaterialRead[]>({ path: '/api/v1/catalog/materials', query: params }),
};

/* ----------------------------------------------------------------- inventory */
export interface InventoryQuery extends PageQuery {
  category?: string;
  q?: string;
  is_available?: boolean;
}

export const inventoryApi = {
  list: (params: InventoryQuery = {}) =>
    apiRequest<Page<InventoryItemRead>>({ path: '/api/v1/inventory', query: params }),
  create: (body: InventoryItemCreate) =>
    apiRequest<InventoryItemRead>({ method: 'POST', path: '/api/v1/inventory', body }),
  get: (id: string) => apiRequest<InventoryItemRead>({ path: `/api/v1/inventory/${id}` }),
  update: (id: string, body: InventoryItemUpdate) =>
    apiRequest<InventoryItemRead>({ method: 'PATCH', path: `/api/v1/inventory/${id}`, body }),
  archive: (id: string) =>
    apiRequest<InventoryItemRead>({ method: 'POST', path: `/api/v1/inventory/${id}/archive` }),
};

/* -------------------------------------------------------------------- listing */
export interface ListingQuery extends PageQuery {
  status?: ListingStatus;
  category?: string;
  q?: string;
  own_only?: boolean;
}

export const listingApi = {
  list: (params: ListingQuery = {}) =>
    apiRequest<Page<ListingRead>>({ path: '/api/v1/listings', query: params }),
  create: (body: ListingCreate) =>
    apiRequest<ListingRead>({ method: 'POST', path: '/api/v1/listings', body }),
  get: (id: string) => apiRequest<ListingDetail>({ path: `/api/v1/listings/${id}` }),
  publish: (id: string) =>
    apiRequest<ListingRead>({ method: 'POST', path: `/api/v1/listings/${id}/publish` }),
  archive: (id: string) =>
    apiRequest<ListingRead>({ method: 'POST', path: `/api/v1/listings/${id}/archive` }),
  inquire: (
    id: string,
    body: { requested_quantity: string; unit_code?: Unit; message: string },
    idempotencyKey: string
  ) =>
    apiRequest<InquiryRead>({
      method: 'POST',
      path: `/api/v1/listings/${id}/inquiries`,
      body,
      idempotencyKey,
    }),
};

/* --------------------------------------------------------------- requirements */
export interface RequirementQuery extends PageQuery {
  status?: RequirementStatus;
  q?: string;
}

export const requirementApi = {
  list: (params: RequirementQuery = {}) =>
    apiRequest<Page<RequirementRead>>({ path: '/api/v1/requirements', query: params }),
  create: (body: RequirementCreate) =>
    apiRequest<RequirementRead>({ method: 'POST', path: '/api/v1/requirements', body }),
  get: (id: string) => apiRequest<RequirementRead>({ path: `/api/v1/requirements/${id}` }),
  update: (id: string, body: Partial<RequirementCreate>) =>
    apiRequest<RequirementRead>({ method: 'PATCH', path: `/api/v1/requirements/${id}`, body }),
  setStatus: (id: string, body: RequirementStatusUpdate) =>
    apiRequest<RequirementRead>({
      method: 'POST',
      path: `/api/v1/requirements/${id}/status`,
      body,
    }),
  matches: (id: string, params: PageQuery = {}) =>
    apiRequest<Page<MatchRead>>({
      path: `/api/v1/requirements/${id}/matches`,
      query: params,
    }),
  recompute: (id: string, params: PageQuery = {}) =>
    apiRequest<Page<MatchRead>>({
      method: 'POST',
      path: `/api/v1/requirements/${id}/matches/recompute`,
      query: params,
    }),
  allMatches: (params: PageQuery & { status?: MatchStatus } = {}) =>
    apiRequest<Page<MatchRead>>({ path: '/api/v1/matches', query: params }),
  setMatchStatus: (id: string, body: MatchStatusUpdate) =>
    apiRequest<MatchRead>({ method: 'PATCH', path: `/api/v1/matches/${id}/status`, body }),
  suggestions: (id: string, includeUnapproved = false) =>
    apiRequest<AlternativeSuggestion[]>({
      path: `/api/v1/requirements/${id}/alternatives`,
      query: { include_unapproved: includeUnapproved },
    }),
};

/* --------------------------------------------------------------- alternatives */
export const alternativeApi = {
  list: (params: PageQuery & { include_suppressed?: boolean } = {}) =>
    apiRequest<Page<AlternativeRead>>({ path: '/api/v1/alternatives', query: params }),
  create: (body: AlternativeCreate) =>
    apiRequest<AlternativeRead>({ method: 'POST', path: '/api/v1/alternatives', body }),
  review: (id: string, body: AlternativeReview) =>
    apiRequest<AlternativeRead>({ method: 'PATCH', path: `/api/v1/alternatives/${id}`, body }),
};

/* ------------------------------------------------------------------ inquiries */
export interface InquiryQuery extends PageQuery {
  role?: 'buyer' | 'supplier';
  status?: InquiryStatus;
  listing_id?: string;
}

export const inquiryApi = {
  list: (params: InquiryQuery = {}) =>
    apiRequest<Page<InquiryRead>>({ path: '/api/v1/inquiries', query: params }),
  get: (id: string) => apiRequest<InquiryDetail>({ path: `/api/v1/inquiries/${id}` }),
  setStatus: (id: string, body: InquiryStatusUpdate, idempotencyKey: string) =>
    apiRequest<InquiryRead>({
      method: 'PATCH',
      path: `/api/v1/inquiries/${id}/status`,
      body,
      idempotencyKey,
    }),
};

/* ------------------------------------------------------------------ exchanges */
export interface ExchangeQuery extends PageQuery {
  status?: ExchangeStatus;
  role?: 'supplier' | 'receiver';
}

export const exchangeApi = {
  list: (params: ExchangeQuery = {}) =>
    apiRequest<Page<ExchangeRead>>({ path: '/api/v1/exchanges', query: params }),
  create: (body: ExchangeCreate, idempotencyKey: string) =>
    apiRequest<ExchangeRead>({
      method: 'POST',
      path: '/api/v1/exchanges',
      body,
      idempotencyKey,
    }),
  get: (id: string) => apiRequest<ExchangeDetail>({ path: `/api/v1/exchanges/${id}` }),
  transition: (id: string, body: ExchangeTransition, idempotencyKey: string) =>
    apiRequest<ExchangeRead>({
      method: 'POST',
      path: `/api/v1/exchanges/${id}/transition`,
      body,
      idempotencyKey,
    }),
  createShipment: (id: string, body: ShipmentCreate) =>
    apiRequest<ShipmentRead>({
      method: 'POST',
      path: `/api/v1/exchanges/${id}/shipments`,
      body,
    }),
};

/* ------------------------------------------------------------------ shipments */
export interface ShipmentQuery extends PageQuery {
  status?: ShipmentStatus;
  exchange_id?: string;
}

export const shipmentApi = {
  list: (params: ShipmentQuery = {}) =>
    apiRequest<Page<ShipmentRead>>({ path: '/api/v1/shipments', query: params }),
  update: (id: string, body: Record<string, unknown>) =>
    apiRequest<ShipmentRead>({ method: 'PATCH', path: `/api/v1/shipments/${id}`, body }),
  transition: (id: string, body: ShipmentTransition, idempotencyKey: string) =>
    apiRequest<ShipmentRead>({
      method: 'POST',
      path: `/api/v1/shipments/${id}/transition`,
      body,
      idempotencyKey,
    }),
};

/* --------------------------------------------------------------- traceability */
export const traceabilityApi = {
  list: (params: PageQuery & { exchange_id?: string } = {}) =>
    apiRequest<Page<TraceabilityEventRead>>({ path: '/api/v1/traceability', query: params }),
  forExchange: (exchangeId: string, params: PageQuery = {}) =>
    apiRequest<Page<TraceabilityEventRead>>({
      path: `/api/v1/exchanges/${exchangeId}/traceability`,
      query: params,
    }),
  correct: (exchangeId: string, eventId: string, body: TraceabilityCorrection) =>
    apiRequest<TraceabilityEventRead>({
      method: 'POST',
      path: `/api/v1/exchanges/${exchangeId}/traceability/${eventId}/corrections`,
      body,
    }),
};

/* --------------------------------------------------------------------- impact */
export const impactApi = {
  summary: () => apiRequest<ImpactSummary>({ path: '/api/v1/impact/summary' }),
  records: (params: PageQuery = {}) =>
    apiRequest<Page<ImpactRecordRead>>({ path: '/api/v1/impact/records', query: params }),
};

/* ------------------------------------------------------------------ documents */
export const documentApi = {
  list: (params: PageQuery = {}) =>
    apiRequest<Page<DocumentRead>>({ path: '/api/v1/documents', query: params }),
  createUploadUrl: (body: DocumentCreate) =>
    apiRequest<DocumentUploadUrl>({ method: 'POST', path: '/api/v1/documents/upload-url', body }),
  uploadContent: (uploadUrl: string, file: File, signal?: AbortSignal) =>
    apiRequest<DocumentRead>({
      method: 'PUT',
      path: uploadUrl,
      body: file,
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      signal,
      timeoutMs: 60_000,
    }),
  extraction: (id: string) =>
    apiRequest<DocumentExtractionRead>({ path: `/api/v1/documents/${id}/extraction` }),
  runs: (id: string, params: PageQuery = {}) =>
    apiRequest<Page<ExtractionRunRead>>({
      path: `/api/v1/documents/${id}/extraction/runs`,
      query: params,
    }),
  startRun: (id: string) =>
    apiRequest<ExtractionRunRead>({
      method: 'POST',
      path: `/api/v1/documents/${id}/extraction/runs`,
    }),
  submitText: (id: string, text: string) =>
    apiRequest<ExtractionRunRead>({
      method: 'POST',
      path: `/api/v1/documents/${id}/extraction/text`,
      body: { text },
    }),
  review: (id: string, body: ExtractionReview) =>
    apiRequest<DocumentExtractionRead>({
      method: 'POST',
      path: `/api/v1/documents/${id}/extraction/review`,
      body,
    }),
};

/* ------------------------------------------------------------------ assistant */
export const assistantApi = {
  ask: (body: AssistantAsk) =>
    apiRequest<AssistantAnswer>({ method: 'POST', path: '/api/v1/assistant/ask', body }),
};

/* ------------------------------------------------------------------ logistics */
export const logisticsApi = {
  createEstimate: (body: RouteEstimateCreate) =>
    apiRequest<RouteEstimateRead>({
      method: 'POST',
      path: '/api/v1/logistics/estimates',
      body,
    }),
  estimates: (params: PageQuery = {}) =>
    apiRequest<Page<RouteEstimateRead>>({
      path: '/api/v1/logistics/estimates',
      query: params,
    }),
  consolidation: () =>
    apiRequest<ConsolidationSuggestion[]>({
      path: '/api/v1/logistics/consolidation-suggestions',
    }),
};

export type { MemberRole };
