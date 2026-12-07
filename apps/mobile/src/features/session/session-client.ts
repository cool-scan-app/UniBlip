/**
 * Anonymous backend session (see apps/api/session-and-cart-plan.md).
 *
 * The session is created lazily, on the first write to the cart: users who only
 * browse stores never get one. The token is kept between app starts (see
 * `token-storage.ts`) and sent as `Authorization: Bearer <token>`.
 *
 * Backend contract (mounted under `/api/v1`, which is part of `baseUrl`):
 *   POST {baseUrl}/session  -> 201 { token, expiresAt }   (the token is only returned here)
 *   GET  {baseUrl}/session  -> 200 { expiresAt } | 401     (also extends the expiry)
 * A session expires 30 minutes after it was last used; any authed request extends it.
 */

export interface TokenStorage {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}

export class SessionError extends Error {
  constructor(
    message: string,
    readonly reason: 'network' | 'timeout' | 'server' | 'bad-response',
  ) {
    super(message);
    this.name = 'SessionError';
  }
}

export type SessionStatus = 'active' | 'none' | 'unknown';

export interface SessionClient {
  /** Returns the current token, or starts a session. Parallel callers share one request. */
  ensureSession(): Promise<string>;
  /**
   * `fetch` for `{baseUrl}{path}` with the session token. On a 401 the token is
   * dropped, a new session is started and the request is sent once more.
   */
  authedFetch(path: string, init?: RequestInit): Promise<Response>;
  /**
   * Checks the stored token with `GET /session` (which also extends it). Never
   * starts a session. `none` = no valid session, `unknown` = could not check.
   */
  refresh(): Promise<SessionStatus>;
}

type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_TIMEOUT_MS = 8000;

export function createMemoryTokenStorage(initial: string | null = null): TokenStorage {
  let token = initial;
  return {
    get: async () => token,
    set: async (value) => {
      token = value;
    },
    clear: async () => {
      token = null;
    },
  };
}

export function createSessionClient({
  baseUrl,
  storage = createMemoryTokenStorage(),
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: {
  baseUrl: string;
  storage?: TokenStorage;
  fetchImpl?: FetchImpl;
  timeoutMs?: number;
}): SessionClient {
  const base = baseUrl.replace(/\/+$/, '');
  let token: string | null = null;
  let loading: Promise<void> | null = null;
  let creating: Promise<string> | null = null;

  /** Reads the stored token once. Storage failures just mean "no stored token". */
  function loadStoredToken(): Promise<void> {
    loading ??= storage
      .get()
      .then((stored) => {
        token ??= stored || null;
      })
      .catch(() => {});
    return loading;
  }

  /** Forgets `failed` unless a newer token has already replaced it. */
  function discard(failed: string) {
    if (token !== failed) return;
    token = null;
    storage.clear().catch(() => {});
  }

  async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(url, { ...init, signal: controller.signal });
    } catch {
      throw controller.signal.aborted
        ? new SessionError('Starting a session took too long.', 'timeout')
        : new SessionError('Could not reach the server to start a session.', 'network');
    } finally {
      clearTimeout(timer);
    }
  }

  async function createSession(): Promise<string> {
    const response = await fetchWithTimeout(`${base}/session`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new SessionError(`The server could not start a session (${response.status}).`, 'server');
    }
    const body: unknown = await response.json().catch(() => undefined);
    const created = (body as { token?: unknown } | undefined)?.token;
    if (typeof created !== 'string' || !created) {
      throw new SessionError('The server sent an unexpected session response.', 'bad-response');
    }
    token = created;
    // Losing the stored copy only costs a new session after a restart.
    storage.set(created).catch(() => {});
    return created;
  }

  async function ensureSession(): Promise<string> {
    await loadStoredToken();
    if (token) return token;
    creating ??= createSession().finally(() => {
      creating = null;
    });
    return creating;
  }

  function withToken(init: RequestInit | undefined, value: string): RequestInit {
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${value}`);
    return { ...init, headers };
  }

  async function authedFetch(path: string, init?: RequestInit): Promise<Response> {
    const url = `${base}${path}`;
    const used = await ensureSession();
    const response = await fetchImpl(url, withToken(init, used));
    if (response.status !== 401) return response;

    // Expired or unknown session: start a new one and try once more.
    discard(used);
    const fresh = await ensureSession();
    return fetchImpl(url, withToken(init, fresh));
  }

  async function refresh(): Promise<SessionStatus> {
    await loadStoredToken();
    const current = token;
    if (!current) return 'none';

    let response: Response;
    try {
      response = await fetchWithTimeout(`${base}/session`, withToken({ headers: { Accept: 'application/json' } }, current));
    } catch {
      return 'unknown';
    }
    if (response.status === 401) {
      discard(current);
      return 'none';
    }
    return response.ok ? 'active' : 'unknown';
  }

  return { ensureSession, authedFetch, refresh };
}
