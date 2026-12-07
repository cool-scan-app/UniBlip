import { describe, expect, it, jest } from '@jest/globals';

import { createMemoryTokenStorage, createSessionClient, SessionError } from '../session-client';

const BASE = 'http://api.test/api/v1';

type Call = { url: string; method: string; auth: string | null };

/** A tiny fake backend: `POST /session` hands out tok1, tok2, …; `valid` decides which tokens are accepted. */
function fakeServer({ valid = (token: string) => token !== 'expired' }: { valid?: (token: string) => boolean } = {}) {
  let issued = 0;
  const calls: Call[] = [];
  const fetchImpl = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const auth = new Headers(init?.headers).get('Authorization');
    calls.push({ url, method, auth });

    if (url === `${BASE}/session` && method === 'POST') {
      issued += 1;
      return Response.json({ token: `tok${issued}`, expiresAt: 'later' }, { status: 201 });
    }
    const token = auth?.replace(/^Bearer /, '') ?? '';
    if (!auth || !valid(token)) return Response.json({ error: 'Session not found or expired' }, { status: 401 });
    return Response.json({ ok: true, token });
  });
  return { fetchImpl, calls, posts: () => calls.filter((c) => c.method === 'POST' && c.url.endsWith('/session')).length };
}

describe('createSessionClient', () => {
  it('starts one session for parallel callers and reuses it afterwards', async () => {
    const server = fakeServer();
    const client = createSessionClient({ baseUrl: BASE, fetchImpl: server.fetchImpl });

    const tokens = await Promise.all([client.ensureSession(), client.ensureSession(), client.ensureSession()]);
    expect(tokens).toEqual(['tok1', 'tok1', 'tok1']);
    expect(await client.ensureSession()).toBe('tok1');
    expect(server.posts()).toBe(1);
  });

  it('stores the new token and reuses a stored one after a restart', async () => {
    const storage = createMemoryTokenStorage();
    const server = fakeServer();

    await createSessionClient({ baseUrl: BASE, storage, fetchImpl: server.fetchImpl }).ensureSession();
    expect(await storage.get()).toBe('tok1');

    const restarted = createSessionClient({ baseUrl: BASE, storage, fetchImpl: server.fetchImpl });
    expect(await restarted.ensureSession()).toBe('tok1');
    expect(server.posts()).toBe(1);
  });

  it('sends the token, and on a 401 starts a new session and retries once', async () => {
    const storage = createMemoryTokenStorage('expired');
    const server = fakeServer();
    const client = createSessionClient({ baseUrl: BASE, storage, fetchImpl: server.fetchImpl });

    const response = await client.authedFetch('/stores/s1/cart/items', { method: 'POST' });

    expect(response.status).toBe(200);
    expect(server.calls.map((c) => `${c.method} ${c.url.replace(BASE, '')} ${c.auth}`)).toEqual([
      'POST /stores/s1/cart/items Bearer expired',
      'POST /session null',
      'POST /stores/s1/cart/items Bearer tok1',
    ]);
    expect(await storage.get()).toBe('tok1');
  });

  it('does not loop when the new session is refused as well', async () => {
    const server = fakeServer({ valid: () => false });
    const client = createSessionClient({ baseUrl: BASE, fetchImpl: server.fetchImpl });

    const response = await client.authedFetch('/stores/s1/cart/items', { method: 'POST' });

    expect(response.status).toBe(401);
    expect(server.posts()).toBe(2);
    expect(server.fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('rejects with SessionError when no session can be started', async () => {
    const client = createSessionClient({
      baseUrl: BASE,
      fetchImpl: async () => {
        throw new TypeError('Network request failed');
      },
    });

    await expect(client.ensureSession()).rejects.toMatchObject({ name: 'SessionError', reason: 'network' });
    await expect(client.authedFetch('/x')).rejects.toBeInstanceOf(SessionError);
  });

  describe('refresh', () => {
    it('never starts a session when there is no stored token', async () => {
      const server = fakeServer();
      const client = createSessionClient({ baseUrl: BASE, fetchImpl: server.fetchImpl });

      expect(await client.refresh()).toBe('none');
      expect(server.fetchImpl).not.toHaveBeenCalled();
    });

    it('keeps a valid stored token', async () => {
      const storage = createMemoryTokenStorage('tok9');
      const server = fakeServer();
      const client = createSessionClient({ baseUrl: BASE, storage, fetchImpl: server.fetchImpl });

      expect(await client.refresh()).toBe('active');
      expect(server.calls).toEqual([{ url: `${BASE}/session`, method: 'GET', auth: 'Bearer tok9' }]);
      expect(await storage.get()).toBe('tok9');
    });

    it('drops an expired token so the next scan starts a new session', async () => {
      const storage = createMemoryTokenStorage('expired');
      const server = fakeServer();
      const client = createSessionClient({ baseUrl: BASE, storage, fetchImpl: server.fetchImpl });

      expect(await client.refresh()).toBe('none');
      expect(await storage.get()).toBeNull();
      expect(server.posts()).toBe(0);

      expect(await client.ensureSession()).toBe('tok1');
    });

    it('keeps the token when the server cannot be reached', async () => {
      const storage = createMemoryTokenStorage('tok9');
      const client = createSessionClient({
        baseUrl: BASE,
        storage,
        fetchImpl: async () => {
          throw new TypeError('Network request failed');
        },
      });

      expect(await client.refresh()).toBe('unknown');
      expect(await storage.get()).toBe('tok9');
    });
  });
});
