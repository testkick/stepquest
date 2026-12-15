/**
 * Level-Up Celebration Overlay
 * High-impact celebratory UI with 60fps animations
 */

import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  TouchableOpacity,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { RPGTheme, LevelUpData } from '@/types/progression';

interface LevelUpOverlayProps {
  levelUpData: LevelUpData;
  onDismiss: () => void;
}

export default function LevelUpOverlay({ levelUpData, onDismiss }: LevelUpOverlayProps) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.5)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const particleAnims = useRef(
    Array.from({ length: 20 }, () => ({
      x: new Animated.Value(0),
      y: new Animated.Value(0),
      opacity: new Animated.Value(0),
    }))
  ).current;

  useEffect(() => {
    // Main entrance animation
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 50,
        friction: 7,
        useNativeDriver: true,
      }),
    ]).start();

    // Pulsing glow effect
    Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(glowAnim, {
          toValue: 0,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    ).start();

    // Particle animations
    particleAnims.forEach((particle, index) => {
      const angle = (index / particleAnims.length) * Math.PI * 2;
      const distance = 150;

      Animated.parallel([
        Animated.timing(particle.x, {
          toValue: Math.cos(angle) * distance,
          duration: 1500,
          delay: index * 50,
          useNativeDriver: true,
        }),
        Animated.timing(particle.y, {
          toValue: Math.sin(angle) * distance,
          duration: 1500,
          delay: index * 50,
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.timing(particle.opacity, {
            toValue: 1,
            duration: 300,
            delay: index * 50,
            useNativeDriver: true,
          }),
          Animated.timing(particle.opacity, {
            toValue: 0,
            duration: 1000,
            delay: 500,
            useNativeDriver: true,
          }),
        ]),
      ]).start();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const glowScale = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.1],
  });

  return (
    <View style={styles.container}>
      <BlurView intensity={100} tint="dark" style={styles.blur}>
        <Animated.View
          style={[
            styles.content,
            {
              opacity: fadeAnim,
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          {/* Particle effects */}
          {particleAnims.map((particle, index) => (
            <Animated.View
              key={index}
              style={[
                styles.particle,
                {
                  transform: [
                    { translateX: particle.x },
                    { translateY: particle.y },
                  ],
                  opacity: particle.opacity,
                },
              ]}
            >
              <View style={styles.particleDot} />
            </Animated.View>
          ))}

          {/* Main Level Display */}
          <Animated.View
            style={[
              styles.levelContainer,
              {
                transform: [{ scale: glowScale }],
              },
            ]}
          >
            <LinearGradient
              colors={[RPGTheme.levelPurple, RPGTheme.electric]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.levelGradient}
            >
              <View style={styles.levelInner}>
                <Text style={styles.levelUpText}>LEVEL UP!</Text>
                <Text style={styles.levelNumber}>{levelUpData.newLevel}</Text>
              </View>
            </LinearGradient>

            {/* Glow effect */}
            <Animated.View
              style={[
                styles.glowRing,
                {
                  opacity: glowAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.3, 0.8],
                  }),
                },
              ]}
            />
          </Animated.View>

          {/* Title */}
          <Text style={styles.titleText}>{levelUpData.newTitle}</Text>

          {/* Unlocks */}
          {levelUpData.unlocks.length > 0 ? (
            <View style={styles.unlocksContainer}>
              <Text style={styles.unlocksHeader}>🎉 New Unlocks</Text>
              {levelUpData.unlocks.map((unlock, index) => (
                <View key={index} style={styles.unlockItem}>
                  <Text style={styles.unlockText}>{unlock}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Continue Button */}
          <TouchableOpacity
            style={styles.continueButton}
            onPress={onDismiss}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={[RPGTheme.electric, RPGTheme.levelPurple]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.continueGradient}
            >
              <Text style={styles.continueText}>Continue</Text>
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10000,
  },
  blur: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  particle: {
    position: 'absolute',
    width: 8,
    height: 8,
  },
  particleDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: RPGTheme.xpGold,
    shadowColor: RPGTheme.xpGold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 8,
  },
  levelContainer: {
    position: 'relative',
    marginBottom: 32,
  },
  levelGradient: {
    width: 200,
    height: 200,
    borderRadius: 100,
    padding: 4,
  },
  levelInner: {
    flex: 1,
    backgroundColor: RPGTheme.midnight,
    borderRadius: 98,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelUpText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: RPGTheme.electric,
    letterSpacing: 2,
    marginBottom: 8,
  },
  levelNumber: {
    fontSize: 72,
    fontWeight: 'bold',
    color: 'white',
  },
  glowRing: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 3,
    borderColor: RPGTheme.levelPurple,
    top: -10,
    left: -10,
    shadowColor: RPGTheme.levelPurple,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 1,
    shadowRadius: 20,
  },
  titleText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 24,
    textAlign: 'center',
  },
  unlocksContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 16,
    padding: 20,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: RPGTheme.glassBorder,
    minWidth: 300,
  },
  unlocksHeader: {
    fontSize: 16,
    fontWeight: 'bold',
    color: RPGTheme.xpGold,
    marginBottom: 12,
    textAlign: 'center',
  },
  unlockItem: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  unlockText: {
    fontSize: 14,
    color: 'white',
    textAlign: 'center',
  },
  continueButton: {
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: RPGTheme.electric,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
  },
  continueGradient: {
    paddingHorizontal: 48,
    paddingVertical: 16,
  },
  continueText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'white',
    letterSpacing: 1,
  },
});
