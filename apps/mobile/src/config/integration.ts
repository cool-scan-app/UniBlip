/**
 * Where the app finds the backend, and the development switches.
 *
 * Optional settings in `apps/mobile/.env.local` (gitignored); restart Expo after changing:
 *   EXPO_PUBLIC_API_URL=http://192.168.1.10:8000/api/v1   backend API base (default: see getApiBaseUrl)
 *   EXPO_PUBLIC_CATALOG_SOURCE=mock   use built-in demo products instead of the backend
 *   EXPO_PUBLIC_DEV_MOCK_STORE=1      start with a demo store selected (dev builds only)
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { createApiProductCatalog, createMockProductCatalog, type ProductCatalog } from '@/features/barcode-scanning/product-catalog';
import type { Store } from '@/features/store-selection/active-store';

const API_PORT = 8000;
const API_PATH = '/api/v1';

/**
 * Base URL of the backend API, always ending in `/api/v1` and without a trailing slash.
 *
 * On a phone, "localhost" is the phone itself, so in development we reuse the
 * host that serves the JS bundle (your PC's LAN IP), e.g. http://192.168.0.100:8000/api/v1.
 */
export function getApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured) {
    // Accept both "http://host:8000" and "http://host:8000/api/v1".
    const base = configured.replace(/\/+$/, '');
    return base.endsWith(API_PATH) ? base : `${base}${API_PATH}`;
  }
  if (Platform.OS === 'web') return `http://localhost:${API_PORT}${API_PATH}`;
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host || 'localhost'}:${API_PORT}${API_PATH}`;
}

/** Real backend catalog by default; demo products only when explicitly requested. */
export const catalogSource: 'api' | 'mock' = process.env.EXPO_PUBLIC_CATALOG_SOURCE === 'mock' ? 'mock' : 'api';

export function createProductCatalog(): ProductCatalog {
  return catalogSource === 'api' ? createApiProductCatalog({ baseUrl: getApiBaseUrl() }) : createMockProductCatalog();
}

const MOCK_STORE: Store = {
  id: 'dev-mock-store',
  name: 'Dev Mock Store',
  latitude: 60.4518,
  longitude: 22.2666,
};

/** Demo store to preselect in development (only with EXPO_PUBLIC_DEV_MOCK_STORE=1). */
export const devInitialStore: Store | null =
  __DEV__ && process.env.EXPO_PUBLIC_DEV_MOCK_STORE === '1' ? MOCK_STORE : null;
