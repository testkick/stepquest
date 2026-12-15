/**
 * WorldBackground
 * Dynamic immersive background that evolves based on step progress
 * Zones: Village → Forest Trail → Mountain Pass → Ancient Ruins → Celestial Peak
 */

import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Dimensions, Animated } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Rect, Ellipse, G, Defs, RadialGradient, Stop } from 'react-native-svg';

const { width, height } = Dimensions.get('window');

export type WorldZone = 'village' | 'forest' | 'mountain' | 'ruins' | 'celestial';

interface WorldBackgroundProps {
  steps: number;
  dailyGoal?: number;
}

function getZone(steps: number, dailyGoal: number): WorldZone {
  const pct = steps / dailyGoal;
  if (pct < 0.15) return 'village';
  if (pct < 0.35) return 'forest';
  if (pct < 0.6) return 'mountain';
  if (pct < 0.85) return 'ruins';
  return 'celestial';
}

const ZONE_GRADIENTS: Record<WorldZone, readonly [string, string, string]> = {
  village:   ['#2D5A3D', '#4A7C59', '#8FAF72'],
  forest:    ['#1A3A2A', '#2E5E3E', '#3D7A52'],
  mountain:  ['#1E2A3A', '#2C3E50', '#4A6741'],
  ruins:     ['#2A1E14', '#4A3020', '#6B4C2A'],
  celestial: ['#0D0A1A', '#1A0E3A', '#2E1A5C'],
};

const ZONE_ACCENT: Record<WorldZone, string> = {
  village:   '#C8A84E',
  forest:    '#5CAD4A',
  mountain:  '#7BAFD4',
  ruins:     '#D4924A',
  celestial: '#A855F7',
};

// SVG scenery components per zone
function VillageScene() {
  return (
    <Svg width={width} height={height * 0.55} viewBox={`0 0 ${width} 400`} style={styles.sceneSvg}>
      {/* Sky glow */}
      <Defs>
        <RadialGradient id="sunGlow" cx="50%" cy="30%" r="40%">
          <Stop offset="0%" stopColor="#FFE08A" stopOpacity="0.35" />
          <Stop offset="100%" stopColor="#FFE08A" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={width} height="400" fill="url(#sunGlow)" />

      {/* Rolling hills */}
      <Path d={`M0 260 Q${width * 0.25} 200 ${width * 0.5} 240 Q${width * 0.75} 280 ${width} 220 L${width} 400 L0 400 Z`}
        fill="#3A6B42" />
      <Path d={`M0 290 Q${width * 0.2} 250 ${width * 0.45} 275 Q${width * 0.7} 305 ${width} 260 L${width} 400 L0 400 Z`}
        fill="#2E5A38" />

      {/* Village houses */}
      <G opacity="0.85">
        {/* House 1 */}
        <Rect x="60" y="255" width="52" height="38" rx="2" fill="#C8956C" />
        <Path d="M55 258 L86 230 L117 258 Z" fill="#A0522D" />
        <Rect x="75" y="270" width="14" height="23" rx="1" fill="#6B3A20" />
        <Rect x="63" y="260" width="10" height="9" rx="1" fill="#E8C888" />
        <Rect x="99" y="260" width="10" height="9" rx="1" fill="#E8C888" />

        {/* House 2 */}
        <Rect x="140" y="262" width="44" height="32" rx="2" fill="#D4A574" />
        <Path d="M135 265 L162 242 L189 265 Z" fill="#8B5E3C" />
        <Rect x="152" y="276" width="12" height="18" rx="1" fill="#5C3518" />
        <Rect x="142" y="267" width="9" height="8" rx="1" fill="#E8D4A0" />
        <Rect x="169" y="267" width="9" height="8" rx="1" fill="#E8D4A0" />

        {/* Tower */}
        <Rect x="width" y="240" width="30" height="60" rx="1" fill="#8B7355" />
        <Path d={`M${width - 280} 242 L${width - 265} 225 L${width - 250} 242 Z`} fill="#6B5540" />
      </G>

      {/* Trees */}
      <G opacity="0.9">
        <Rect x="240" y="265" width="6" height="30" fill="#5A3E28" />
        <Ellipse cx="243" cy="258" rx="16" ry="20" fill="#3A7A3A" />
        <Ellipse cx="243" cy="252" rx="12" ry="16" fill="#4A8C4A" />

        <Rect x="310" y="270" width="5" height="25" fill="#5A3E28" />
        <Ellipse cx="312" cy="264" rx="13" ry="17" fill="#2E6B3A" />

        <Rect x={width - 80} y="255" width="6" height="35" fill="#4A3020" />
        <Ellipse cx={width - 77} cy="247" rx="18" ry="22" fill="#3A6B30" />
      </G>

      {/* Cobblestone path */}
      <Path d={`M${width * 0.45} 400 Q${width * 0.5} 340 ${width * 0.48} 310 Q${width * 0.46} 290 ${width * 0.47} 270`}
        stroke="#B0956A" strokeWidth="18" strokeLinecap="round" fill="none" opacity="0.5" />

      {/* Floating sparkles */}
      <Circle cx="80" cy="180" r="2" fill="#FFE08A" opacity="0.8" />
      <Circle cx="200" cy="150" r="1.5" fill="#FFE08A" opacity="0.6" />
      <Circle cx={width - 60} cy="170" r="2" fill="#FFE08A" opacity="0.7" />
    </Svg>
  );
}

function ForestScene() {
  return (
    <Svg width={width} height={height * 0.55} viewBox={`0 0 ${width} 400`} style={styles.sceneSvg}>
      <Defs>
        <RadialGradient id="forestMist" cx="50%" cy="60%" r="50%">
          <Stop offset="0%" stopColor="#7BC67A" stopOpacity="0.2" />
          <Stop offset="100%" stopColor="#7BC67A" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={width} height="400" fill="url(#forestMist)" />

      {/* Deep forest floor */}
      <Path d={`M0 300 Q${width * 0.3} 270 ${width * 0.6} 290 Q${width * 0.8} 310 ${width} 280 L${width} 400 L0 400 Z`}
        fill="#1E4A28" />

      {/* Large trees left */}
      <Rect x="-10" y="160" width="22" height="240" fill="#3D2B1A" />
      <Path d="-10 165 L11 100 L32 165 Z" fill="#2A5C30" />
      <Path d="-5 200 L11 135 L27 200 Z" fill="#3A6B3A" />

      <Rect x="50" y="190" width="18" height="210" fill="#4A3520" />
      <Path d="45 195 L59 130 L73 195 Z" fill="#1E5C28" />
      <Path d="48 225 L59 160 L70 225 Z" fill="#2A6B35" />

      {/* Large trees right */}
      <Rect x={width - 30} y="150" width="25" height="250" fill="#3D2B1A" />
      <Path d={`M${width - 35} 155 L${width - 17} 85 L${width} 155 Z`} fill="#255C2E" />

      <Rect x={width - 80} y="195" width="18" height="205" fill="#4A3520" />
      <Path d={`M${width - 85} 200 L${width - 71} 135 L${width - 57} 200 Z`} fill="#1E5C28" />

      {/* Mystical glowing fungi */}
      <Circle cx="145" cy="318" r="7" fill="#7BC67A" opacity="0.6" />
      <Circle cx="145" cy="318" r="4" fill="#A0F0A0" opacity="0.8" />
      <Circle cx={width - 110} cy="308" r="6" fill="#7BC67A" opacity="0.5" />

      {/* Fireflies */}
      <Circle cx="160" cy="220" r="2.5" fill="#E8FF80" opacity="0.9" />
      <Circle cx="220" cy="190" r="2" fill="#E8FF80" opacity="0.7" />
      <Circle cx={width - 140} cy="210" r="2.5" fill="#E8FF80" opacity="0.8" />
      <Circle cx={width - 180} cy="240" r="1.5" fill="#E8FF80" opacity="0.6" />

      {/* Forest path */}
      <Path d={`M${width * 0.5} 400 Q${width * 0.5} 360 ${width * 0.5} 320 Q${width * 0.5} 290 ${width * 0.48} 270`}
        stroke="#5A7A40" strokeWidth="20" strokeLinecap="round" fill="none" opacity="0.45" />
    </Svg>
  );
}

function MountainScene() {
  return (
    <Svg width={width} height={height * 0.55} viewBox={`0 0 ${width} 400`} style={styles.sceneSvg}>
      {/* Mountains */}
      <Path d={`M0 300 L${width * 0.2} 180 L${width * 0.4} 300`} fill="#2C3E50" />
      <Path d={`M${width * 0.15} 300 L${width * 0.38} 140 L${width * 0.62} 300`} fill="#34495E" />
      <Path d={`M${width * 0.5} 300 L${width * 0.72} 160 L${width * 0.94} 300`} fill="#2C3E50" />
      <Path d={`M${width * 0.7} 300 L${width} 200 L${width} 300`} fill="#253545" />

      {/* Snow caps */}
      <Path d={`M${width * 0.38} 140 L${width * 0.32} 180 L${width * 0.44} 180 Z`} fill="#D4E8F0" opacity="0.9" />
      <Path d={`M${width * 0.72} 160 L${width * 0.66} 195 L${width * 0.78} 195 Z`} fill="#D4E8F0" opacity="0.8" />

      {/* Ground */}
      <Path d={`M0 305 Q${width * 0.25} 295 ${width * 0.5} 300 Q${width * 0.75} 308 ${width} 295 L${width} 400 L0 400 Z`}
        fill="#3D5A40" />

      {/* Rocky path */}
      <Path d={`M${width * 0.5} 400 Q${width * 0.5} 370 ${width * 0.52} 340 Q${width * 0.54} 315 ${width * 0.5} 300`}
        stroke="#7A8C6A" strokeWidth="14" strokeLinecap="round" fill="none" opacity="0.5" />

      {/* Stars */}
      <Circle cx="60" cy="80" r="1.5" fill="white" opacity="0.8" />
      <Circle cx="130" cy="55" r="1" fill="white" opacity="0.7" />
      <Circle cx="200" cy="70" r="2" fill="white" opacity="0.9" />
      <Circle cx={width - 80} cy="65" r="1.5" fill="white" opacity="0.8" />
      <Circle cx={width - 140} cy="85" r="1" fill="white" opacity="0.7" />
    </Svg>
  );
}

function RuinsScene() {
  return (
    <Svg width={width} height={height * 0.55} viewBox={`0 0 ${width} 400`} style={styles.sceneSvg}>
      <Defs>
        <RadialGradient id="ancientGlow" cx="50%" cy="50%" r="40%">
          <Stop offset="0%" stopColor="#D4924A" stopOpacity="0.3" />
          <Stop offset="100%" stopColor="#D4924A" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={width} height="400" fill="url(#ancientGlow)" />

      {/* Broken columns */}
      <Rect x="50" y="200" width="28" height="200" rx="3" fill="#6B5A3A" />
      <Rect x="46" y="195" width="36" height="14" rx="2" fill="#7A6848" />
      <Rect x="46" y="360" width="36" height="12" rx="2" fill="#7A6848" />

      <Rect x="110" y="230" width="24" height="170" rx="3" fill="#5A4A2A" />
      <Rect x="107" y="225" width="30" height="12" rx="2" fill="#6B5A38" />

      <Rect x={width - 80} y="210" width="28" height="190" rx="3" fill="#6B5A3A" />
      <Rect x={width - 84} y="205" width="36" height="14" rx="2" fill="#7A6848" />

      {/* Crumbled stones */}
      <Rect x="200" y="330" width="18" height="14" rx="2" fill="#5A4A2A" />
      <Rect x="220" y="335" width="12" height="10" rx="2" fill="#6B5A3A" />
      <Rect x={width - 160} y="325" width="16" height="12" rx="2" fill="#5A4A2A" />

      {/* Ground */}
      <Path d={`M0 345 Q${width * 0.3} 330 ${width * 0.6} 340 Q${width * 0.8} 350 ${width} 335 L${width} 400 L0 400 Z`}
        fill="#3A2A18" />

      {/* Glowing runes */}
      <Circle cx={width / 2 - 40} cy="295" r="5" fill="#D4924A" opacity="0.7" />
      <Circle cx={width / 2} cy="280" r="4" fill="#F0A84A" opacity="0.9" />
      <Circle cx={width / 2 + 40} cy="290" r="5" fill="#D4924A" opacity="0.7" />

      {/* Mystical orb */}
      <Circle cx={width / 2} cy="230" r="22" fill="#D4924A" opacity="0.15" />
      <Circle cx={width / 2} cy="230" r="14" fill="#F0C060" opacity="0.25" />
      <Circle cx={width / 2} cy="230" r="7" fill="#FFE080" opacity="0.7" />
    </Svg>
  );
}

function CelestialScene() {
  return (
    <Svg width={width} height={height * 0.55} viewBox={`0 0 ${width} 400`} style={styles.sceneSvg}>
      <Defs>
        <RadialGradient id="cosmicCore" cx="50%" cy="45%" r="45%">
          <Stop offset="0%" stopColor="#A855F7" stopOpacity="0.4" />
          <Stop offset="60%" stopColor="#7C3AED" stopOpacity="0.15" />
          <Stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id="starfield" cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.1" />
          <Stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={width} height="400" fill="url(#cosmicCore)" />
      <Rect x="0" y="0" width={width} height="400" fill="url(#starfield)" />

      {/* Floating platforms */}
      <Ellipse cx={width * 0.25} cy="300" rx="60" ry="14" fill="#3A1E5C" />
      <Rect x={width * 0.25 - 55} y="290" width="110" height="16" rx="8" fill="#4A2A6C" />
      <Ellipse cx={width * 0.75} cy="280" rx="50" ry="12" fill="#3A1E5C" />
      <Rect x={width * 0.75 - 45} y="270" width="90" height="14" rx="7" fill="#4A2A6C" />

      {/* Central floating island */}
      <Ellipse cx={width / 2} cy="340" rx="85" ry="20" fill="#2A1040" />
      <Rect x={width / 2 - 80} y="325" width="160" height="20" rx="10" fill="#3A1A5C" />

      {/* Crystal spires */}
      <Path d={`M${width / 2 - 20} 325 L${width / 2 - 10} 265 L${width / 2} 325 Z`}
        fill="#A855F7" opacity="0.8" />
      <Path d={`M${width / 2} 325 L${width / 2 + 10} 275 L${width / 2 + 20} 325 Z`}
        fill="#C084FC" opacity="0.7" />
      <Path d={`M${width / 2 + 25} 325 L${width / 2 + 32} 290 L${width / 2 + 40} 325 Z`}
        fill="#A855F7" opacity="0.6" />
      <Path d={`M${width / 2 - 40} 325 L${width / 2 - 32} 288 L${width / 2 - 24} 325 Z`}
        fill="#9333EA" opacity="0.65" />

      {/* Stars */}
      {[...Array(20)].map((_, i) => (
        <Circle
          key={i}
          cx={(i * 37 + 20) % width}
          cy={(i * 29 + 15) % 220}
          r={i % 3 === 0 ? 2.5 : 1.5}
          fill="white"
          opacity={0.5 + (i % 5) * 0.1}
        />
      ))}

      {/* Nebula wisps */}
      <Ellipse cx={width * 0.2} cy="150" rx="55" ry="25" fill="#7C3AED" opacity="0.1" />
      <Ellipse cx={width * 0.8} cy="120" rx="50" ry="22" fill="#A855F7" opacity="0.08" />
    </Svg>
  );
}

export function WorldBackground({ steps, dailyGoal = 10000 }: WorldBackgroundProps) {
  const zone = getZone(steps, dailyGoal);
  const gradient = ZONE_GRADIENTS[zone];
  const fadeAnim = useRef(new Animated.Value(1)).current;

  // Soft pulse for ambient life
  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(fadeAnim, { toValue: 0.85, duration: 3000, useNativeDriver: true }),
        Animated.timing(fadeAnim, { toValue: 1, duration: 3000, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [fadeAnim]);

  const SceneComponent = {
    village: VillageScene,
    forest: ForestScene,
    mountain: MountainScene,
    ruins: RuinsScene,
    celestial: CelestialScene,
  }[zone];

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[gradient[0], gradient[1], gradient[2]]}
        style={StyleSheet.absoluteFill}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
      />
      <Animated.View style={[styles.sceneContainer, { opacity: fadeAnim }]}>
        <SceneComponent />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
  },
  sceneContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  sceneSvg: {
    position: 'absolute',
    bottom: 0,
    left: 0,
  },
});

export { getZone, ZONE_ACCENT };
export type { WorldZone as WorldZoneType };
