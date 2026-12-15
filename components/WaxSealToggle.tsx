/**
 * Animated Gold Wax Seal Toggle
 * Replaces standard toggles with an animated gold wax seal / ink checkmark
 * when permissions are granted. Features a spring-loaded stamping animation.
 */

import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

interface WaxSealToggleProps {
  granted: boolean;
  size?: number;
  animationDelay?: number;
}

const Journal = {
  gold: '#D4A547',
  goldLight: '#E8C878',
  goldDark: '#B8893A',
  success: '#34C759',
} as const;

export const WaxSealToggle: React.FC<WaxSealToggleProps> = ({
  granted,
  size = 48,
  animationDelay = 0,
}) => {
  const stampScale = useRef(new Animated.Value(granted ? 1 : 0)).current;
  const stampRotation = useRef(new Animated.Value(granted ? 0 : -30)).current;
  const sealOpacity = useRef(new Animated.Value(granted ? 1 : 0)).current;
  const checkScale = useRef(new Animated.Value(granted ? 1 : 0)).current;
  const rippleScale = useRef(new Animated.Value(0)).current;
  const rippleOpacity = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const prevGranted = useRef(granted);

  useEffect(() => {
    if (granted && !prevGranted.current) {
      // Trigger stamping animation with delay
      setTimeout(() => {
        // Haptic feedback for the "stamp"
        try {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        } catch {
          // Ignore
        }

        // Ripple effect
        rippleScale.setValue(0);
        rippleOpacity.setValue(0.6);
        Animated.parallel([
          Animated.timing(rippleScale, {
            toValue: 2.5,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(rippleOpacity, {
            toValue: 0,
            duration: 600,
            useNativeDriver: true,
          }),
        ]).start();

        // Stamp down animation (overshoot bounce)
        stampScale.setValue(2.2);
        stampRotation.setValue(-15);
        sealOpacity.setValue(1);

        Animated.parallel([
          Animated.spring(stampScale, {
            toValue: 1,
            tension: 120,
            friction: 6,
            useNativeDriver: true,
          }),
          Animated.spring(stampRotation, {
            toValue: 0,
            tension: 80,
            friction: 8,
            useNativeDriver: true,
          }),
        ]).start();

        // Checkmark pops in after seal lands
        setTimeout(() => {
          try {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          } catch {
            // Ignore
          }

          checkScale.setValue(0);
          Animated.spring(checkScale, {
            toValue: 1,
            tension: 200,
            friction: 10,
            useNativeDriver: true,
          }).start();

          // Start subtle pulse
          Animated.loop(
            Animated.sequence([
              Animated.timing(pulseAnim, {
                toValue: 1.05,
                duration: 2000,
                useNativeDriver: true,
              }),
              Animated.timing(pulseAnim, {
                toValue: 1,
                duration: 2000,
                useNativeDriver: true,
              }),
            ]),
          ).start();
        }, 200);
      }, animationDelay);
    } else if (!granted && prevGranted.current) {
      // Reverse animation
      Animated.parallel([
        Animated.timing(stampScale, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(sealOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(checkScale, { toValue: 0, duration: 150, useNativeDriver: true }),
      ]).start();
    }

    prevGranted.current = granted;
  }, [granted, stampScale, stampRotation, sealOpacity, checkScale, rippleScale, rippleOpacity, pulseAnim, animationDelay]);

  // Initialize granted state on mount
  useEffect(() => {
    if (granted) {
      // Start pulsing for already-granted permissions
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.05,
            duration: 2000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 2000,
            useNativeDriver: true,
          }),
        ]),
      ).start();
    }
  }, [granted, pulseAnim]);

  const sealSize = size;
  const halfSeal = sealSize / 2;

  return (
    <View style={[styles.container, { width: sealSize, height: sealSize }]}>
      {/* Ripple effect */}
      <Animated.View
        style={[
          styles.ripple,
          {
            width: sealSize,
            height: sealSize,
            borderRadius: halfSeal,
            opacity: rippleOpacity,
            transform: [{ scale: rippleScale }],
          },
        ]}
      />

      {/* Wax seal base */}
      <Animated.View
        style={[
          styles.sealBase,
          {
            width: sealSize,
            height: sealSize,
            borderRadius: halfSeal,
            opacity: sealOpacity,
            transform: [
              { scale: Animated.multiply(stampScale, pulseAnim) },
              {
                rotate: stampRotation.interpolate({
                  inputRange: [-30, 0],
                  outputRange: ['-30deg', '0deg'],
                }),
              },
            ],
          },
        ]}
      >
        {/* Gold gradient simulation with layers */}
        <View style={[styles.sealGradient, { borderRadius: halfSeal }]}>
          <View style={[styles.sealInner, { borderRadius: halfSeal - 3 }]}>
            {/* Checkmark */}
            <Animated.View style={{ transform: [{ scale: checkScale }] }}>
              <Ionicons
                name="checkmark"
                size={sealSize * 0.5}
                color="#FFFFFF"
              />
            </Animated.View>
          </View>
        </View>
      </Animated.View>

      {/* Ungrated state: empty circle */}
      {!granted && (
        <View
          style={[
            styles.emptyCircle,
            {
              width: sealSize,
              height: sealSize,
              borderRadius: halfSeal,
            },
          ]}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  ripple: {
    position: 'absolute',
    backgroundColor: Journal.gold,
  },
  sealBase: {
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: Journal.gold,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.4,
        shadowRadius: 8,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  sealGradient: {
    flex: 1,
    width: '100%',
    backgroundColor: Journal.gold,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: Journal.goldDark,
  },
  sealInner: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Journal.goldDark,
    margin: 3,
  },
  emptyCircle: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: 'rgba(212, 165, 71, 0.25)',
    borderStyle: 'dashed',
  },
});

export default WaxSealToggle;
