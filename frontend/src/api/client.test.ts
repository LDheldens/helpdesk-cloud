import { describe, expect, it, vi } from 'vitest';
import { ApiError, getLastServedBy, request, send, subscribeServedBy } from './client';

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) },
    ...init,
  });
}

describe('API client', () => {
  it('sends the bearer token and parses JSON', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
    vi.stubGlobal('fetch', fetchMock);

    const data = await request<{ ok: boolean }>('/auth/me', { token: 'abc' });

    expect(data).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/me');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer abc');
  });

  it('turns API error bodies into ApiError with the server message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          jsonResponse({ statusCode: 400, message: ['title must be longer', 'category is invalid'] }, { status: 400 }),
        ),
      ),
    );
    const error = await request('/tickets', { method: 'POST', body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).message).toBe('title must be longer. category is invalid');
  });

  it('explains network failures in Spanish', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    const error = await request('/auth/me').catch((e: unknown) => e);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).message).toContain('No se pudo conectar');
  });

  it('records the X-Served-By instance and notifies subscribers once per change', async () => {
    const seen: string[] = [];
    const unsubscribe = subscribeServedBy((instance) => seen.push(instance));
    const responses = [
      new Response('{}', { headers: { 'Content-Type': 'application/json', 'X-Served-By': 'api-1' } }),
      new Response('{}', { headers: { 'Content-Type': 'application/json', 'X-Served-By': 'api-1' } }),
      new Response('{}', { headers: { 'Content-Type': 'application/json', 'X-Served-By': 'api-2' } }),
    ];
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(responses.shift()!)));

    await send('/a');
    await send('/b');
    await send('/c');
    unsubscribe();

    expect(seen).toEqual(['api-1', 'api-2']);
    expect(getLastServedBy()).toBe('api-2');
  });

  it('returns the raw response for binary downloads', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('bytes', { status: 200 }))));
    const { response } = await send<never>('/attachments/1/download', { raw: true });
    expect(await response.text()).toBe('bytes');
  });
});
