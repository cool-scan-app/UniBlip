import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatStoreAddress, type Store } from '@/features/store-selection/active-store';

type StoreProps = {
  store: Store;
  selected: boolean;
  onPress: () => void;
};

/** One store in the store list (#16). Selected state uses an icon and text, not colour alone. */
export default function StoreCard({ store, selected, onPress }: StoreProps) {
  const address = formatStoreAddress(store);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${store.name}${address ? `, ${address}` : ''}${selected ? ', current store' : ''}`}
      testID={`store-${store.id}`}
      style={({ pressed }) => [styles.card, selected && styles.selectedCard, pressed && styles.pressed]}>
      <View style={styles.texts}>
        <Text style={styles.name}>{store.name}</Text>
        {address ? <Text style={styles.address}>{address}</Text> : null}
        {selected ? <Text style={styles.current}>Current store</Text> : null}
      </View>
      <SymbolView
        name={
          selected
            ? { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }
            : { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }
        }
        size={24}
        tintColor="#203D5D"
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: '#FFFFFF',
  },
  selectedCard: {
    borderColor: '#203D5D',
  },
  pressed: {
    opacity: 0.7,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 17,
    fontWeight: '600',
    color: '#203D5D',
  },
  address: {
    fontSize: 14,
    color: '#4A6380',
  },
  current: {
    fontSize: 13,
    fontWeight: '600',
    color: '#203D5D',
  },
});
