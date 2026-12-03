import { describe, expect, it, jest } from '@jest/globals';

import { fetchStores, parseStore } from '../store-api';

const row = {
  id: 'cittari',
  name: 'Citymarket Kupittaa',
  latitude: 60.44,
  longitude: 22.28,
  street: 'Uudenmaankatu',
  streetNr: '19',
  city: 'Turku',
  postalCode: '20700',
};

function jsonResponse(status: number, body: unknown): Response {
  return { status, ok: status >= 200 && status < 300, json: async () => body } as unknown as Response;
}

describe('#13 fetchStores', () => {
  it('loads stores with addresses from the API and sorts them by name', async () => {
    const fetchImpl = jest.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      jsonResponse(200, [row, { ...row, id: 'ikea', name: 'IKEA Raisio' }, { ...row, id: 'arken', name: 'Café Arken' }]),
    );

    const stores = await fetchStores({ baseUrl: 'http://api.test/api/v1/', fetchImpl });

    expect(fetchImpl).toHaveBeenCalledWith('http://api.test/api/v1/stores-addresses', expect.anything());
    expect(stores.map((s) => s.name)).toEqual(['Café Arken', 'Citymarket Kupittaa', 'IKEA Raisio']);
    expect(stores[1]).toEqual({
      id: 'cittari',
      name: 'Citymarket Kupittaa',
      latitude: 60.44,
      longitude: 22.28,
      address: { street: 'Uudenmaankatu', streetNr: '19', city: 'Turku', postalCode: '20700' },
    });
  });

  it('returns an empty list when there are no stores', async () => {
    await expect(fetchStores({ baseUrl: 'http://api.test', fetchImpl: async () => jsonResponse(200, []) })).resolves.toEqual([]);
  });

  it('skips broken rows instead of failing the whole list', async () => {
    const stores = await fetchStores({
      baseUrl: 'http://api.test',
      fetchImpl: async () => jsonResponse(200, [row, { id: '', name: 'No id' }, { id: 'x' }, null, 'junk']),
    });
    expect(stores.map((s) => s.id)).toEqual(['cittari']);
  });

  it('reports network failures, server errors and unexpected responses', async () => {
    const offline = fetchStores({
      baseUrl: 'http://api.test',
      fetchImpl: async () => {
        throw new TypeError('Network request failed');
      },
    });
    await expect(offline).rejects.toMatchObject({ reason: 'network' });
    await expect(fetchStores({ baseUrl: 'http://api.test', fetchImpl: async () => jsonResponse(500, {}) })).rejects.toMatchObject({
      reason: 'server',
    });
    await expect(
      fetchStores({ baseUrl: 'http://api.test', fetchImpl: async () => jsonResponse(200, { error: 'nope' }) }),
    ).rejects.toMatchObject({ reason: 'bad-response' });
  });

  it('times out when the backend does not answer', async () => {
    const hang = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    await expect(fetchStores({ baseUrl: 'http://api.test', timeoutMs: 10, fetchImpl: hang })).rejects.toMatchObject({
      reason: 'timeout',
    });
  });
});

describe('#13 parseStore', () => {
  it('keeps stores without an address or coordinates', () => {
    expect(parseStore({ id: 's1', name: 'Kiosk' })).toEqual({ id: 's1', name: 'Kiosk', latitude: null, longitude: null, address: null });
  });
});
