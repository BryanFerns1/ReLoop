import {
  API_BASE_URL,
  ApiError,
  buildQuery,
  joinUrl,
  rawRequest,
  type ApiErrorDetail,
} from './http';
import {
  getAccessToken,
  getActiveOrganisationId,
  markSessionExpired,
  tokenNeedsRefresh,
  useSessionStore,
} from './session';

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  query?: object;
  body?: unknown;
  signal?: AbortSignal;
  /** Attach the bearer token and active organisation (default true). */
  auth?: boolean;
  idempotencyKey?: string;
  /** Override the active organisation for this request. */
  organisationId?: string | null;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

interface Envelope<T> {
  success: boolean;
  data?: T;
  meta?: { request_id?: string | null };
  error?: {
    code?: string;
    message?: string;
    details?: ApiErrorDetail[];
    context?: Record<string, unknown>;
    request_id?: string | null;
  };
}

const unauthorisedListeners = new Set<() => void>();

/** Register a handler for "session is gone"; returns an unsubscribe function. */
export function onUnauthorised(listener: () => void): () => void {
  unauthorisedListeners.add(listener);
  return () => unauthorisedListeners.delete(listener);
}

function notifyUnauthorised() {
  for (const listener of unauthorisedListeners) listener();
}

let refreshInFlight: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const { refreshSession } = await import('./authApi');
        return await refreshSession();
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

function parseEnvelope(text: string): Envelope<unknown> | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Envelope<unknown>) : null;
  } catch {
    return null;
  }
}

function failureFrom(status: number, text: string, envelope: Envelope<unknown> | null): ApiError {
  const error = envelope?.error;
  if (error) {
    return new ApiError(status, error.code || 'HTTP_ERROR', error.message || 'The request failed.', {
      details: error.details ?? [],
      context: error.context ?? {},
      requestId: error.request_id ?? envelope?.meta?.request_id ?? null,
    });
  }
  const fallback = text && text.length < 300 ? text : 'The request failed.';
  return new ApiError(status, `HTTP_${status}`, fallback);
}

function requestBody(body: unknown): BodyInit | null {
  if (body === undefined || body === null) return null;
  if (
    typeof body === 'string' ||
    body instanceof FormData ||
    body instanceof Blob ||
    body instanceof URLSearchParams ||
    body instanceof ArrayBuffer
  ) {
    return body as BodyInit;
  }
  return JSON.stringify(body);
}

/**
 * One authenticated, enveloped API call.
 *
 * - refreshes an expiring token before the call and once after a 401
 * - attaches `X-Organisation-Id` and a per-request correlation id
 * - surfaces API errors as `ApiError` with stable code + field details
 */
export async function apiRequest<T>(options: ApiRequestOptions): Promise<T> {
  const method = options.method ?? 'GET';
  const useAuth = options.auth !== false;

  if (useAuth && getAccessToken() && tokenNeedsRefresh()) {
    await tryRefresh();
  }

  const perform = async (): Promise<T> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Request-ID': crypto.randomUUID(),
      ...options.headers,
    };
    const body = requestBody(options.body);
    if (body && !(body instanceof FormData) && !(body instanceof Blob) && !(body instanceof URLSearchParams) && !(body instanceof ArrayBuffer)) {
      headers['Content-Type'] = 'application/json';
    }

    const token = getAccessToken();
    if (useAuth && token) headers.Authorization = `Bearer ${token}`;

    const organisationId =
      options.organisationId === undefined ? getActiveOrganisationId() : options.organisationId;
    if (useAuth && organisationId) headers['X-Organisation-Id'] = organisationId;
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

    const response = await rawRequest(
      {
        method,
        url: joinUrl(API_BASE_URL, options.path) + buildQuery(options.query),
        headers,
        body,
        timeoutMs: options.timeoutMs,
      },
      options.signal
    );

    const envelope = parseEnvelope(response.text);
    if (!response.ok || envelope?.success === false) {
      throw failureFrom(response.status, response.text, envelope);
    }
    if (!envelope) return undefined as T;
    return (envelope.success === true ? envelope.data : envelope) as T;
  };

  try {
    return await perform();
  } catch (error) {
    const isAuthFailure =
      error instanceof ApiError &&
      error.status === 401 &&
      useAuth &&
      error.code !== 'missing_token';

    if (isAuthFailure) {
      const refreshed = await tryRefresh();
      if (refreshed) return perform();
      useSessionStore.getState().clear();
      markSessionExpired();
      notifyUnauthorised();
    }
    throw error;
  }
}

/** Whether an absolute or relative URL is an API-host URL we may attach auth to. */
export function isApiHostUrl(url: string): boolean {
  return !/^https?:\/\//i.test(url) || url.startsWith(API_BASE_URL);
}
