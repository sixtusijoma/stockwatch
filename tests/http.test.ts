import { afterEach, expect, it, vi } from 'vitest';
import { getJson, getText, HttpError } from '../src/data/http';

afterEach(() => vi.unstubAllGlobals());

it('retries a 5xx and then returns the body', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response('no', { status: 503 }))
    .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  await expect(getJson<{ ok: boolean }>('https://example.com/data')).resolves.toEqual({ ok: true });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('does not retry a 404', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('missing', { status: 404 })));
  await expect(getText('https://example.com/missing')).rejects.toBeInstanceOf(HttpError);
});
