import * as SplashScreen from 'expo-splash-screen';
import { Stack } from 'expo-router';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { devInitialStore } from '@/config/integration';
import { CartProvider } from '@/features/cart/cart-gateway';
import { ActiveStoreProvider } from '@/features/store-selection/active-store';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <ActiveStoreProvider initialStore={devInitialStore}>
      <CartProvider>
        <AnimatedSplashOverlay />
        <RootStack />
      </CartProvider>
    </ActiveStoreProvider>
  );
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
