/**
 * ============================================================================
 * 🏺 RELIC DISCOVERY MODAL
 * ============================================================================
 *
 * Full-screen discovery overlay that appears when the player enters
 * the proximity radius of a hidden relic. Uses a parchment / field-journal
 * aesthetic with hand-drawn sketch visuals rendered in SVG.
 */

import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Animated,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle, Line, Path, Rect, Polygon,
  Ellipse, Text as SvgText,
} from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Relic, RARITY_LABELS, RARITY_COLORS } from '@/services/relicService';

const { width: SCREEN_W } = Dimensions.get('window');

// ============================================================================
// DESIGN TOKENS
// ============================================================================

const Parchment = {
  bg: '#F5EDD3',
  bgDark: '#E8D9B0',
  bgDeep: '#D4C48A',
  ink: '#2C1B0E',
  inkLight: '#5C3D1E',
  inkFaded: '#8B6914',
  gold: '#C8A84E',
  goldDark: '#A68A3E',
  goldGlow: 'rgba(200, 168, 78, 0.4)',
  waxRed: '#8B2500',
  leather: '#6B3C1A',
  success: '#4A7C59',
  border: 'rgba(44, 27, 14, 0.3)',
  overlay: 'rgba(26, 18, 8, 0.85)',
};

// ============================================================================
// FIELD SKETCH SVG COMPONENTS
// ============================================================================
// Each symbol is a small hand-drawn style SVG illustration.

function CompassSketch({ size = 80, color = Parchment.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      {/* Outer circle — slightly wobbly for hand-drawn feel */}
      <Circle cx="40" cy="40" r="35" stroke={color} strokeWidth="1.5" fill="none" strokeDasharray="2,1" />
      <Circle cx="40" cy="40" r="30" stroke={color} strokeWidth="0.8" fill="none" />
      {/* Cardinal marks */}
      <Line x1="40" y1="8" x2="40" y2="16" stroke={color} strokeWidth="1.5" />
      <Line x1="40" y1="64" x2="40" y2="72" stroke={color} strokeWidth="1.5" />
      <Line x1="8" y1="40" x2="16" y2="40" stroke={color} strokeWidth="1.5" />
      <Line x1="64" y1="40" x2="72" y2="40" stroke={color} strokeWidth="1.5" />
      {/* Needle — North (dark) */}
      <Polygon points="40,14 37,40 40,46 43,40" fill={color} />
      {/* Needle — South (light) */}
      <Polygon points="40,66 37,40 40,34 43,40" fill="none" stroke={color} strokeWidth="1.2" />
      {/* Center jewel */}
      <Circle cx="40" cy="40" r="3" fill={color} />
      {/* N label */}
      <SvgText x="37" y="7" fontSize="6" fill={color} fontFamily="serif">N</SvgText>
    </Svg>
  );
}

function ManuscriptSketch({ size = 80, color = Parchment.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      {/* Rolled scroll */}
      <Ellipse cx="40" cy="14" rx="26" ry="8" stroke={color} strokeWidth="1.5" fill="none" />
      <Ellipse cx="40" cy="66" rx="26" ry="8" stroke={color} strokeWidth="1.5" fill="none" />
      <Line x1="14" y1="14" x2="14" y2="66" stroke={color} strokeWidth="1.5" />
      <Line x1="66" y1="14" x2="66" y2="66" stroke={color} strokeWidth="1.5" />
      {/* Text lines */}
      <Line x1="24" y1="32" x2="56" y2="32" stroke={color} strokeWidth="1" strokeDasharray="3,2" />
      <Line x1="24" y1="38" x2="56" y2="38" stroke={color} strokeWidth="1" strokeDasharray="3,2" />
      <Line x1="24" y1="44" x2="52" y2="44" stroke={color} strokeWidth="1" strokeDasharray="3,2" />
      <Line x1="24" y1="50" x2="48" y2="50" stroke={color} strokeWidth="1" strokeDasharray="3,2" />
      {/* Wax seal */}
      <Circle cx="40" cy="25" r="6" stroke={color} strokeWidth="1.2" fill="none" />
      <Line x1="37" y1="22" x2="43" y2="28" stroke={color} strokeWidth="1" />
      <Line x1="43" y1="22" x2="37" y2="28" stroke={color} strokeWidth="1" />
    </Svg>
  );
}

function StoneSketch({ size = 80, color = Parchment.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      {/* Irregular stone shape */}
      <Path
        d="M20 55 Q14 40 22 28 Q30 14 44 16 Q58 18 62 30 Q68 44 58 56 Q48 68 34 66 Q22 64 20 55 Z"
        stroke={color} strokeWidth="1.5" fill="none"
      />
      {/* Stone texture lines */}
      <Path d="M28 35 Q36 32 44 35" stroke={color} strokeWidth="0.8" fill="none" />
      <Path d="M30 42 Q38 39 46 42" stroke={color} strokeWidth="0.8" fill="none" />
      <Path d="M32 50 Q40 47 48 50" stroke={color} strokeWidth="0.8" fill="none" />
      {/* Inscription mark */}
      <Path d="M36 30 L40 24 L44 30" stroke={color} strokeWidth="1.2" fill="none" />
    </Svg>
  );
}

function SignpostSketch({ size = 80, color = Parchment.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      {/* Post */}
      <Line x1="40" y1="20" x2="40" y2="72" stroke={color} strokeWidth="2.5" />
      {/* Sign arms */}
      <Path d="M20 32 L58 32 L64 38 L58 44 L20 44 Z" stroke={color} strokeWidth="1.5" fill="none" />
      <Path d="M60 50 L22 50 L16 56 L22 62 L60 62 Z" stroke={color} strokeWidth="1.5" fill="none" />
      {/* Text suggestions */}
      <Line x1="28" y1="37" x2="50" y2="37" stroke={color} strokeWidth="0.8" strokeDasharray="2,2" />
      <Line x1="28" y1="55" x2="50" y2="55" stroke={color} strokeWidth="0.8" strokeDasharray="2,2" />
    </Svg>
  );
}

function SpecimenJarSketch({ size = 80, color = Parchment.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      {/* Jar body */}
      <Path d="M24 28 Q22 30 22 60 Q22 66 40 66 Q58 66 58 60 Q58 30 56 28 Z"
        stroke={color} strokeWidth="1.5" fill="none" />
      {/* Jar lid */}
      <Rect x="20" y="20" width="40" height="10" rx="3" stroke={color} strokeWidth="1.5" fill="none" />
      {/* Specimen inside — a leaf */}
      <Path d="M40 55 Q32 45 36 36 Q40 28 44 36 Q48 45 40 55 Z"
        stroke={color} strokeWidth="1" fill="none" />
      <Line x1="40" y1="55" x2="40" y2="36" stroke={color} strokeWidth="0.8" />
      {/* Liquid level */}
      <Line x1="24" y1="48" x2="56" y2="48" stroke={color} strokeWidth="0.8" strokeDasharray="2,2" />
    </Svg>
  );
}

function TabletSketch({ size = 80, color = Parchment.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      {/* Stone tablet */}
      <Path d="M16 70 Q16 20 40 12 Q64 20 64 70 Z"
        stroke={color} strokeWidth="1.5" fill="none" />
      {/* Carved lines */}
      <Line x1="28" y1="38" x2="52" y2="38" stroke={color} strokeWidth="1" />
      <Line x1="26" y1="44" x2="54" y2="44" stroke={color} strokeWidth="1" />
      <Line x1="28" y1="50" x2="52" y2="50" stroke={color} strokeWidth="1" />
      <Line x1="30" y1="56" x2="50" y2="56" stroke={color} strokeWidth="1" />
      {/* Top symbol */}
      <Circle cx="40" cy="26" r="6" stroke={color} strokeWidth="1.2" fill="none" />
      <Line x1="40" y1="20" x2="40" y2="32" stroke={color} strokeWidth="1" />
    </Svg>
  );
}

function StakeSketch({ size = 80, color = Parchment.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      {/* Stake body */}
      <Path d="M34 14 L46 14 L46 64 L40 74 L34 64 Z"
        stroke={color} strokeWidth="1.5" fill="none" />
      {/* Grain lines */}
      <Line x1="37" y1="20" x2="43" y2="20" stroke={color} strokeWidth="0.8" />
      <Line x1="36" y1="28" x2="44" y2="28" stroke={color} strokeWidth="0.8" />
      <Line x1="36" y1="36" x2="44" y2="36" stroke={color} strokeWidth="0.8" />
      {/* Notched mark */}
      <Line x1="34" y1="44" x2="46" y2="44" stroke={color} strokeWidth="1.5" />
      {/* Survey numbers */}
      <SvgText x="35" y="58" fontSize="5" fill={color} fontFamily="serif">XII</SvgText>
    </Svg>
  );
}

function SketchSvg({ size = 80, color = Parchment.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      {/* Paper with folded corner */}
      <Path d="M14 14 L60 14 L66 20 L66 70 L14 70 Z" stroke={color} strokeWidth="1.5" fill="none" />
      <Path d="M60 14 L60 20 L66 20" stroke={color} strokeWidth="1.2" fill="none" />
      {/* Sketch marks — hatching and curved lines */}
      <Path d="M22 36 Q36 30 52 38" stroke={color} strokeWidth="1" fill="none" />
      <Path d="M22 42 Q34 52 52 44" stroke={color} strokeWidth="1" fill="none" />
      {/* Mini city outline */}
      <Path d="M24 60 L24 52 L30 52 L30 48 L36 48 L36 52 L42 52 L42 46 L48 46 L48 52 L54 52 L54 60"
        stroke={color} strokeWidth="1" fill="none" />
      {/* Cross-hatch sky */}
      <Line x1="26" y1="26" x2="34" y2="26" stroke={color} strokeWidth="0.6" />
      <Line x1="38" y1="26" x2="46" y2="26" stroke={color} strokeWidth="0.6" />
      <Line x1="50" y1="26" x2="58" y2="26" stroke={color} strokeWidth="0.6" />
    </Svg>
  );
}

function ArrowSketch({ size = 80, color = Parchment.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      {/* Decorative border */}
      <Rect x="8" y="8" width="64" height="64" rx="4" stroke={color} strokeWidth="1" fill="none" strokeDasharray="3,2" />
      {/* Big arrow */}
      <Line x1="20" y1="40" x2="60" y2="40" stroke={color} strokeWidth="3" />
      <Polygon points="56,32 68,40 56,48" fill={color} />
      {/* Direction text */}
      <SvgText x="24" y="30" fontSize="7" fill={color} fontFamily="serif">ONWARD</SvgText>
      {/* Chalk texture dashes */}
      <Line x1="20" y1="52" x2="28" y2="52" stroke={color} strokeWidth="0.8" strokeDasharray="2,2" />
      <Line x1="32" y1="52" x2="52" y2="52" stroke={color} strokeWidth="0.8" strokeDasharray="2,2" />
    </Svg>
  );
}

function getRelicSketch(symbol: string, size: number, color: string) {
  switch (symbol) {
    case 'compass': return <CompassSketch size={size} color={color} />;
    case 'manuscript': return <ManuscriptSketch size={size} color={color} />;
    case 'stone': return <StoneSketch size={size} color={color} />;
    case 'signpost': return <SignpostSketch size={size} color={color} />;
    case 'specimen_jar': return <SpecimenJarSketch size={size} color={color} />;
    case 'tablet': return <TabletSketch size={size} color={color} />;
    case 'stake': return <StakeSketch size={size} color={color} />;
    case 'sketch': return <SketchSvg size={size} color={color} />;
    case 'arrow': return <ArrowSketch size={size} color={color} />;
    default: return <CompassSketch size={size} color={color} />;
  }
}

// ============================================================================
// CATEGORY LABELS
// ============================================================================

const CATEGORY_LABELS: Record<string, string> = {
  ancient_inscription: 'Ancient Inscription',
  cartographers_note: "Cartographer's Note",
  field_sketch: 'Field Sketch',
  specimen: 'Specimen',
  cipher: 'Cipher',
  waystone: 'Waystone',
};

// ============================================================================
// RELIC DISCOVERY MODAL
// ============================================================================

interface RelicDiscoveryModalProps {
  relic: Relic | null;
  visible: boolean;
  onDismiss: () => void;
}

export function RelicDiscoveryModal({
  relic,
  visible,
  onDismiss,
}: RelicDiscoveryModalProps) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.85)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const sketchAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible && relic) {
      // Trigger haptic
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      setTimeout(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }, 400);

      // Entrance animation
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1, duration: 400, useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1, tension: 80, friction: 8, useNativeDriver: true,
        }),
        Animated.timing(sketchAnim, {
          toValue: 1, duration: 800, delay: 300, useNativeDriver: true,
        }),
      ]).start();

      // Glow pulse loop
      Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, { toValue: 1, duration: 1800, useNativeDriver: true }),
          Animated.timing(glowAnim, { toValue: 0.4, duration: 1800, useNativeDriver: true }),
        ])
      ).start();
    } else {
      Animated.timing(fadeAnim, {
        toValue: 0, duration: 250, useNativeDriver: true,
      }).start();
      scaleAnim.setValue(0.85);
      sketchAnim.setValue(0);
      glowAnim.setValue(0);
    }
  }, [visible, relic, fadeAnim, scaleAnim, glowAnim, sketchAnim]);

  if (!relic) return null;

  const rarityColor = RARITY_COLORS[relic.rarity] ?? Parchment.inkFaded;
  const rarityLabel = RARITY_LABELS[relic.rarity] ?? 'COMMON';

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <Animated.View style={[styles.overlay, { opacity: fadeAnim }]}>
        <Animated.View
          style={[
            styles.card,
            {
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          {/* Parchment background */}
          <LinearGradient
            colors={[Parchment.bg, Parchment.bgDark, Parchment.bgDeep]}
            locations={[0, 0.6, 1]}
            style={StyleSheet.absoluteFill}
          />

          {/* Corner ornaments */}
          <View style={[styles.cornerOrnament, styles.cornerTL]} />
          <View style={[styles.cornerOrnament, styles.cornerTR]} />
          <View style={[styles.cornerOrnament, styles.cornerBL]} />
          <View style={[styles.cornerOrnament, styles.cornerBR]} />

          {/* Discovery banner */}
          <View style={styles.discoveryBanner}>
            <View style={styles.discoveryBannerLine} />
            <Text style={styles.discoveryBannerText}>RELIC DISCOVERED</Text>
            <View style={styles.discoveryBannerLine} />
          </View>

          {/* Rarity badge */}
          <View style={[styles.rarityBadge, { borderColor: rarityColor }]}>
            <Text style={[styles.rarityText, { color: rarityColor }]}>
              {rarityLabel}
            </Text>
          </View>

          {/* Sketch area */}
          <Animated.View style={[styles.sketchContainer, { opacity: sketchAnim }]}>
            {/* Aged paper texture lines */}
            {[0, 1, 2, 3].map((i) => (
              <View key={`line-${i}`} style={[styles.paperLine, { top: 20 + i * 16 }]} />
            ))}

            {/* The sketch itself */}
            <View style={styles.sketchWrapper}>
              <Animated.View
                style={{
                  transform: [{
                    scale: glowAnim.interpolate({
                      inputRange: [0.4, 1],
                      outputRange: [0.97, 1.03],
                    }),
                  }],
                }}
              >
                {getRelicSketch(relic.sketchSymbol, 96, Parchment.ink)}
              </Animated.View>
            </View>

            {/* Category label under sketch */}
            <Text style={styles.sketchLabel}>
              {CATEGORY_LABELS[relic.category] ?? relic.category}
            </Text>
          </Animated.View>

          {/* Divider */}
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Ionicons name="diamond" size={8} color={Parchment.inkFaded} />
            <View style={styles.dividerLine} />
          </View>

          {/* Relic name */}
          <Text style={styles.relicName}>{relic.name}</Text>

          {/* Short lore */}
          <Text style={styles.shortLore}>{relic.shortLore}</Text>

          {/* Full lore */}
          <View style={styles.loreBox}>
            <Text style={styles.fullLore}>{relic.fullLore}</Text>
          </View>

          {/* XP reward */}
          <View style={styles.xpRow}>
            <Ionicons name="star" size={14} color={Parchment.gold} />
            <Text style={styles.xpText}>+{relic.xpReward} XP AWARDED</Text>
          </View>

          {/* Dismiss button */}
          <TouchableOpacity
            style={styles.dismissButton}
            onPress={onDismiss}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={[Parchment.gold, Parchment.goldDark]}
              style={styles.dismissButtonGradient}
            >
              <Text style={styles.dismissButtonText}>SEAL IN RELIQUARY</Text>
              <Ionicons name="checkmark-circle" size={16} color="#fff" />
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

// ============================================================================
// STYLES
// ============================================================================

const CARD_WIDTH = Math.min(SCREEN_W - 32, 380);

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Parchment.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: CARD_WIDTH,
    borderRadius: 4,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: Parchment.border,
    padding: 20,
    alignItems: 'center',
    // Parchment shadow
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 12,
  },

  // Corner ornaments
  cornerOrnament: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderColor: Parchment.inkFaded,
  },
  cornerTL: {
    top: 6, left: 6,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
  },
  cornerTR: {
    top: 6, right: 6,
    borderTopWidth: 1.5,
    borderRightWidth: 1.5,
  },
  cornerBL: {
    bottom: 6, left: 6,
    borderBottomWidth: 1.5,
    borderLeftWidth: 1.5,
  },
  cornerBR: {
    bottom: 6, right: 6,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
  },

  // Discovery banner
  discoveryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
    width: '100%',
  },
  discoveryBannerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Parchment.border,
  },
  discoveryBannerText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 3,
    color: Parchment.inkLight,
  },

  // Rarity
  rarityBadge: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 10,
    paddingVertical: 2,
    marginBottom: 14,
  },
  rarityText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2.5,
  },

  // Sketch area
  sketchContainer: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
    position: 'relative',
  },
  paperLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(44, 27, 14, 0.06)',
  },
  sketchWrapper: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(212, 196, 138, 0.4)',
    borderWidth: 1,
    borderColor: Parchment.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sketchLabel: {
    marginTop: 8,
    fontSize: 9,
    letterSpacing: 2,
    color: Parchment.inkFaded,
    fontStyle: 'italic',
  },

  // Divider
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    marginBottom: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Parchment.border,
  },

  // Relic info
  relicName: {
    fontSize: 18,
    fontWeight: '800',
    color: Parchment.ink,
    textAlign: 'center',
    letterSpacing: 0.5,
    marginBottom: 6,
    fontStyle: 'italic',
  },
  shortLore: {
    fontSize: 12,
    color: Parchment.inkFaded,
    textAlign: 'center',
    fontStyle: 'italic',
    marginBottom: 12,
    lineHeight: 18,
  },
  loreBox: {
    width: '100%',
    backgroundColor: 'rgba(44, 27, 14, 0.05)',
    borderWidth: 1,
    borderColor: Parchment.border,
    borderRadius: 2,
    padding: 12,
    marginBottom: 14,
  },
  fullLore: {
    fontSize: 11.5,
    color: Parchment.inkLight,
    lineHeight: 18,
    fontStyle: 'italic',
  },

  // XP
  xpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 16,
  },
  xpText: {
    fontSize: 11,
    fontWeight: '700',
    color: Parchment.gold,
    letterSpacing: 1.5,
  },

  // Dismiss button
  dismissButton: {
    width: '100%',
    borderRadius: 3,
    overflow: 'hidden',
  },
  dismissButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  dismissButtonText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2,
    color: '#fff',
  },
});
