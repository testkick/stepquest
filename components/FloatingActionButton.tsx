/**
 * Premium Floating Action Button Component
 * Clean HUD-integrated icons without visible square backing.
 * Icons float directly on the map with text-shadow for legibility,
 * maintaining a premium, high-end operative aesthetic.
 *
 * Smooth spring animations and haptic feedback on press.
 */

import React from 'react';
import { TouchableOpacity, Text, View, StyleSheet, Platform } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Colors, Spacing } from '@/constants/theme';

interface FloatingActionButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label?: string;
  onPress: () => void;
  position: 'left' | 'right';
  bottom: number;
  color?: string;
  size?: 'small' | 'medium' | 'large';
}

export const FloatingActionButton: React.FC<FloatingActionButtonProps> = ({
  icon,
  label,
  onPress,
  position,
  bottom,
  color = Colors.primary,
  size = 'medium',
}) => {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const sizeConfig = {
    small: { width: 44, height: 44, iconSize: 22 },
    medium: { width: 56, height: 56, iconSize: 26 },
    large: { width: 64, height: 64, iconSize: 30 },
  };

  const config = sizeConfig[size];

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const handlePress = async () => {
    // Haptic feedback
    if (Platform.OS !== 'web') {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }

    // Press animation with spring bounce
    scale.value = withSequence(
      withTiming(0.88, { duration: 100 }),
      withSpring(1, {
        damping: 12,
        stiffness: 300,
      })
    );

    // Subtle opacity pulse
    opacity.value = withSequence(
      withTiming(0.8, { duration: 100 }),
      withTiming(1, { duration: 200 })
    );

    onPress();
  };

  const positionStyle = position === 'left'
    ? { left: Spacing.md }
    : { right: Spacing.md };

  return (
    <Animated.View
      style={[
        styles.container,
        positionStyle,
        { bottom, width: config.width, height: config.height },
        animatedStyle,
      ]}
    >
      <TouchableOpacity
        onPress={handlePress}
        activeOpacity={0.7}
        style={styles.touchable}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <View style={styles.iconContainer}>
          {/* Icon with text shadow for map legibility – no visible backing */}
          <Ionicons
            name={icon}
            size={config.iconSize}
            color={color}
            style={styles.iconShadow}
          />

          {/* Optional label */}
          {label && (
            <Text style={[styles.label, { color }]} numberOfLines={1}>
              {label}
            </Text>
          )}
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    zIndex: 100,
  },
  touchable: {
    width: '100%',
    height: '100%',
  },
  iconContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconShadow: {
    // Text shadow provides icon legibility against any map background
    // without needing a visible container/box
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  label: {
    marginTop: 2,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
