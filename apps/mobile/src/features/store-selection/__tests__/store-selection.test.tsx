import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import HomeScreen from '@/app/index';
import ScanRoute from '@/app/scan';
import type { CartBackend } from '@/features/cart/cart-backend';
import { CartProvider } from '@/features/cart/cart-gateway';

import { ActiveStoreProvider, formatStoreAddress, isValidStore, useActiveStore, type Store } from '../active-store';
import { StoreSelectionScreen } from '../components/store-selection-screen';
import { StoreListError } from '../store-api';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
    navigate: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

const cittari: Store = {
  id: 'cittari',
  name: 'Citymarket Kupittaa',
  latitude: 60.44,
  longitude: 22.28,
  address: { street: 'Uudenmaankatu', streetNr: '19', city: 'Turku', postalCode: '20700' },
};
const ikea: Store = { id: 'ikea', name: 'IKEA Raisio', latitude: 60.49, longitude: 22.22, address: null };

/** Shows the active store so tests can observe it. */
function ActiveStoreProbe() {
  const { activeStore } = useActiveStore();
  return <>{activeStore ? <ActiveStoreName name={activeStore.name} /> : null}</>;
}
function ActiveStoreName({ name }: { name: string }) {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return <Text testID="active-store">{name}</Text>;
}

const unusedCartBackend: CartBackend = {
  scanProduct: async () => ({ status: 'not-found' }),
  setQuantity: async ({ quantity }) => ({ status: 'updated', quantity }),
  removeProduct: async () => ({ status: 'removed' }),
};

function Providers({ children, initialStore = null }: { children: ReactNode; initialStore?: Store | null }) {
  return (
    <ActiveStoreProvider initialStore={initialStore}>
      <CartProvider backend={unusedCartBackend}>
        {children}
        <ActiveStoreProbe />
      </CartProvider>
    </ActiveStoreProvider>
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('#15 active store state', () => {
  const wrapper = ({ children }: { children: ReactNode }) => <ActiveStoreProvider>{children}</ActiveStoreProvider>;

  it('starts without a store, then selects, changes and clears it', async () => {
    const { result } = await renderHook(() => useActiveStore(), { wrapper });
    expect(result.current.activeStore).toBeNull();

    await act(async () => result.current.setActiveStore(cittari));
    expect(result.current.activeStore).toEqual(cittari);

    await act(async () => result.current.setActiveStore(ikea));
    expect(result.current.activeStore).toEqual(ikea);

    await act(async () => result.current.clearActiveStore());
    expect(result.current.activeStore).toBeNull();
  });

  it('ignores invalid stores', async () => {
    const { result } = await renderHook(() => useActiveStore(), { wrapper });
    await act(async () => result.current.setActiveStore(cittari));
    await act(async () => result.current.setActiveStore({ id: ' ', name: 'Broken' }));
    expect(result.current.activeStore).toEqual(cittari);
    expect(isValidStore({ id: 'x', name: '' })).toBe(false);
  });

  it('formats addresses for display', () => {
    expect(formatStoreAddress(cittari)).toBe('Uudenmaankatu 19, 20700 Turku');
    expect(formatStoreAddress(ikea)).toBeNull();
  });
});

describe('#16 store selection screen', () => {
  it('shows a loading state, then the stores from the API', async () => {
    const pending = deferred<Store[]>();
    await render(
      <Providers>
        <StoreSelectionScreen loadStores={() => pending.promise} />
      </Providers>,
    );
    expect(screen.getByText('Loading stores…')).toBeOnTheScreen();

    await act(async () => pending.resolve([cittari, ikea]));

    expect(screen.queryByText('Loading stores…')).toBeNull();
    expect(screen.getByText('Citymarket Kupittaa')).toBeOnTheScreen();
    expect(screen.getByText('Uudenmaankatu 19, 20700 Turku')).toBeOnTheScreen();
    expect(screen.getByText('IKEA Raisio')).toBeOnTheScreen();
  });

  it('makes the picked store active and returns to the previous screen', async () => {
    await render(
      <Providers>
        <StoreSelectionScreen loadStores={async () => [cittari, ikea]} />
      </Providers>,
    );
    await act(async () => fireEvent.press(screen.getByTestId('store-ikea')));

    expect(screen.getByTestId('active-store')).toHaveTextContent('IKEA Raisio');
    expect(router.back).toHaveBeenCalledTimes(1);
    // Never stacks a second home screen on top of the first.
    expect(router.push).not.toHaveBeenCalled();
  });

  it('marks the current store and lets the customer change it', async () => {
    await render(
      <Providers initialStore={cittari}>
        <StoreSelectionScreen loadStores={async () => [cittari, ikea]} />
      </Providers>,
    );
    expect(screen.getByText('Current store')).toBeOnTheScreen();
    expect(screen.getByLabelText('Citymarket Kupittaa, Uudenmaankatu 19, 20700 Turku, current store')).toBeOnTheScreen();

    await act(async () => fireEvent.press(screen.getByTestId('store-ikea')));
    expect(screen.getByTestId('active-store')).toHaveTextContent('IKEA Raisio');
  });

  it('filters stores by name and shows when no store matches', async () => {
    await render(
      <Providers initialStore={cittari}>
        <StoreSelectionScreen loadStores={async () => [cittari, ikea]} />
      </Providers>,
    );
    await act(async () => fireEvent.changeText(screen.getByLabelText('Search stores'), 'ikea'));
    expect(screen.getByText('IKEA Raisio')).toBeOnTheScreen();
    expect(screen.queryByTestId('store-cittari')).toBeNull();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Search stores'), 'missing'));
    expect(screen.getByText('No matching stores')).toBeOnTheScreen();
  });

  it('shows an empty state with a refresh button', async () => {
    const loadStores = jest.fn(async () => [] as Store[]);
    await render(
      <Providers>
        <StoreSelectionScreen loadStores={loadStores} />
      </Providers>,
    );
    expect(screen.getByText('No stores available yet')).toBeOnTheScreen();

    await act(async () => fireEvent.press(screen.getByText('Refresh')));
    expect(loadStores).toHaveBeenCalledTimes(2);
  });

  it('shows an error with a retry that recovers', async () => {
    let fail = true;
    await render(
      <Providers>
        <StoreSelectionScreen
          loadStores={async () => {
            if (fail) throw new StoreListError("Couldn't reach UniBlip. Check your internet connection.", 'network');
            return [cittari];
          }}
        />
      </Providers>,
    );
    expect(screen.getByText("Couldn't load stores")).toBeOnTheScreen();
    expect(screen.getByText("Couldn't reach UniBlip. Check your internet connection.")).toBeOnTheScreen();
    // An error never leaves a store selected by accident.
    expect(screen.queryByTestId('active-store')).toBeNull();

    fail = false;
    await act(async () => fireEvent.press(screen.getByText('Try again')));
    expect(screen.getByText('Citymarket Kupittaa')).toBeOnTheScreen();
  });

  it('goes back with the back button', async () => {
    await render(
      <Providers>
        <StoreSelectionScreen loadStores={async () => [cittari]} />
      </Providers>,
    );
    await act(async () => fireEvent.press(screen.getByLabelText('Back')));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

describe('#13/#14 shopping is blocked until a store is active', () => {
  it('without a store, Scan opens the guidance screen and leads to the store picker', async () => {
    await render(
      <Providers>
        <HomeScreen />
      </Providers>,
    );
    expect(screen.getByText('Choose a store...')).toBeOnTheScreen();
    expect(screen.getByText('Scan').parent).toHaveStyle({ backgroundColor: '#FFFFFF' });

    await act(async () => fireEvent.press(screen.getByLabelText('Scan products')));
    expect(router.navigate).toHaveBeenCalledWith('/scan');
  });

  it('shows store guidance instead of starting the camera when no store is selected', async () => {
    await render(
      <Providers>
        <ScanRoute />
      </Providers>,
    );
    expect(screen.getByText('Select a Store First')).toBeOnTheScreen();
    expect(screen.getByText('Scan').parent).toHaveStyle({ backgroundColor: '#F1F5F9', borderRadius: 50 });
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Choose a store' })));
    expect(router.push).toHaveBeenCalledWith('/store-picker');
  });

  it('with a store, the home screen shows it and Scan opens the scanner', async () => {
    await render(
      <Providers initialStore={cittari}>
        <HomeScreen />
      </Providers>,
    );
    expect(screen.getByTestId('store-selector')).toHaveTextContent('Citymarket Kupittaa');
    expect(screen.getByLabelText('Current store: Citymarket Kupittaa. Change store')).toBeOnTheScreen();

    await act(async () => fireEvent.press(screen.getByLabelText('Scan products')));
    expect(router.navigate).toHaveBeenCalledWith('/scan');
  });

  it('the store button opens the store picker', async () => {
    await render(
      <Providers>
        <HomeScreen />
      </Providers>,
    );
    await act(async () => fireEvent.press(screen.getByTestId('store-selector')));
    expect(router.push).toHaveBeenCalledWith('/store-picker');
  });
});
