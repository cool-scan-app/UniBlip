/**
 * Where the session token is kept between app starts.
 *
 * iOS/Android: expo-secure-store (Keychain / Keystore).
 * Web: expo-secure-store is not available, so `localStorage`, or memory when
 * that is blocked (e.g. some private browsing modes).
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { createMemoryTokenStorage, type TokenStorage } from './session-client';

const TOKEN_KEY = 'uniblip.session-token';

export function createTokenStorage(): TokenStorage {
  if (Platform.OS !== 'web') {
    return {
      get: () => SecureStore.getItemAsync(TOKEN_KEY),
      set: (token) => SecureStore.setItemAsync(TOKEN_KEY, token),
      clear: () => SecureStore.deleteItemAsync(TOKEN_KEY),
    };
  }

  try {
    const storage = globalThis.localStorage;
    if (!storage) return createMemoryTokenStorage();
    return {
      get: async () => storage.getItem(TOKEN_KEY),
      set: async (token) => storage.setItem(TOKEN_KEY, token),
      clear: async () => storage.removeItem(TOKEN_KEY),
    };
  } catch {
    return createMemoryTokenStorage();
  }
}
