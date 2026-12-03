/**
 * Active store state (#15).
 *
 * The active store belongs to the shopping session: it is kept in memory while
 * the app is open and survives navigating between screens. Everything that is
 * store-specific reads it from here: the scanner guard and product lookups,
 * the per-store cart, and the store shown on the home screen.
 */
import { createContext, use, useState, type ReactNode } from 'react';

export type StoreAddress = {
  street: string;
  streetNr: string;
  city: string;
  postalCode: string;
};

/** A store as returned by `/api/v1/stores-addresses` (address may be missing). */
export type Store = {
  id: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
  address?: StoreAddress | null;
};

type ActiveStoreContextValue = {
  activeStore: Store | null;
  /** Make `store` the active store. Invalid stores are ignored. */
  setActiveStore: (store: Store) => void;
  clearActiveStore: () => void;
};

const ActiveStoreContext = createContext<ActiveStoreContextValue | null>(null);

export function ActiveStoreProvider({ initialStore = null, children }: { initialStore?: Store | null; children: ReactNode }) {
  const [activeStore, setActiveStoreState] = useState<Store | null>(isValidStore(initialStore) ? initialStore : null);

  const setActiveStore = (store: Store) => {
    if (isValidStore(store)) setActiveStoreState(store);
  };

  return (
    <ActiveStoreContext value={{ activeStore, setActiveStore, clearActiveStore: () => setActiveStoreState(null) }}>
      {children}
    </ActiveStoreContext>
  );
}

export function useActiveStore(): ActiveStoreContextValue {
  const value = use(ActiveStoreContext);
  if (!value) throw new Error('useActiveStore must be used inside <ActiveStoreProvider>');
  return value;
}

/** A store is valid for shopping when it has an id and a name (#14). */
export function isValidStore(store: Store | null | undefined): store is Store {
  return !!store && typeof store.id === 'string' && store.id.trim().length > 0 && typeof store.name === 'string' && store.name.trim().length > 0;
}

/** "Tehtaankatu 2, 20500 Turku", or null when the store has no address. */
export function formatStoreAddress(store: Store): string | null {
  const a = store.address;
  if (!a) return null;
  const street = [a.street, a.streetNr].filter(Boolean).join(' ');
  const city = [a.postalCode, a.city].filter(Boolean).join(' ');
  return [street, city].filter(Boolean).join(', ') || null;
}
