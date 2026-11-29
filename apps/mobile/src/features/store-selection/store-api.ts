/**
 * Loads the list of stores from the backend (#16).
 *   GET {apiBase}/stores-addresses
 *   200 -> [{ id, name, latitude, longitude, street, streetNr, city, postalCode }]
 */
import type { Store } from './active-store';

export class StoreListError extends Error {
  constructor(message: string, readonly reason: 'network' | 'timeout' | 'server' | 'bad-response' | 'aborted') {
    super(message);
    this.name = 'StoreListError';
  }
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export async function fetchStores({
  baseUrl,
  signal,
  timeoutMs = 8000,
  fetchImpl = fetch,
}: {
  baseUrl: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}): Promise<Store[]> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const forwardAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', forwardAbort);

  let response: Response;
  try {
    response = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}/stores-addresses`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
  } catch {
    if (timedOut) throw new StoreListError('Loading stores took too long.', 'timeout');
    if (signal?.aborted) throw new StoreListError('Loading stores was cancelled.', 'aborted');
    throw new StoreListError("Couldn't reach UniBlip. Check your internet connection.", 'network');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }

  if (!response.ok) throw new StoreListError(`The store list isn't available right now (${response.status}).`, 'server');

  const body: unknown = await response.json().catch(() => undefined);
  if (!Array.isArray(body)) throw new StoreListError('The store list came back in an unexpected format.', 'bad-response');

  // Skip individual broken rows instead of failing the whole list.
  return body
    .map(parseStore)
    .filter((store): store is Store => store !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function parseStore(value: unknown): Store | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== 'string' || !v.id.trim() || typeof v.name !== 'string' || !v.name.trim()) return null;

  const coordinate = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : null);
  const text = (s: unknown) => (typeof s === 'string' ? s.trim() : '');
  const hasAddress = typeof v.street === 'string' || typeof v.city === 'string';

  return {
    id: v.id,
    name: v.name.trim(),
    latitude: coordinate(v.latitude),
    longitude: coordinate(v.longitude),
    address: hasAddress
      ? { street: text(v.street), streetNr: text(v.streetNr), city: text(v.city), postalCode: text(v.postalCode) }
      : null,
  };
}
