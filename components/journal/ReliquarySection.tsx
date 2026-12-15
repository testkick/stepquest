/**
 * ============================================================================
 * 🏺 RELIQUARY SECTION — Parchment Journal Component
 * ============================================================================
 *
 * Displays the player's collection of discovered digital relics within
 * the Field Journal. Each relic card has a hand-drawn field sketch
 * aesthetic with aged parchment treatment.
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  Animated,
} from 'react-native';
import Svg, {
  Circle, Line, Path, Rect, Polygon,
  Ellipse,
} from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import {
  DiscoveredRelic,
  RelicCategory,
  RelicClass,
  RARITY_LABELS,
  RARITY_COLORS,
} from '@/services/relicService';

// ============================================================================
// DESIGN TOKENS — Leather & Parchment
// ============================================================================

const Leather = {
  bgDark: '#1A1208',
  bgLeather: '#2C1B0E',
  cardBg: 'rgba(55, 40, 24, 0.92)',
  cardBorder: 'rgba(200, 168, 78, 0.2)',
  gold: '#C8A84E',
  goldLight: '#E8D48B',
  goldDark: '#A68A3E',
  goldSubtle: 'rgba(200, 168, 78, 0.12)',
  parchment: '#D4C5A0',
  parchmentDark: '#B8A97C',
  textPrimary: '#E8DCC8',
  textSecondary: '#A69882',
  textMuted: '#7A6B58',
  divider: 'rgba(200, 168, 78, 0.1)',
} as const;

const Parchment = {
  bg: '#F5EDD3',
  bgDark: '#E8D9B0',
  ink: '#2C1B0E',
  inkLight: '#5C3D1E',
  inkFaded: '#8B6914',
  border: 'rgba(44, 27, 14, 0.3)',
} as const;

// ============================================================================
// CATEGORY CONFIG
// ============================================================================

const CATEGORY_CONFIG: Record<RelicCategory, { label: string; icon: string }> = {
  ancient_inscription: { label: 'Ancient Inscription', icon: '𓀀' },
  cartographers_note: { label: "Cartographer's Note", icon: '📜' },
  field_sketch: { label: 'Field Sketch', icon: '✏️' },
  specimen: { label: 'Specimen', icon: '🔬' },
  cipher: { label: 'Cipher', icon: '⚙️' },
  waystone: { label: 'Waystone', icon: '🪨' },
};

// ============================================================================
// MINI SKETCH SVGS (compact for card view)
// ============================================================================

function MiniSketch({ symbol, size = 40, color = Parchment.ink }: {
  symbol: string;
  size?: number;
  color?: string;
}) {
  switch (symbol) {
    case 'compass':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Circle cx="20" cy="20" r="16" stroke={color} strokeWidth="1.2" fill="none" />
          <Polygon points="20,6 18,20 20,22 22,20" fill={color} />
          <Polygon points="20,34 18,20 20,18 22,20" fill="none" stroke={color} strokeWidth="1" />
          <Circle cx="20" cy="20" r="2" fill={color} />
        </Svg>
      );
    case 'manuscript':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Ellipse cx="20" cy="8" rx="12" ry="4" stroke={color} strokeWidth="1.2" fill="none" />
          <Ellipse cx="20" cy="32" rx="12" ry="4" stroke={color} strokeWidth="1.2" fill="none" />
          <Line x1="8" y1="8" x2="8" y2="32" stroke={color} strokeWidth="1.2" />
          <Line x1="32" y1="8" x2="32" y2="32" stroke={color} strokeWidth="1.2" />
          <Line x1="14" y1="18" x2="26" y2="18" stroke={color} strokeWidth="0.8" />
          <Line x1="14" y1="22" x2="26" y2="22" stroke={color} strokeWidth="0.8" />
        </Svg>
      );
    case 'stone':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Path d="M10,28 Q7,20 11,14 Q15,7 22,8 Q29,9 31,15 Q34,22 29,28 Q24,34 17,33 Q11,32 10,28 Z"
            stroke={color} strokeWidth="1.2" fill="none" />
          <Path d="M14,20 Q20,18 26,20" stroke={color} strokeWidth="0.8" fill="none" />
        </Svg>
      );
    case 'signpost':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Line x1="20" y1="10" x2="20" y2="36" stroke={color} strokeWidth="2" />
          <Path d="M10,16 L29,16 L32,19 L29,22 L10,22 Z" stroke={color} strokeWidth="1.2" fill="none" />
          <Path d="M30,25 L11,25 L8,28 L11,31 L30,31 Z" stroke={color} strokeWidth="1.2" fill="none" />
        </Svg>
      );
    case 'specimen_jar':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Path d="M12,14 Q11,15 11,30 Q11,33 20,33 Q29,33 29,30 Q29,15 28,14 Z"
            stroke={color} strokeWidth="1.2" fill="none" />
          <Rect x="10" y="10" width="20" height="5" rx="2" stroke={color} strokeWidth="1.2" fill="none" />
          <Path d="M20,28 Q16,22 18,18 Q20,14 22,18 Q24,22 20,28 Z"
            stroke={color} strokeWidth="1" fill="none" />
        </Svg>
      );
    case 'tablet':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Path d="M8,35 Q8,10 20,6 Q32,10 32,35 Z" stroke={color} strokeWidth="1.2" fill="none" />
          <Line x1="14" y1="21" x2="26" y2="21" stroke={color} strokeWidth="0.9" />
          <Line x1="13" y1="25" x2="27" y2="25" stroke={color} strokeWidth="0.9" />
          <Circle cx="20" cy="14" r="4" stroke={color} strokeWidth="1" fill="none" />
        </Svg>
      );
    case 'stake':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Path d="M17,8 L23,8 L23,32 L20,37 L17,32 Z" stroke={color} strokeWidth="1.2" fill="none" />
          <Line x1="17" y1="22" x2="23" y2="22" stroke={color} strokeWidth="1.5" />
        </Svg>
      );
    case 'arrow':
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Line x1="8" y1="20" x2="32" y2="20" stroke={color} strokeWidth="2.5" />
          <Polygon points="28,14 36,20 28,26" fill={color} />
        </Svg>
      );
    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 40 40">
          <Circle cx="20" cy="20" r="14" stroke={color} strokeWidth="1.2" fill="none" strokeDasharray="3,2" />
          <Line x1="20" y1="8" x2="20" y2="32" stroke={color} strokeWidth="1" />
          <Line x1="8" y1="20" x2="32" y2="20" stroke={color} strokeWidth="1" />
        </Svg>
      );
  }
}

// ============================================================================
// RELIC DETAIL MODAL
// ============================================================================

interface RelicDetailModalProps {
  relic: DiscoveredRelic;
  visible: boolean;
  onClose: () => void;
}

function RelicDetailModal({ relic, visible, onClose }: RelicDetailModalProps) {
  const rarityColor = RARITY_COLORS[relic.rarity] ?? Leather.parchmentDark;
  const rarityLabel = RARITY_LABELS[relic.rarity] ?? 'COMMON';
  const category = CATEGORY_CONFIG[relic.category];

  const discoveredDate = new Date(relic.discoveredAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={detailStyles.overlay}>
        <View style={detailStyles.card}>
          <LinearGradient
            colors={[Parchment.bg, Parchment.bgDark]}
            style={StyleSheet.absoluteFill}
          />
          {/* Corner ornaments */}
          <View style={[detailStyles.corner, detailStyles.cTL]} />
          <View style={[detailStyles.corner, detailStyles.cTR]} />
          <View style={[detailStyles.corner, detailStyles.cBL]} />
          <View style={[detailStyles.corner, detailStyles.cBR]} />

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Header */}
            <View style={detailStyles.header}>
              <Text style={detailStyles.categoryLabel}>
                {category?.icon} {category?.label ?? relic.category}
              </Text>
              <View style={[detailStyles.rarityBadge, { borderColor: rarityColor }]}>
                <Text style={[detailStyles.rarityText, { color: rarityColor }]}>
                  {rarityLabel}
                </Text>
              </View>
            </View>

            {/* Sketch */}
            <View style={detailStyles.sketchArea}>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={[detailStyles.paperLine, { top: 16 + i * 14 }]} />
              ))}
              <View style={detailStyles.sketchCircle}>
                <MiniSketch symbol={relic.sketchSymbol} size={72} color={Parchment.ink} />
              </View>
            </View>

            {/* Name */}
            <Text style={detailStyles.relicName}>{relic.name}</Text>
            <Text style={detailStyles.shortLore}>{relic.shortLore}</Text>

            {/* Divider */}
            <View style={detailStyles.divider}>
              <View style={detailStyles.dividerLine} />
              <Ionicons name="diamond" size={8} color={Parchment.inkFaded} />
              <View style={detailStyles.dividerLine} />
            </View>

            {/* Full lore */}
            <View style={detailStyles.loreBox}>
              <Text style={detailStyles.fullLore}>{relic.fullLore}</Text>
            </View>

            {/* Metrics */}
            <View style={detailStyles.metricsRow}>
              <View style={detailStyles.metric}>
                <Ionicons name="star" size={14} color={Parchment.inkFaded} />
                <Text style={detailStyles.metricValue}>+{relic.xpReward}</Text>
                <Text style={detailStyles.metricLabel}>XP</Text>
              </View>
              <View style={detailStyles.metricDivider} />
              <View style={detailStyles.metric}>
                <Ionicons name="calendar-outline" size={14} color={Parchment.inkFaded} />
                <Text style={detailStyles.metricValue}>{discoveredDate}</Text>
              </View>
            </View>
          </ScrollView>

          {/* Close button */}
          <TouchableOpacity style={detailStyles.closeButton} onPress={onClose} activeOpacity={0.8}>
            <Text style={detailStyles.closeButtonText}>CLOSE RECORD</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const detailStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26, 18, 8, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '85%',
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: Parchment.border,
    padding: 20,
    overflow: 'hidden',
  },
  corner: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderColor: Parchment.inkFaded,
  },
  cTL: { top: 6, left: 6, borderTopWidth: 1.5, borderLeftWidth: 1.5 },
  cTR: { top: 6, right: 6, borderTopWidth: 1.5, borderRightWidth: 1.5 },
  cBL: { bottom: 6, left: 6, borderBottomWidth: 1.5, borderLeftWidth: 1.5 },
  cBR: { bottom: 6, right: 6, borderBottomWidth: 1.5, borderRightWidth: 1.5 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  categoryLabel: {
    fontSize: 10,
    color: Parchment.inkFaded,
    letterSpacing: 1,
    fontStyle: 'italic',
  },
  rarityBadge: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  rarityText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2,
  },
  sketchArea: {
    alignItems: 'center',
    marginBottom: 14,
    position: 'relative',
    paddingVertical: 12,
  },
  paperLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(44, 27, 14, 0.06)',
  },
  sketchCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(212, 196, 138, 0.4)',
    borderWidth: 1,
    borderColor: Parchment.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  relicName: {
    fontSize: 18,
    fontWeight: '800',
    color: Parchment.ink,
    textAlign: 'center',
    fontStyle: 'italic',
    marginBottom: 6,
  },
  shortLore: {
    fontSize: 12,
    color: Parchment.inkFaded,
    textAlign: 'center',
    fontStyle: 'italic',
    marginBottom: 12,
    lineHeight: 18,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Parchment.border,
  },
  loreBox: {
    backgroundColor: 'rgba(44, 27, 14, 0.05)',
    borderWidth: 1,
    borderColor: Parchment.border,
    borderRadius: 2,
    padding: 12,
    marginBottom: 14,
  },
  fullLore: {
    fontSize: 12,
    color: Parchment.inkLight,
    lineHeight: 19,
    fontStyle: 'italic',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  metric: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    justifyContent: 'center',
  },
  metricDivider: {
    width: 1,
    height: 20,
    backgroundColor: Parchment.border,
  },
  metricValue: {
    fontSize: 12,
    color: Parchment.inkLight,
    fontWeight: '600',
  },
  metricLabel: {
    fontSize: 10,
    color: Parchment.inkFaded,
  },
  closeButton: {
    backgroundColor: Parchment.inkLight,
    borderRadius: 3,
    paddingVertical: 12,
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    color: Parchment.bg,
  },
});

// ============================================================================
// RELIC CLASS HELPERS
// ============================================================================

const RELIC_CLASS_LABELS: Record<RelicClass, string> = {
  standard: 'STANDARD',
  cursed: 'CURSED',
  powered: 'POWERED',
};

const RELIC_CLASS_COLORS: Record<RelicClass, string> = {
  standard: Leather.parchmentDark,
  cursed: '#8E44AD',
  powered: '#2ECC71',
};

// ============================================================================
// CURSED AURA — pulsing purple shadow
// ============================================================================

function CursedAura() {
  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 1200, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 1200, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  const opacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [0.2, 0.65] });
  const scale = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFillObject,
        {
          borderRadius: 4,
          opacity,
          transform: [{ scale }],
          shadowColor: '#8E44AD',
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.9,
          shadowRadius: 16,
          backgroundColor: 'rgba(142, 68, 173, 0.08)',
        },
      ]}
      pointerEvents="none"
    />
  );
}

// ============================================================================
// POWERED AURA — sparks / Aetheric Green glow
// ============================================================================

function PoweredAura() {
  const glowAnim = useRef(new Animated.Value(0)).current;
  const spark0 = useRef(new Animated.Value(0)).current;
  const spark1 = useRef(new Animated.Value(0)).current;
  const spark2 = useRef(new Animated.Value(0)).current;
  const spark3 = useRef(new Animated.Value(0)).current;
  const spark4 = useRef(new Animated.Value(0)).current;
  const sparkAnims = [spark0, spark1, spark2, spark3, spark4];

  useEffect(() => {
    // Main glow pulse
    const glow = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(glowAnim, { toValue: 0.3, duration: 900, useNativeDriver: true }),
      ])
    );
    glow.start();

    // Staggered spark pulses
    const sparks = sparkAnims.map((anim, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 300),
          Animated.timing(anim, { toValue: 1, duration: 400, useNativeDriver: true }),
          Animated.timing(anim, { toValue: 0, duration: 600, useNativeDriver: true }),
        ])
      )
    );
    sparks.forEach((s) => s.start());

    return () => {
      glow.stop();
      sparks.forEach((s) => s.stop());
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const glowOpacity = glowAnim.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.5] });

  return (
    <>
      <Animated.View
        style={[
          StyleSheet.absoluteFillObject,
          {
            borderRadius: 4,
            opacity: glowOpacity,
            shadowColor: '#2ECC71',
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 1,
            shadowRadius: 12,
            backgroundColor: 'rgba(46, 204, 113, 0.1)',
          },
        ]}
        pointerEvents="none"
      />
      {/* Spark dots */}
      {sparkAnims.map((anim, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 6 + i * 12,
            right: 6 + (i % 3) * 8,
            width: 3,
            height: 3,
            borderRadius: 1.5,
            backgroundColor: '#2ECC71',
            opacity: anim,
          }}
        />
      ))}
    </>
  );
}

// ============================================================================
// RELIC CARD — drawer-style with haptic open/close
// ============================================================================

interface RelicCardProps {
  relic: DiscoveredRelic;
  index: number;
}

function RelicCard({ relic, index }: RelicCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const drawerHeight = useRef(new Animated.Value(0)).current;
  const drawerOpacity = useRef(new Animated.Value(0)).current;

  const rarityColor = RARITY_COLORS[relic.rarity] ?? Leather.parchmentDark;
  const category = CATEGORY_CONFIG[relic.category];
  const relicClass: RelicClass = relic.relicClass ?? 'standard';
  const classColor = RELIC_CLASS_COLORS[relicClass];

  const discoveredDate = new Date(relic.discoveredAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  const toggleDrawer = () => {
    const opening = !isOpen;
    setIsOpen(opening);
    Haptics.impactAsync(opening ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Soft);

    Animated.parallel([
      Animated.spring(drawerHeight, {
        toValue: opening ? 1 : 0,
        useNativeDriver: false,
        stiffness: 300,
        damping: 28,
      }),
      Animated.timing(drawerOpacity, {
        toValue: opening ? 1 : 0,
        duration: opening ? 200 : 150,
        useNativeDriver: false,
      }),
    ]).start();
  };

  const drawerMaxHeight = drawerHeight.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 120],
  });

  return (
    <>
      <TouchableOpacity
        style={[
          styles.relicCard,
          relicClass === 'cursed' && styles.relicCardCursed,
          relicClass === 'powered' && styles.relicCardPowered,
        ]}
        onPress={toggleDrawer}
        activeOpacity={0.88}
      >
        {/* Class aura effects */}
        {relicClass === 'cursed' && <CursedAura />}
        {relicClass === 'powered' && <PoweredAura />}

        <LinearGradient
          colors={['rgba(212, 197, 160, 0.1)', 'rgba(212, 197, 160, 0.04)']}
          style={StyleSheet.absoluteFill}
        />

        {/* Relic serial */}
        <View style={styles.serialBadge}>
          <Text style={styles.serialText}>RL-{String(index + 1).padStart(3, '0')}</Text>
        </View>

        {/* Sketch thumbnail */}
        <View style={[styles.sketchThumb, relicClass !== 'standard' && { borderColor: classColor + '60' }]}>
          <MiniSketch
            symbol={relic.sketchSymbol}
            size={36}
            color={relicClass === 'standard' ? Parchment.inkLight : classColor}
          />
        </View>

        {/* Info */}
        <View style={styles.relicInfo}>
          <View style={styles.relicNameRow}>
            <Text style={styles.relicCardName} numberOfLines={1}>{relic.name}</Text>
            {relicClass !== 'standard' && (
              <View style={[styles.classTag, { borderColor: `${classColor}60`, backgroundColor: `${classColor}15` }]}>
                <Text style={[styles.classTagText, { color: classColor }]}>
                  {RELIC_CLASS_LABELS[relicClass]}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.relicCardLore} numberOfLines={1}>{relic.shortLore}</Text>
          <View style={styles.relicMeta}>
            <Text style={styles.relicCategory}>
              {category?.label ?? relic.category}
            </Text>
            <View style={[styles.rarityDot, { backgroundColor: rarityColor }]} />
            <Text style={styles.relicDate}>{discoveredDate}</Text>
          </View>
        </View>

        {/* XP badge */}
        <View style={styles.xpBadge}>
          <Text style={styles.xpValue}>+{relic.xpReward}</Text>
          <Text style={styles.xpUnit}>XP</Text>
        </View>

        {/* Drawer indicator */}
        <Ionicons
          name={isOpen ? 'chevron-up' : 'chevron-down'}
          size={14}
          color={isOpen ? classColor : Leather.textMuted}
        />
      </TouchableOpacity>

      {/* Slide-open drawer */}
      <Animated.View
        style={[
          styles.drawer,
          relicClass === 'cursed' && styles.drawerCursed,
          relicClass === 'powered' && styles.drawerPowered,
          { maxHeight: drawerMaxHeight, opacity: drawerOpacity },
        ]}
      >
        <Text style={styles.drawerLore}>{relic.shortLore}</Text>

        {/* Class modifiers */}
        {relicClass === 'cursed' && relic.modifiers ? (
          <View style={styles.modifiersRow}>
            {relic.modifiers.stepMultiplier ? (
              <View style={[styles.modifierChip, { borderColor: '#8E44AD50' }]}>
                <Text style={[styles.modifierChipText, { color: '#8E44AD' }]}>
                  ×{relic.modifiers.stepMultiplier} STEP MULTIPLIER
                </Text>
              </View>
            ) : null}
            {relic.modifiers.mapVisibilityPenalty ? (
              <View style={[styles.modifierChip, { borderColor: '#8E44AD50' }]}>
                <Text style={[styles.modifierChipText, { color: '#8E44AD' }]}>
                  -{Math.round(relic.modifiers.mapVisibilityPenalty * 100)}% MAP VISIBILITY
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {relicClass === 'powered' && relic.modifiers ? (
          <View style={styles.modifiersRow}>
            {relic.modifiers.overchargeBonus ? (
              <View style={[styles.modifierChip, { borderColor: '#2ECC7150' }]}>
                <Text style={[styles.modifierChipText, { color: '#2ECC71' }]}>
                  +{relic.modifiers.overchargeBonus} OVERCHARGE XP
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <TouchableOpacity
          style={styles.drawerReadMore}
          onPress={() => {
            setShowDetail(true);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.drawerReadMoreText}>READ FULL LORE</Text>
          <Ionicons name="book-outline" size={12} color={Leather.gold} />
        </TouchableOpacity>
      </Animated.View>

      <RelicDetailModal
        relic={relic}
        visible={showDetail}
        onClose={() => setShowDetail(false)}
      />
    </>
  );
}

// ============================================================================
// RELIQUARY SECTION — Main export
// ============================================================================

interface ReliquarySectionProps {
  relics: DiscoveredRelic[];
}

export function ReliquarySection({ relics }: ReliquarySectionProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const rotateAnim = React.useRef(new Animated.Value(isExpanded ? 1 : 0)).current;

  const toggleExpand = () => {
    const nextExpanded = !isExpanded;
    setIsExpanded(nextExpanded);
    Animated.timing(rotateAnim, {
      toValue: nextExpanded ? 1 : 0,
      duration: 250,
      useNativeDriver: true,
    }).start();
  };

  const totalXP = relics.reduce((sum, r) => sum + r.xpReward, 0);

  return (
    <View style={styles.section}>
      {/* Section header */}
      <TouchableOpacity
        style={styles.sectionHeader}
        onPress={toggleExpand}
        activeOpacity={0.8}
      >
        <View style={styles.sectionHeaderLine} />
        <Ionicons name="diamond" size={10} color={Leather.gold} />
        <Text style={styles.sectionLabel}>THE RELIQUARY</Text>
        <Ionicons name="diamond" size={10} color={Leather.gold} />
        <View style={styles.sectionHeaderLine} />
      </TouchableOpacity>

      {/* Summary stats */}
      <View style={styles.reliquaryStats}>
        <View style={styles.relicStatItem}>
          <Text style={styles.relicStatValue}>{relics.length}</Text>
          <Text style={styles.relicStatLabel}>Artifacts</Text>
        </View>
        <View style={styles.relicStatDivider} />
        <View style={styles.relicStatItem}>
          <Text style={styles.relicStatValue}>{totalXP}</Text>
          <Text style={styles.relicStatLabel}>Relic XP</Text>
        </View>
        <View style={styles.relicStatDivider} />
        <View style={styles.relicStatItem}>
          <Text style={styles.relicStatValue}>
            {relics.filter((r) => r.rarity >= 3).length}
          </Text>
          <Text style={styles.relicStatLabel}>Rare+</Text>
        </View>
      </View>

      {/* Empty state */}
      {relics.length === 0 && (
        <View style={styles.emptyState}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="search" size={24} color={Leather.textMuted} />
          </View>
          <Text style={styles.emptyTitle}>No Relics Discovered</Text>
          <Text style={styles.emptySubtitle}>
            Explore the world on foot to uncover hidden digital artifacts.
            Approach landmark areas to trigger discovery.
          </Text>
        </View>
      )}

      {/* Relic list */}
      {isExpanded && relics.length > 0 && (
        <View style={styles.relicList}>
          {relics.map((relic, index) => (
            <RelicCard key={relic.id} relic={relic} index={index} />
          ))}
        </View>
      )}

      {/* Collapsed preview */}
      {!isExpanded && relics.length > 0 && (
        <TouchableOpacity style={styles.collapsedPreview} onPress={toggleExpand}>
          <Text style={styles.collapsedText}>
            {relics.length} artifact{relics.length !== 1 ? 's' : ''} in collection — tap to expand
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  section: {
    marginTop: 8,
    marginBottom: 8,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  sectionHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: Leather.divider,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: Leather.gold,
    letterSpacing: 3,
  },

  // Stats bar
  reliquaryStats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: Leather.goldSubtle,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    paddingVertical: 10,
  },
  relicStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  relicStatValue: {
    fontSize: 18,
    fontWeight: '800',
    color: Leather.gold,
  },
  relicStatLabel: {
    fontSize: 10,
    color: Leather.textMuted,
    letterSpacing: 1,
    marginTop: 2,
  },
  relicStatDivider: {
    width: 1,
    height: 28,
    backgroundColor: Leather.cardBorder,
  },

  // Empty state
  emptyState: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 24,
    marginHorizontal: 16,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Leather.goldSubtle,
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Leather.textSecondary,
    marginBottom: 8,
    fontStyle: 'italic',
  },
  emptySubtitle: {
    fontSize: 12,
    color: Leather.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    fontStyle: 'italic',
  },

  // Relic cards
  relicList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  relicCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Leather.cardBg,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    padding: 12,
    overflow: 'hidden',
  },
  relicCardCursed: {
    borderColor: 'rgba(142, 68, 173, 0.4)',
    borderRadius: 6,
  },
  relicCardPowered: {
    borderColor: 'rgba(46, 204, 113, 0.4)',
    borderRadius: 6,
  },
  relicNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  classTag: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
    borderWidth: 1,
  },
  classTagText: {
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 1,
  },
  // Drawer
  drawer: {
    marginHorizontal: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(26, 18, 8, 0.6)',
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: Leather.cardBorder,
    paddingHorizontal: 14,
    paddingBottom: 12,
    paddingTop: 10,
    gap: 8,
    marginTop: -8,
    marginBottom: 8,
  },
  drawerCursed: {
    borderColor: 'rgba(142, 68, 173, 0.3)',
    backgroundColor: 'rgba(56, 10, 80, 0.3)',
  },
  drawerPowered: {
    borderColor: 'rgba(46, 204, 113, 0.3)',
    backgroundColor: 'rgba(10, 56, 20, 0.3)',
  },
  drawerLore: {
    fontSize: 11.5,
    color: Leather.textSecondary,
    fontStyle: 'italic',
    lineHeight: 17,
  },
  modifiersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  modifierChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 3,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  modifierChipText: {
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  drawerReadMore: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-end',
  },
  drawerReadMoreText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: Leather.gold,
  },
  serialBadge: {
    backgroundColor: 'rgba(200, 168, 78, 0.12)',
    borderRadius: 2,
    paddingHorizontal: 4,
    paddingVertical: 2,
    minWidth: 40,
    alignItems: 'center',
  },
  serialText: {
    fontSize: 8,
    fontWeight: '700',
    color: Leather.gold,
    letterSpacing: 1,
  },
  sketchThumb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(212, 197, 160, 0.12)',
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  relicInfo: {
    flex: 1,
  },
  relicCardName: {
    fontSize: 13,
    fontWeight: '700',
    color: Leather.textPrimary,
    fontStyle: 'italic',
    marginBottom: 2,
  },
  relicCardLore: {
    fontSize: 11,
    color: Leather.textMuted,
    fontStyle: 'italic',
    marginBottom: 4,
  },
  relicMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  relicCategory: {
    fontSize: 10,
    color: Leather.parchmentDark,
    letterSpacing: 0.5,
  },
  rarityDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  relicDate: {
    fontSize: 10,
    color: Leather.textMuted,
  },
  xpBadge: {
    alignItems: 'center',
  },
  xpValue: {
    fontSize: 12,
    fontWeight: '700',
    color: Leather.gold,
  },
  xpUnit: {
    fontSize: 8,
    color: Leather.textMuted,
    letterSpacing: 0.5,
  },

  // Collapsed preview
  collapsedPreview: {
    marginHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
  },
  collapsedText: {
    fontSize: 12,
    color: Leather.textMuted,
    fontStyle: 'italic',
  },
});
