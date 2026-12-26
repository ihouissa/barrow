import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, configureApi, photoUrl, setApiCompany } from '../src/api/client';

const fetchMock = vi.fn();
beforeEach(() => { vi.stubGlobal('fetch', fetchMock); configureApi({ getToken: async () => 'tok', onUnauthorized: vi.fn() }); setApiCompany('company-1'); });
afterEach(() => fetchMock.mockReset());

describe('api client', () => {
  it('sends the token and company, and leaves out empty filters', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await api('/v1/notes', { query: { q: 'slab', areaId: '', siteId: undefined } });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(new URL(url).search).toBe('?q=slab');
    expect(init.headers).toMatchObject({ authorization: 'Bearer tok', 'x-company-id': 'company-1' });
  });
  it('leaves out the company for calls that are not about one', async () => {
    fetchMock.mockResolvedValue(new Response('[]', { status: 200 }));
    await api('/v1/platform/companies', { noCompany: true });
    expect(fetchMock.mock.calls[0]![1].headers['x-company-id']).toBeUndefined();
  });
  it('turns an error answer into an ApiError with its code', async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ error: 'already_issue', message: 'This note is already an issue' }), { status: 409 }));
    await expect(api('/v1/x')).rejects.toMatchObject({ status: 409, code: 'already_issue', message: 'This note is already an issue' });
    await expect(api('/v1/x')).rejects.toBeInstanceOf(ApiError);
  });
  it('photo links point at the API', () => { expect(photoUrl('/v1/photos/1/raw?x')).toMatch(/^http:\/\/localhost:6700\/v1\/photos/); });
});
