/**
 * ============================================================================
 * 🧭 BRASS RE-CENTER BUTTON
 * ============================================================================
 *
 * A small brass-styled button that appears ONLY when the user has manually
 * rotated or panned the map away from the heading-up orientation during
 * an active quest. Tapping it re-centers the camera on the user with
 * heading-up mode restored.
 *
 * Design: Compact brass circle with a compass-arrow icon, matching the
 * existing BrassCompass aesthetic. Fades in/out with spring animation.
 */

import React, { useEffect, useRef, memo } from 'react';
import {
  StyleSheet,
  TouchableOpacity,
  Platform,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';

interface RecenterButtonProps {
  /** Whether the button should be visible */
  isVisible: boolean;
  /** Callback when pressed — should re-center + re-enable heading follow */
  onPress: () => void;
}

export const RecenterButton = memo<RecenterButtonProps>(({ isVisible, onPress }) => {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: isVisible ? 1 : 0,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: isVisible ? 1 : 0.6,
        damping: 14,
        stiffness: 150,
        useNativeDriver: true,
      }),
    ]).start();
  }, [isVisible, fadeAnim, scaleAnim]);

  // Don't render if invisible (save touch target overhead)
  if (!isVisible) return null;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: fadeAnim,
          transform: [{ scale: scaleAnim }],
        },
      ]}
      pointerEvents={isVisible ? 'auto' : 'none'}
    >
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.7}
        style={styles.button}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons
          name="navigate"
          size={16}
          color={Colors.gold}
        />
      </TouchableOpacity>
    </Animated.View>
  );
});

RecenterButton.displayName = 'RecenterButton';

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.parchment,
    borderWidth: 1.5,
    borderColor: Colors.goldDark,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1.5 },
        shadowOpacity: 0.2,
        shadowRadius: 3,
      },
      android: {
        elevation: 3,
      },
    }),
  },
});
