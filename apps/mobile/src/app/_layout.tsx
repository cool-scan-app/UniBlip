import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';
import { useState, type ReactNode } from 'react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { createCartBackend, devInitialStore } from '@/config/integration';
import { CartProvider } from '@/features/cart/cart-gateway';
import { SessionProvider, useSession } from '@/features/session/session-provider';
import { ActiveStoreProvider } from '@/features/store-selection/active-store';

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
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="cart" />
      <Stack.Screen name="checkout" />
      {/* Not a modal: the navigation bar can open other screens from it. */}
      <Stack.Screen name="scan" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="store-picker" />
    </Stack>
  );
}
