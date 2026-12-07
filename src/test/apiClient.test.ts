import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '@/services/apiClient';
import { ApiError } from '@/services/http';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('apiRequest', () => {
  it('unwraps the success envelope', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { id: 'me' }, meta: { request_id: 'r1' } }))
    );
    await expect(apiRequest({ path: '/api/v1/me' })).resolves.toEqual({ id: 'me' });
  });

  it('throws a typed ApiError with field details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'One or more fields are invalid.',
              details: [{ field: 'quantity', reason: 'must be greater than zero' }],
              request_id: 'req-42',
            },
            meta: { request_id: 'req-42' },
          },
          422
        )
      )
    );

    const error = (await apiRequest({ path: '/api/v1/inventory', method: 'POST' }).catch(
      (caught) => caught
    )) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(422);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.fieldErrors).toEqual({ quantity: 'must be greater than zero' });
    expect(error.requestId).toBe('req-42');
  });

  it('reports an unreachable server as a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = (await apiRequest({ path: '/api/v1/me' }).catch((caught) => caught)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.status).toBe(0);
  });

  it('aborts when the caller signal is aborted', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError'))
          );
        })
      )
    );
    const controller = new AbortController();
    const promise = apiRequest({ path: '/api/v1/me', signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
  });
});
