import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { useState, type ReactNode } from 'react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { createCartBackend, devInitialStore } from '@/config/integration';
import { CartProvider } from '@/features/cart/cart-gateway';
import { SessionProvider, useSession } from '@/features/session/session-provider';
import { ActiveStoreProvider, isValidStore, useActiveStore } from '@/features/store-selection/active-store';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <ActiveStoreProvider initialStore={devInitialStore}>
      <SessionProvider>
        <AppCartProvider>
          <AnimatedSplashOverlay />
          <RootStack />
        </AppCartProvider>
      </SessionProvider>
    </ActiveStoreProvider>
  );
}

/** The cart, backed by the server cart of the app's session (created on the first scan). */
function AppCartProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const [backend] = useState(() => createCartBackend(session));
  return <CartProvider backend={backend}>{children}</CartProvider>;
}

function RootStack() {
  const { activeStore } = useActiveStore();

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="cart" />
      {/* Scanning requires an active store (issues #14, #20). */}
      <Stack.Protected guard={isValidStore(activeStore)}>
        <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
      </Stack.Protected>
      <Stack.Screen name="store-picker" />
    </Stack>
  );
}
