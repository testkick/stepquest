/**
 * SanctumButton — Circular metallic button that opens the Vitality Sanctum.
 *
 * Features:
 *  - Circular brass/metallic appearance with engraved border detail
 *  - Pulsing heart icon (breathing animation)
 *  - Status light: steady glow (synced) vs flickering/dim (disconnected)
 *  - 'Mechanical shutter' transition hint on press
 *  - Heavy haptic on press
 */

import React, { useEffect, useRef } from 'react';
import {
  TouchableOpacity,
  StyleSheet,
  Animated,
  View,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { usePermissionStatus } from '@/hooks/usePermissionStatus';

interface SanctumButtonProps {
  onPress: () => void;
}

export function SanctumButton({ onPress }: SanctumButtonProps) {
  const { health, location, isPending, isChecking } = usePermissionStatus();

  // Heart breathing animation
  const heartScale = useRef(new Animated.Value(1)).current;
  const heartOpacity = useRef(new Animated.Value(0.9)).current;

  // Status light animation
  const statusGlow = useRef(new Animated.Value(1)).current;
  const statusOpacity = useRef(new Animated.Value(1)).current;

  // Entry animation
  const entryScale = useRef(new Animated.Value(0.6)).current;
  const entryOpacity = useRef(new Animated.Value(0)).current;

  const isSynced = (isPending || isChecking) ? true : (health && location);

  // Heart pulse — breathes slowly
  useEffect(() => {
    const breathe = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(heartScale, { toValue: 1.18, duration: 900, useNativeDriver: true }),
          Animated.timing(heartOpacity, { toValue: 1, duration: 900, useNativeDriver: true }),
        ]),
        Animated.parallel([
          Animated.timing(heartScale, { toValue: 0.92, duration: 900, useNativeDriver: true }),
          Animated.timing(heartOpacity, { toValue: 0.7, duration: 900, useNativeDriver: true }),
        ]),
      ])
    );
    breathe.start();
    return () => breathe.stop();
  }, [heartScale, heartOpacity]);

  // Status light: steady glow if synced, flickering if not
  useEffect(() => {
    if (isSynced) {
      statusOpacity.setValue(1);
      const glow = Animated.loop(
        Animated.sequence([
          Animated.timing(statusGlow, { toValue: 1.4, duration: 1200, useNativeDriver: true }),
          Animated.timing(statusGlow, { toValue: 0.8, duration: 1200, useNativeDriver: true }),
        ])
      );
      glow.start();
      return () => glow.stop();
    } else {
      // Flicker for disconnected
      const flicker = Animated.loop(
        Animated.sequence([
          Animated.timing(statusOpacity, { toValue: 0.2, duration: 120, useNativeDriver: true }),
          Animated.timing(statusOpacity, { toValue: 0.8, duration: 80, useNativeDriver: true }),
          Animated.timing(statusOpacity, { toValue: 0.1, duration: 150, useNativeDriver: true }),
          Animated.timing(statusOpacity, { toValue: 0.7, duration: 200, useNativeDriver: true }),
          Animated.timing(statusOpacity, { toValue: 0.3, duration: 400, useNativeDriver: true }),
          Animated.timing(statusOpacity, { toValue: 0.6, duration: 600, useNativeDriver: true }),
        ])
      );
      flicker.start();
      return () => flicker.stop();
    }
  }, [isSynced, statusGlow, statusOpacity]);

  // Entry animation
  useEffect(() => {
    Animated.parallel([
      Animated.spring(entryScale, { toValue: 1, tension: 60, friction: 8, useNativeDriver: true }),
      Animated.timing(entryOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
    ]).start();
  }, [entryScale, entryOpacity]);

  const handlePress = async () => {
    if (Platform.OS !== 'web') {
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      } catch { /* ignore */ }
    }
    onPress();
  };

  const statusColor = isSynced ? '#4CD964' : '#FF6B35';

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: entryOpacity,
          transform: [{ scale: entryScale }],
        },
      ]}
    >
      <TouchableOpacity
        onPress={handlePress}
        activeOpacity={0.78}
        style={styles.touchable}
      >
        {/* Outer ring — engraved detail */}
        <View style={styles.outerRing}>
          {/* Inner metallic disc */}
          <LinearGradient
            colors={['#4a3a1a', '#2e2210', '#5a4820', '#3a2d14', '#c8a84e', '#8a6e2e', '#3a2d14']}
            start={{ x: 0.15, y: 0.1 }}
            end={{ x: 0.85, y: 0.9 }}
            style={styles.disc}
          >
            {/* Engraved circle inset */}
            <View style={styles.engravedRing}>
              {/* Heart icon */}
              <Animated.View
                style={{
                  transform: [{ scale: heartScale }],
                  opacity: heartOpacity,
                }}
              >
                <Ionicons
                  name="heart"
                  size={22}
                  color="#C8A84E"
                  style={styles.heartIcon}
                />
              </Animated.View>
            </View>

            {/* Status light — bottom-right of disc */}
            <View style={styles.statusLightWrap}>
              <Animated.View
                style={[
                  styles.statusLightGlow,
                  {
                    backgroundColor: statusColor,
                    transform: [{ scale: isSynced ? statusGlow : 1 }],
                    opacity: isSynced ? 0.35 : 0.2,
                  },
                ]}
              />
              <Animated.View
                style={[
                  styles.statusLight,
                  {
                    backgroundColor: statusColor,
                    opacity: statusOpacity,
                  },
                ]}
              />
            </View>
          </LinearGradient>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const BUTTON_SIZE = 52;
const OUTER_RING_SIZE = BUTTON_SIZE + 6;

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  touchable: {
    width: OUTER_RING_SIZE,
    height: OUTER_RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerRing: {
    width: OUTER_RING_SIZE,
    height: OUTER_RING_SIZE,
    borderRadius: OUTER_RING_SIZE / 2,
    borderWidth: 2,
    borderColor: 'rgba(200, 168, 78, 0.55)',
    backgroundColor: 'rgba(20, 14, 6, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#C8A84E',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.4,
        shadowRadius: 8,
      },
      android: { elevation: 8 },
    }),
  },
  disc: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.3)',
  },
  engravedRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  heartIcon: {
    textShadowColor: 'rgba(200, 168, 78, 0.8)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  statusLightWrap: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusLightGlow: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  statusLight: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
