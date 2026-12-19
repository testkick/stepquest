/**
 * Location-off mode (App Store guideline 5.1.5): the app stays fully usable
 * without Location Services. The user pans the map to pick where to explore;
 * a fixed centre pin marks the quest start point. "Turn on" asks iOS (if it
 * still can) or opens Settings.
 */

import React, { useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import * as ExpoLocation from 'expo-location';
import { Ionicons } from '@expo/vector-icons';

const INK = '#3B2A17';
const GOLD = '#C8A84E';

export function LocationOffBanner({ onGranted }: { onGranted: () => void }) {
  const turnOn = useCallback(async () => {
    try {
      const current = await ExpoLocation.getForegroundPermissionsAsync();
      if (current.canAskAgain && current.status !== 'granted') {
        const res = await ExpoLocation.requestForegroundPermissionsAsync();
        if (res.status === 'granted') { onGranted(); return; }
        if (res.canAskAgain) return;
      }
      if (current.status === 'granted') { onGranted(); return; }
      await Linking.openSettings();
    } catch {
      Linking.openSettings().catch(() => {});
    }
  }, [onGranted]);

  return (
    <View style={styles.banner} accessibilityRole="summary">
      <Ionicons name="navigate-circle-outline" size={22} color={GOLD} />
      <View style={styles.textCol}>
        <Text style={styles.title}>Location is off</Text>
        <Text style={styles.body}>Move the map to choose where to explore, then tap Get Quests.</Text>
      </View>
      <TouchableOpacity onPress={turnOn} style={styles.button} accessibilityRole="button" accessibilityLabel="Turn on location">
        <Text style={styles.buttonText}>Turn on</Text>
      </TouchableOpacity>
    </View>
  );
}

/** Fixed pin at the centre of the map: where quests will start. */
export function MapCenterPin() {
  return (
    <View pointerEvents="none" style={styles.pinWrap}>
      <View style={styles.pinLabel}>
        <Text style={styles.pinLabelText}>Quests start here</Text>
      </View>
      <Ionicons name="location-sharp" size={44} color={GOLD} style={styles.pinShadow} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 210,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(250, 245, 232, 0.97)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.45)',
    paddingVertical: 12,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  textCol: { flex: 1 },
  title: { color: INK, fontWeight: '700', fontSize: 14 },
  body: { color: '#6B5B45', fontSize: 13, marginTop: 2 },
  button: { backgroundColor: GOLD, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 },
  buttonText: { color: '#1E1608', fontWeight: '700', fontSize: 13 },
  pinWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: -70, // pin tip sits exactly on the map centre
    alignItems: 'center',
  },
  pinLabel: {
    backgroundColor: INK,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 4,
  },
  pinLabelText: { color: '#F5EBD3', fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  pinShadow: { textShadowColor: 'rgba(0,0,0,0.25)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 2 } },
});
