/**
 * ============================================================================
 * ◈ NARRATIVE ENCOUNTER MODAL — Atmospheric Event Overlay
 * ============================================================================
 *
 * Full-screen immersive overlay that presents narrative encounters.
 * Design: Deep Void Black + Mercury Silver + Brass accents
 *
 * Features:
 *  - Fade-in entrance with vacuum tube glow animation
 *  - Rarity-based color coding (Common/Uncommon/Rare/Legendary)
 *  - Auto-dismiss after 8 seconds or on tap
 *  - Haptic feedback on appearance
 *  - Steampunk-occult visual language
 */

import React, { useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Animated,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import {
  NarrativeEncounter,
  RARITY_CONFIG,
  EncounterType,
} from '@/services/narrativeEncounterService';

// ============================================================================
// DESIGN TOKENS (Deep Void Black + Mercury Silver)
// ============================================================================

const Void = {
  bg: '#070707',
  bgDeep: '#030303',
  surface: '#0E0E12',
  surfaceLight: '#161620',
  mercury: '#B8B8C0',
  mercuryDim: 'rgba(184, 184, 192, 0.4)',
  mercuryBright: '#D8D8E0',
  brass: '#C8A84E',
  brassLight: '#E0C06A',
  brassDim: 'rgba(200, 168, 78, 0.3)',
  aethericGreen: '#00FF88',
  greenGlow: 'rgba(0, 255, 136, 0.15)',
  text: '#EDE8D8',
  textSecondary: 'rgba(237, 232, 216, 0.6)',
  textDim: 'rgba(237, 232, 216, 0.3)',
  border: 'rgba(184, 184, 192, 0.15)',
  overlay: 'rgba(3, 3, 5, 0.92)',
};

// ============================================================================
// ENCOUNTER TYPE LABELS
// ============================================================================

const TYPE_LABELS: Record<EncounterType, string> = {
  regional_shift: 'SECTOR TRANSIT',
  distance_threshold: 'KINETIC THRESHOLD',
  temporal_event: 'TEMPORAL ANOMALY',
  anomaly: 'UNCLASSIFIED',
};

// ============================================================================
// AUTO-DISMISS TIMER
// ============================================================================

const AUTO_DISMISS_MS = 8000;

// ============================================================================
// COMPONENT
// ============================================================================

interface NarrativeEncounterModalProps {
  encounter: NarrativeEncounter | null;
  visible: boolean;
  onDismiss: () => void;
}

export function NarrativeEncounterModal({
  encounter,
  visible,
  onDismiss,
}: NarrativeEncounterModalProps) {
  const insets = useSafeAreaInsets();

  // Animations
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(40)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const lineAnim = useRef(new Animated.Value(0)).current;
  const autoDismissRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Entrance animation ────────────────────────────────────────────────────
  useEffect(() => {
    if (visible && encounter) {
      // Reset
      fadeAnim.setValue(0);
      slideAnim.setValue(40);
      glowAnim.setValue(0);
      lineAnim.setValue(0);

      // Haptic feedback
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

      // Animate in
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.spring(slideAnim, {
          toValue: 0,
          tension: 50,
          friction: 9,
          useNativeDriver: true,
        }),
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 1200,
          useNativeDriver: false,
        }),
        Animated.timing(lineAnim, {
          toValue: 1,
          duration: 800,
          delay: 300,
          useNativeDriver: false,
        }),
      ]).start();

      // Auto-dismiss timer
      autoDismissRef.current = setTimeout(() => {
        handleDismiss();
      }, AUTO_DISMISS_MS);
    }

    return () => {
      if (autoDismissRef.current) {
        clearTimeout(autoDismissRef.current);
        autoDismissRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, encounter?.id]);

  // ── Dismiss handler ───────────────────────────────────────────────────────
  const handleDismiss = useCallback(() => {
    if (autoDismissRef.current) {
      clearTimeout(autoDismissRef.current);
      autoDismissRef.current = null;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: -20,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onDismiss();
    });
  }, [fadeAnim, slideAnim, onDismiss]);

  if (!encounter) return null;

  const rarityConfig = RARITY_CONFIG[encounter.rarity];
  const typeLabel = TYPE_LABELS[encounter.type];

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleDismiss}
    >
      <TouchableOpacity
        style={styles.backdrop}
        activeOpacity={1}
        onPress={handleDismiss}
      >
        <Animated.View
          style={[
            styles.backdrop,
            { opacity: fadeAnim },
          ]}
        >
          {/* Void overlay */}
          <View style={styles.voidOverlay} />

          {/* Main content card */}
          <Animated.View
            style={[
              styles.cardContainer,
              {
                paddingTop: insets.top + 60,
                paddingBottom: insets.bottom + 24,
                transform: [{ translateY: slideAnim }],
              },
            ]}
          >
            <TouchableOpacity
              activeOpacity={0.95}
              onPress={handleDismiss}
              style={styles.card}
            >
              {/* ── Top scanning line ──────────────────────────────── */}
              <Animated.View
                style={[
                  styles.scanLine,
                  {
                    backgroundColor: rarityConfig.color,
                    opacity: lineAnim,
                    transform: [{
                      scaleX: lineAnim,
                    }],
                  },
                ]}
              />

              {/* ── Type badge + rarity ───────────────────────────── */}
              <View style={styles.headerRow}>
                <View style={[styles.typeBadge, { borderColor: rarityConfig.borderColor }]}>
                  <Text style={[styles.typeBadgeText, { color: rarityConfig.color }]}>
                    {typeLabel}
                  </Text>
                </View>
                <View style={[styles.rarityBadge, { backgroundColor: rarityConfig.glowColor }]}>
                  <View style={[styles.rarityDot, { backgroundColor: rarityConfig.color }]} />
                  <Text style={[styles.rarityText, { color: rarityConfig.color }]}>
                    {rarityConfig.label}
                  </Text>
                </View>
              </View>

              {/* ── Icon + Title ───────────────────────────────────── */}
              <View style={styles.titleSection}>
                <Animated.View
                  style={[
                    styles.iconContainer,
                    {
                      borderColor: rarityConfig.borderColor,
                      shadowColor: rarityConfig.color,
                      shadowOpacity: glowAnim as unknown as number,
                    },
                  ]}
                >
                  <Ionicons
                    name={encounter.icon as keyof typeof Ionicons.glyphMap}
                    size={24}
                    color={rarityConfig.color}
                  />
                </Animated.View>

                <View style={styles.titleTextBlock}>
                  <Text style={styles.title} numberOfLines={2}>
                    {encounter.title}
                  </Text>
                  <Text style={[styles.tagline, { color: rarityConfig.color }]}>
                    {encounter.tagline}
                  </Text>
                </View>
              </View>

              {/* ── Divider ─────────────────────────────────────────── */}
              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <View style={[styles.dividerDot, { backgroundColor: rarityConfig.color }]} />
                <View style={styles.dividerLine} />
              </View>

              {/* ── Narrative body ──────────────────────────────────── */}
              <View style={styles.narrativeContainer}>
                <Text style={styles.narrativeText}>
                  {encounter.narrative}
                </Text>
              </View>

              {/* ── Footer metadata ────────────────────────────────── */}
              <View style={styles.footer}>
                <View style={styles.footerLeft}>
                  <View style={styles.tubeIndicator}>
                    <View style={[styles.tubeGlow, { backgroundColor: rarityConfig.glowColor }]} />
                    <View style={[styles.tubeCore, { backgroundColor: rarityConfig.color }]} />
                  </View>
                  <Text style={styles.footerText}>
                    {encounter.sectorId ? `SECTOR ${encounter.sectorId.slice(1)}` : 'LOCAL SCAN'}
                  </Text>
                </View>
                <Text style={styles.footerDismiss}>TAP TO DISMISS</Text>
              </View>

              {/* ── Brass corner accents ────────────────────────────── */}
              <View style={[styles.cornerTL, { borderColor: Void.brassDim }]} />
              <View style={[styles.cornerTR, { borderColor: Void.brassDim }]} />
              <View style={[styles.cornerBL, { borderColor: Void.brassDim }]} />
              <View style={[styles.cornerBR, { borderColor: Void.brassDim }]} />
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
}

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  voidOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Void.overlay,
  },
  cardContainer: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: Void.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Void.border,
    paddingVertical: 24,
    paddingHorizontal: 20,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.6,
        shadowRadius: 24,
      },
      android: { elevation: 16 },
    }),
  },

  // Scan line
  scanLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
  },

  // Header
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  typeBadge: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  typeBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
  },
  rarityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  rarityDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  rarityText: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.5,
  },

  // Title section
  titleSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(184, 184, 192, 0.06)',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 0 },
        shadowRadius: 8,
      },
      android: {},
    }),
  },
  titleTextBlock: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    color: Void.text,
    letterSpacing: 2,
    lineHeight: 24,
  },
  tagline: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1,
    fontStyle: 'italic',
  },

  // Divider
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 8,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Void.border,
  },
  dividerDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },

  // Narrative
  narrativeContainer: {
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderRadius: 10,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(184, 184, 192, 0.08)',
    marginBottom: 16,
  },
  narrativeText: {
    fontSize: 14,
    color: Void.textSecondary,
    lineHeight: 22,
    fontStyle: 'italic',
    letterSpacing: 0.3,
  },

  // Footer
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tubeIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tubeGlow: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  tubeCore: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  footerText: {
    fontSize: 9,
    fontWeight: '700',
    color: Void.textDim,
    letterSpacing: 2,
  },
  footerDismiss: {
    fontSize: 9,
    fontWeight: '600',
    color: Void.textDim,
    letterSpacing: 1.5,
  },

  // Corner accents (brass)
  cornerTL: {
    position: 'absolute',
    top: 8,
    left: 8,
    width: 12,
    height: 12,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderTopLeftRadius: 3,
  },
  cornerTR: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 12,
    height: 12,
    borderTopWidth: 1.5,
    borderRightWidth: 1.5,
    borderTopRightRadius: 3,
  },
  cornerBL: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    width: 12,
    height: 12,
    borderBottomWidth: 1.5,
    borderLeftWidth: 1.5,
    borderBottomLeftRadius: 3,
  },
  cornerBR: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 12,
    height: 12,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderBottomRightRadius: 3,
  },
});
