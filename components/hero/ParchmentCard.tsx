/**
 * ParchmentCard
 * Reusable parchment-style RPG card with subtle shadows and aged texture
 */

import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

interface ParchmentCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  variant?: 'default' | 'dark' | 'gold';
}

export function ParchmentCard({ children, style, variant = 'default' }: ParchmentCardProps) {
  const gradients: Record<string, [string, string, string]> = {
    default: ['#F5EDDA', '#EDE0C4', '#E8D5B0'],
    dark:    ['#2A1E10', '#3D2C18', '#2E2010'],
    gold:    ['#4A3510', '#6B5020', '#4A3510'],
  };

  const borderColors: Record<string, string> = {
    default: 'rgba(160,120,60,0.35)',
    dark:    'rgba(200,168,78,0.4)',
    gold:    'rgba(200,168,78,0.7)',
  };

  const shadowColors: Record<string, string> = {
    default: 'rgba(80,50,20,0.25)',
    dark:    'rgba(0,0,0,0.5)',
    gold:    'rgba(200,168,78,0.3)',
  };

  return (
    <View
      style={[
        styles.outerContainer,
        {
          shadowColor: shadowColors[variant],
        },
        style,
      ]}
    >
      {/* Corner ornaments */}
      <View style={[styles.cornerTL, { borderColor: borderColors[variant] }]} />
      <View style={[styles.cornerTR, { borderColor: borderColors[variant] }]} />
      <View style={[styles.cornerBL, { borderColor: borderColors[variant] }]} />
      <View style={[styles.cornerBR, { borderColor: borderColors[variant] }]} />

      <LinearGradient
        colors={gradients[variant]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.gradient, { borderColor: borderColors[variant] }]}
      >
        {children}
      </LinearGradient>
    </View>
  );
}

const CORNER_SIZE = 10;

const styles = StyleSheet.create({
  outerContainer: {
    borderRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 6,
    position: 'relative',
  },
  gradient: {
    borderRadius: 12,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  cornerTL: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderRadius: 2,
    zIndex: 10,
  },
  cornerTR: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderRadius: 2,
    zIndex: 10,
  },
  cornerBL: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderRadius: 2,
    zIndex: 10,
  },
  cornerBR: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderRadius: 2,
    zIndex: 10,
  },
});
