/**
 * Makes the app's single `SessionClient` available to the cart. Placed outside
 * `CartProvider` in the root layout.
 *
 * It never starts a session by itself (that happens on the first scan). When a
 * token from an earlier app start exists, it is checked with `GET /session` on
 * start-up and whenever the app returns to the foreground, which also keeps the
 * session alive. An expired token is dropped; the next scan starts a new session.
 */
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { getApiBaseUrl } from '@/config/integration';

import { createSessionClient, type SessionClient } from './session-client';
import { createTokenStorage } from './token-storage';

const SessionContext = createContext<SessionClient | null>(null);

export function SessionProvider({ client, children }: { client?: SessionClient; children: ReactNode }) {
  const [session] = useState(
    () => client ?? createSessionClient({ baseUrl: getApiBaseUrl(), storage: createTokenStorage() }),
  );

  useEffect(() => {
    void session.refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void session.refresh();
    });
    return () => subscription.remove();
  }, [session]);

  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): SessionClient {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}
