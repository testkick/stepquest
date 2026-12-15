/**
 * Horizontal Quest Carousel — Premium Redesign v11
 *
 * Redesign goals:
 * - Compact cards (~400px) reveal far more background map above the deck
 * - Mini-map removed from cards: the background map IS the route preview
 * - "MISSION BRIEF" colour-coded section replaces mini-map space
 * - Environment + Destination tag pills added below brief
 * - Slimmer header and pagination area (80px vs 100px)
 * - Sophisticated shadows, refined typography, consistent spacing
 *
 * All performance / stability architecture from v4–v10 is preserved intact:
 * - Reanimated 2 UI-thread scroll handler (zero JS-thread work during swipe)
 * - settledIndex updated ONLY on momentum-end (not every frame)
 * - removeClippedSubviews={false} – prevents SVG destruction on Android
 * - 4-event separation: beginDrag → endDrag → momentumBegin → momentumEnd
 * - Focus Thrash Guard (150ms dwell before parent callback)
 * - Single-path architecture – only focused card receives coord array
 * - React.memo with custom comparator – skips GPS / callback churn re-renders
 *
 * v11 Memory Guard tuning:
 * - initialNumToRender=3, maxToRenderPerBatch=2, windowSize=5
 *   Prevents eager mounting of all cards (was missions.length) which caused
 *   massive memory jumps when swiping through the carousel. The tighter
 *   window still keeps removeClippedSubviews=false for Android SVG stability.
 */

import React, { useRef, useState, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useAnimatedScrollHandler,
  interpolate,
  Extrapolation,
  withTiming,
  runOnJS,
  type SharedValue,
} from 'react-native-reanimated';
import { Mission, MissionVibe, EnvironmentType, DestinationType } from '@/types/mission';
import { Colors } from '@/constants/theme';
// v11.1: LatLng import removed — userLocation prop no longer needed by carousel
import { logMemorySnapshot, resetMemoryBaseline } from '@/utils/memoryDiagnostics';

// ============================================================================
// LAYOUT CONSTANTS
// ============================================================================
const CARD_WIDTH_RATIO = 0.88;
const CARD_SPACING = 20;
/** Reduced from 500 → 400: removes mini-map, reclaims ~140px of map airspace */
const CARD_HEIGHT = 400;
const SCROLL_SETTLE_DELAY = 150;
const MIN_SNAP_INTERVAL = 50;

/** Minimum ms a card must be settled before onFocusedMissionChange fires */
const FOCUS_DWELL_MS = 150;

/**
 * Maximum pagination dots rendered simultaneously.
 * With hundreds of missions, rendering one <View> per mission causes O(n)
 * re-allocations on every settledIndex change — a guaranteed crash vector
 * on low-end devices. This sliding window shows at most 7 dots centered
 * on the current card, with the first and last mission always represented.
 */
const MAX_VISIBLE_DOTS = 7;

/**
 * Base overlay height (excl. safe-area inset).
 * Carousel height (CARD_HEIGHT + 40) + slim header/pagination area (80px).
 * = 520px base vs previous 660px → ~140px more map visible above cards.
 */
export const CAROUSEL_OVERLAY_BASE_HEIGHT = CARD_HEIGHT + 40 + 80; // 520px base

// Pre-allocated style constants
const CARD_HALF_SPACING = CARD_SPACING / 2;
const CAROUSEL_WRAPPER_HEIGHT_STYLE = { height: CARD_HEIGHT + 30 };
const GRAD_START = { x: 0, y: 0 } as const;
const GRAD_END_DIAGONAL = { x: 1, y: 1 } as const;
const GRAD_END_HORIZONTAL = { x: 1, y: 0 } as const;

// ============================================================================
// VIBE STYLING
// ============================================================================
const getVibeColors = (vibe: MissionVibe) => {
  switch (vibe) {
    case 'chill':
      return {
        primary: '#059669',
        secondary: '#34D399',
        gradient: ['rgba(5, 150, 105, 0.12)', 'rgba(52, 211, 153, 0.06)'] as const,
        briefBg: 'rgba(5, 150, 105, 0.09)',
        briefBorder: 'rgba(5, 150, 105, 0.25)',
        accent: 'rgba(5, 150, 105, 0.10)',
        glow: 'rgba(5, 150, 105, 0.35)',
        tagBg: 'rgba(5, 150, 105, 0.08)',
      };
    case 'discovery':
      return {
        primary: '#D97706',
        secondary: '#FBBF24',
        gradient: ['rgba(217, 119, 6, 0.12)', 'rgba(251, 191, 36, 0.06)'] as const,
        briefBg: 'rgba(217, 119, 6, 0.09)',
        briefBorder: 'rgba(217, 119, 6, 0.25)',
        accent: 'rgba(217, 119, 6, 0.10)',
        glow: 'rgba(217, 119, 6, 0.35)',
        tagBg: 'rgba(217, 119, 6, 0.08)',
      };
    case 'workout':
      return {
        primary: '#DC2626',
        secondary: '#F87171',
        gradient: ['rgba(220, 38, 38, 0.12)', 'rgba(248, 113, 113, 0.06)'] as const,
        briefBg: 'rgba(220, 38, 38, 0.09)',
        briefBorder: 'rgba(220, 38, 38, 0.25)',
        accent: 'rgba(220, 38, 38, 0.10)',
        glow: 'rgba(220, 38, 38, 0.35)',
        tagBg: 'rgba(220, 38, 38, 0.08)',
      };
    default:
      return {
        primary: Colors.primary,
        secondary: Colors.accent,
        gradient: ['rgba(99, 102, 241, 0.12)', 'rgba(139, 92, 246, 0.06)'] as const,
        briefBg: 'rgba(99, 102, 241, 0.09)',
        briefBorder: 'rgba(99, 102, 241, 0.25)',
        accent: 'rgba(99, 102, 241, 0.10)',
        glow: 'rgba(99, 102, 241, 0.35)',
        tagBg: 'rgba(99, 102, 241, 0.08)',
      };
  }
};

const getVibeIcon = (vibe: MissionVibe): string => {
  switch (vibe) {
    case 'chill': return '🌿';
    case 'discovery': return '🔍';
    case 'workout': return '⚡';
    default: return '✨';
  }
};

const getEnvironmentIcon = (env: EnvironmentType): string => {
  switch (env) {
    case 'coastal': return '🌊';
    case 'urban': return '🏙️';
    case 'suburban': return '🏘️';
    case 'historic': return '🏛️';
    case 'park': return '🌳';
    case 'industrial': return '🏗️';
    case 'mixed': return '🗺️';
    default: return '📍';
  }
};

const getEnvironmentLabel = (env: EnvironmentType): string => {
  switch (env) {
    case 'coastal': return 'Coastal';
    case 'urban': return 'Urban';
    case 'suburban': return 'Suburban';
    case 'historic': return 'Historic';
    case 'park': return 'Park';
    case 'industrial': return 'Industrial';
    case 'mixed': return 'Mixed';
    default: return 'Unknown';
  }
};

const getDestinationIcon = (dest: DestinationType): string => {
  switch (dest) {
    case 'bakery': return '🥐';
    case 'cafe': return '☕';
    case 'park': return '🌳';
    case 'landmark': return '🗿';
    case 'restaurant': return '🍽️';
    case 'shop': return '🛍️';
    case 'gallery': return '🎨';
    case 'viewpoint': return '🔭';
    case 'mystery': return '❓';
    default: return '🎯';
  }
};

const getDestinationLabel = (dest: DestinationType): string => {
  switch (dest) {
    case 'bakery': return 'Bakery';
    case 'cafe': return 'Café';
    case 'park': return 'Park';
    case 'landmark': return 'Landmark';
    case 'restaurant': return 'Restaurant';
    case 'shop': return 'Shop';
    case 'gallery': return 'Gallery';
    case 'viewpoint': return 'Viewpoint';
    case 'mystery': return 'Mystery';
    default: return 'Destination';
  }
};

const estimateDuration = (steps: number): string => {
  const minutes = Math.round((steps / 1200) * 15);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
};

const estimateDistance = (steps: number): string => {
  const km = (steps / 1200).toFixed(1);
  return `${km} km`;
};

const calculateXP = (steps: number, vibe: MissionVibe): number => {
  const baseXP = steps;
  const multiplier = vibe === 'workout' ? 1.5 : vibe === 'discovery' ? 1.3 : 1.0;
  return Math.round(baseXP * multiplier);
};

// ============================================================================
// TYPES
// ============================================================================
interface HorizontalQuestCarouselProps {
  missions: Mission[];
  onSelectMission: (mission: Mission) => void;
  onFocusedMissionChange: (mission: Mission, index: number) => void;
  onDismiss: () => void;
  isVisible: boolean;
  isMissionAccepted?: boolean;
  onSwipeStart?: () => void;
  onSwipeEnd?: () => void;
  onSwipeLockChange?: (isLocked: boolean) => void;
  /** When TRUE, cards render in simplified "Low-Power Mode" during active swiping */
  isLowPowerMode?: boolean;
}

interface MissionCardProps {
  mission: Mission;
  index: number;
  scrollX: SharedValue<number>;
  cardWidth: number;
  snapInterval: number;
  onSelect: () => void;
  /** Low-Power Mode: replace heavy visuals with lightweight CSS-only borders */
  isLowPowerMode?: boolean;
}

// ============================================================================
// MISSION CARD COMPONENT — Premium Compact Design
// ============================================================================
const MissionCard = React.memo<MissionCardProps>(({
  mission,
  index,
  scrollX,
  cardWidth,
  snapInterval,
  onSelect,
  isLowPowerMode = false,
}: MissionCardProps) => {
  const vibeColors = useMemo(() => getVibeColors(mission.vibe), [mission.vibe]);
  const xpReward = useMemo(() => calculateXP(mission.stepTarget, mission.vibe), [mission.stepTarget, mission.vibe]);
  const distance = useMemo(() => estimateDistance(mission.stepTarget), [mission.stepTarget]);
  const duration = useMemo(() => estimateDuration(mission.stepTarget), [mission.stepTarget]);

  // Pre-allocated style objects
  const cardSizeStyle = useMemo(
    () => ({ width: cardWidth, marginHorizontal: CARD_HALF_SPACING }),
    [cardWidth],
  );
  const accentGlowStyle = useMemo(
    () => [styles.accentGlow, { backgroundColor: vibeColors.primary, shadowColor: vibeColors.glow }],
    [vibeColors],
  );
  const vibeLabelStyle = useMemo(
    () => [styles.vibeLabel, { color: vibeColors.primary }],
    [vibeColors],
  );
  const metricCardStyle = useMemo(
    () => [styles.metricCard, { backgroundColor: vibeColors.accent }],
    [vibeColors],
  );
  const briefContainerStyle = useMemo(
    () => [styles.briefContainer, {
      backgroundColor: vibeColors.briefBg,
      borderColor: vibeColors.briefBorder,
    }],
    [vibeColors],
  );
  const briefLabelStyle = useMemo(
    () => [styles.briefLabel, { color: vibeColors.primary }],
    [vibeColors],
  );
  const buttonGradientColors = useMemo(
    () => [vibeColors.primary, vibeColors.secondary] as const,
    [vibeColors],
  );

  // Animated card style — UI-thread only, zero JS work during scroll
  const animatedCardStyle = useAnimatedStyle(() => {
    const safeSnap = snapInterval > 0 ? snapInterval : MIN_SNAP_INTERVAL;
    const inputRange = [
      (index - 1) * safeSnap,
      index * safeSnap,
      (index + 1) * safeSnap,
    ];
    const scale = interpolate(scrollX.value, inputRange, [0.92, 1, 0.92], Extrapolation.CLAMP);
    const opacity = interpolate(scrollX.value, inputRange, [0.5, 1, 0.5], Extrapolation.CLAMP);
    const translateY = interpolate(scrollX.value, inputRange, [10, 0, 10], Extrapolation.CLAMP);
    return { transform: [{ scale }, { translateY }], opacity };
  }, [index, snapInterval]);

  // ════════════════════════════════════════════════════════════════════════
  // 🔋 LOW-POWER MODE: Simplified CSS-only card during active swiping
  // ════════════════════════════════════════════════════════════════════════
  // Replaces heavy LinearGradient, emoji Text nodes, and multi-layer shadows
  // with monochrome borders and flat backgrounds. This eliminates ~80% of
  // the per-card render cost during rapid swipes, giving the native scroll
  // gesture the full 16ms frame budget.
  if (isLowPowerMode) {
    return (
      <Animated.View
        style={[styles.cardWrapper, cardSizeStyle, animatedCardStyle]}
        pointerEvents="box-none"
      >
        <View style={styles.cardContainer}>
          {/* Flat white backdrop — no gradient */}
          <View style={styles.cardBackdrop}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,255,255,0.96)' }]} />
          </View>

          {/* Thin monochrome top accent (replaces gradient glow) */}
          <View style={[styles.accentGlow, { backgroundColor: vibeColors.primary, shadowOpacity: 0, elevation: 0 }]} pointerEvents="none" />

          {/* Minimal card content — title + vibe only */}
          <View style={styles.cardContent} pointerEvents="box-none">
            <View style={styles.cardContentContainer}>
              <View style={styles.titleRow}>
                <Text style={styles.questTitle} numberOfLines={2}>
                  {mission.title}
                </Text>
                <View style={[styles.lpVibeChip, { borderColor: vibeColors.primary }]}>
                  <Text style={vibeLabelStyle}>{mission.vibe.toUpperCase()}</Text>
                </View>
              </View>

              {/* Simplified brief — monochrome border only */}
              <View style={[styles.lpBriefContainer, { borderColor: vibeColors.briefBorder }]}>
                <Text style={[styles.briefLabel, { color: '#888' }]}>MISSION BRIEF</Text>
                <Text style={styles.briefText} numberOfLines={2}>
                  {mission.description}
                </Text>
              </View>

              {/* Flat metrics — no emoji, no gradient backgrounds */}
              <View style={styles.metricsGrid}>
                <View style={styles.lpMetricCard}>
                  <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {xpReward.toLocaleString()}
                  </Text>
                  <Text style={styles.metricLabel}>XP</Text>
                </View>
                <View style={styles.lpMetricCard}>
                  <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {distance}
                  </Text>
                  <Text style={styles.metricLabel}>Distance</Text>
                </View>
                <View style={styles.lpMetricCard}>
                  <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {duration}
                  </Text>
                  <Text style={styles.metricLabel}>Duration</Text>
                </View>
              </View>

              <View style={styles.buttonSpacer} />
            </View>
          </View>

          {/* Simplified CTA — flat color, no gradient */}
          <View style={[styles.acceptButton, { backgroundColor: vibeColors.primary }]}>
            <View style={styles.lpAcceptButtonInner}>
              <Text style={styles.acceptButtonText}>Accept Mission</Text>
              <Text style={styles.acceptButtonArrow}>→</Text>
            </View>
          </View>
        </View>
      </Animated.View>
    );
  }

  // ════════════════════════════════════════════════════════════════════════
  // ✨ FULL DETAIL MODE: Premium card rendering (default)
  // ════════════════════════════════════════════════════════════════════════
  return (
    <Animated.View
      style={[styles.cardWrapper, cardSizeStyle, animatedCardStyle]}
      pointerEvents="box-none"
    >
      <View style={styles.cardContainer}>
        {/* Frosted backdrop */}
        <View style={styles.cardBackdrop}>
          <LinearGradient
            colors={vibeColors.gradient}
            start={GRAD_START}
            end={GRAD_END_DIAGONAL}
            style={StyleSheet.absoluteFill}
          />
        </View>

        {/* Subtle glass border */}
        <View style={styles.glassBorder} pointerEvents="none" />

        {/* Vibe-coloured top accent */}
        <View style={accentGlowStyle} pointerEvents="none" />

        {/* Card content */}
        <View style={styles.cardContent} pointerEvents="box-none">
          <View style={styles.cardContentContainer}>

            {/* ── Title Row ── */}
            <View style={styles.titleRow}>
              <Text style={styles.questTitle} numberOfLines={2}>
                {mission.title}
              </Text>
              <View style={styles.vibeChip}>
                <Text style={styles.vibeIcon}>{getVibeIcon(mission.vibe)}</Text>
                <Text style={vibeLabelStyle}>{mission.vibe.toUpperCase()}</Text>
              </View>
            </View>

            {/* ── Mission Brief ── */}
            <View style={briefContainerStyle}>
              <Text style={briefLabelStyle}>MISSION BRIEF</Text>
              <Text style={styles.briefText} numberOfLines={2}>
                {mission.description}
              </Text>
            </View>

            {/* ── Environment + Destination Tags ── */}
            <View style={styles.tagsRow}>
              <View style={[styles.tag, { backgroundColor: vibeColors.tagBg }]}>
                <Text style={styles.tagIcon}>{getEnvironmentIcon(mission.environmentType)}</Text>
                <Text style={[styles.tagText, { color: vibeColors.primary }]}>
                  {getEnvironmentLabel(mission.environmentType)}
                </Text>
              </View>
              <View style={[styles.tag, { backgroundColor: vibeColors.tagBg }]}>
                <Text style={styles.tagIcon}>{getDestinationIcon(mission.destinationType)}</Text>
                <Text style={[styles.tagText, { color: vibeColors.primary }]}>
                  {getDestinationLabel(mission.destinationType)}
                </Text>
              </View>
            </View>

            {/* ── Metrics Grid ── */}
            <View style={styles.metricsGrid}>
              <View style={metricCardStyle}>
                <Text style={styles.metricIconText}>⚡</Text>
                <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {xpReward.toLocaleString()}
                </Text>
                <Text style={styles.metricLabel}>XP</Text>
              </View>
              <View style={metricCardStyle}>
                <Text style={styles.metricIconText}>📍</Text>
                <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {distance}
                </Text>
                <Text style={styles.metricLabel}>Distance</Text>
              </View>
              <View style={metricCardStyle}>
                <Text style={styles.metricIconText}>⏱</Text>
                <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {duration}
                </Text>
                <Text style={styles.metricLabel}>Duration</Text>
              </View>
            </View>

            {/* ── Destination Badge — Real POI Details ── */}
            {mission.realPOI ? (
              <View style={[styles.destinationBadge, { borderColor: vibeColors.briefBorder }]}>
                {/* Top row: Category icon + POI name + rating */}
                <View style={styles.destinationTopRow}>
                  <Text style={styles.destinationCategoryIcon}>
                    {getDestinationIcon(mission.destinationType)}
                  </Text>
                  <View style={styles.destinationNameBlock}>
                    <Text style={styles.destinationName} numberOfLines={1}>
                      {mission.realPOI.name}
                    </Text>
                    <Text style={[styles.destinationCategory, { color: vibeColors.primary }]}>
                      {getDestinationLabel(mission.destinationType)}
                    </Text>
                  </View>
                  {mission.realPOI.rating > 0 && (
                    <View style={styles.ratingChip}>
                      <Text style={styles.ratingStar}>⭐</Text>
                      <Text style={styles.ratingValue}>{mission.realPOI.rating.toFixed(1)}</Text>
                    </View>
                  )}
                </View>
                {/* Bottom row: Address + Open Now status */}
                <View style={styles.destinationBottomRow}>
                  {mission.realPOI.address ? (
                    <View style={styles.addressRow}>
                      <Text style={styles.addressIcon}>📍</Text>
                      <Text style={styles.addressText} numberOfLines={1}>
                        {mission.realPOI.address}
                      </Text>
                    </View>
                  ) : null}
                  {mission.realPOI.isOpenNow && (
                    <View style={styles.openNowBadge}>
                      <View style={styles.openNowDot} />
                      <Text style={styles.openNowText}>Open Now</Text>
                    </View>
                  )}
                </View>
                {/* New Discovery ribbon */}
                {mission.isNewDiscovery && (
                  <View style={[styles.discoveryRibbon, { backgroundColor: vibeColors.primary }]}>
                    <Text style={styles.discoveryRibbonText}>🆕 NEW DISCOVERY</Text>
                  </View>
                )}
              </View>
            ) : null}

            <View style={styles.buttonSpacer} />
          </View>
        </View>

        {/* Fade overlay above button */}
        <LinearGradient
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.94)', 'rgba(255,255,255,1)']}
          locations={[0, 0.35, 0.85]}
          style={styles.fadeOverlay}
          pointerEvents="none"
        />

        {/* Accept Mission CTA */}
        <Pressable
          style={({ pressed }) => [styles.acceptButton, pressed && styles.acceptButtonPressed]}
          onPress={onSelect}
          delayLongPress={100}
        >
          {({ pressed }) => (
            <LinearGradient
              colors={buttonGradientColors}
              start={GRAD_START}
              end={GRAD_END_HORIZONTAL}
              style={[styles.acceptButtonGradient, pressed && styles.acceptButtonGradientPressed]}
            ><Text style={styles.acceptButtonText}>Accept Mission</Text><Text style={styles.acceptButtonArrow}>→</Text></LinearGradient>
          )}
        </Pressable>
      </View>
    </Animated.View>
  );
}, (prevProps, nextProps) => {
  // Custom comparator: skip re-render when only callbacks or GPS changed.
  // Only re-render when card identity, layout dimensions, or power mode change.
  if (prevProps.mission.id !== nextProps.mission.id) return false;
  if (prevProps.cardWidth !== nextProps.cardWidth) return false;
  if (prevProps.snapInterval !== nextProps.snapInterval) return false;
  if (prevProps.index !== nextProps.index) return false;
  if (prevProps.isLowPowerMode !== nextProps.isLowPowerMode) return false;
  return true;
});

MissionCard.displayName = 'MissionCard';

// ============================================================================
// MAIN CAROUSEL COMPONENT
// ============================================================================
const HorizontalQuestCarouselInner: React.FC<HorizontalQuestCarouselProps> = ({
  missions,
  onSelectMission,
  onFocusedMissionChange,
  onDismiss,
  isVisible,
  isMissionAccepted = false,
  onSwipeStart,
  onSwipeEnd,
  onSwipeLockChange,
  isLowPowerMode = false,
}) => {
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const layout = useMemo(() => {
    const cardWidth = Math.max(windowWidth * CARD_WIDTH_RATIO, MIN_SNAP_INTERVAL);
    const snapInterval = Math.max(cardWidth + CARD_SPACING, MIN_SNAP_INTERVAL);
    const sidePadding = Math.max((windowWidth - cardWidth) / 2 - CARD_SPACING / 2, 0);
    const carouselHeight = CARD_HEIGHT + 30;
    const totalHeight = carouselHeight + 90 + insets.bottom;
    return { cardWidth, snapInterval, sidePadding, carouselHeight, totalHeight };
  }, [windowWidth, insets.bottom]);

  const snapOffsets = useMemo(() => {
    if (missions.length === 0) return [];
    return missions.map((_, index) => index * layout.snapInterval);
  }, [missions, layout.snapInterval]);

  const listContentContainerStyle = useMemo(
    () => ({ paddingHorizontal: layout.sidePadding, alignItems: 'center' as const }),
    [layout.sidePadding],
  );
  const indicatorsStyle = useMemo(
    () => [styles.indicators, { paddingBottom: Math.max(insets.bottom + 8, 18) }],
    [insets.bottom],
  );

  // Stable missions ref
  const missionsRef = useRef(missions);
  const missionsLengthRef = useRef(missions.length);
  useEffect(() => {
    missionsRef.current = missions;
    missionsLengthRef.current = missions.length;
  }, [missions]);

  // Animation state (UI thread)
  const scrollX = useSharedValue(0);
  const isScrolling = useSharedValue(false);
  const containerOpacity = useSharedValue(0);
  const slideDownTranslate = useSharedValue(0);

  const [settledIndex, setSettledIndex] = useState(0);
  const scrollSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusDwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Stores the initial mount notification timer so swipe-start can cancel it.
  // Without this, a fast first-swipe could race with the 150ms initial notification,
  // causing two back-to-back handleFocusedMissionChange calls before the reqId guard activates.
  const mountNotificationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastNotifiedMissionIdRef = useRef<string | null>(null);
  const flatListRef = useRef<Animated.FlatList<Mission>>(null);
  const isSwipeLockedRef = useRef(false);
  const isMountedRef = useRef(true);
  const currentIndexRef = useRef(0);
  const settledIndexRef = useRef(0);
  const isTransitioningRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  // Synchronous ref syncs in render body
  settledIndexRef.current = settledIndex;

  // Stable callback refs
  const onFocusedMissionChangeRef = useRef(onFocusedMissionChange);
  onFocusedMissionChangeRef.current = onFocusedMissionChange;
  const onSelectMissionRef = useRef(onSelectMission);
  onSelectMissionRef.current = onSelectMission;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const onSwipeStartRef = useRef(onSwipeStart);
  onSwipeStartRef.current = onSwipeStart;
  const onSwipeEndRef = useRef(onSwipeEnd);
  onSwipeEndRef.current = onSwipeEnd;
  const onSwipeLockChangeRef = useRef(onSwipeLockChange);
  onSwipeLockChangeRef.current = onSwipeLockChange;

  // Fade-in on mount
  useEffect(() => {
    if (isVisible) {
      containerOpacity.value = withTiming(1, { duration: 300 });
      slideDownTranslate.value = 0;
      resetMemoryBaseline();
      mountNotificationTimerRef.current = setTimeout(() => {
        mountNotificationTimerRef.current = null;
        if (!isMountedRef.current) return;
        const currentMissions = missionsRef.current;
        if (currentMissions.length > 0) {
          const firstMission = currentMissions[0];
          if (firstMission && firstMission.id !== lastNotifiedMissionIdRef.current) {
            lastNotifiedMissionIdRef.current = firstMission.id;
            try { onFocusedMissionChangeRef.current(firstMission, 0); } catch (e) {
              if (__DEV__) console.warn('Carousel: onFocusedMissionChange error:', e);
            }
          }
        }
      }, 150);
      return () => {
        if (mountNotificationTimerRef.current !== null) {
          clearTimeout(mountNotificationTimerRef.current);
          mountNotificationTimerRef.current = null;
        }
      };
    } else {
      containerOpacity.value = withTiming(0, { duration: 200 });
      lastNotifiedMissionIdRef.current = null;
    }
  }, [isVisible, containerOpacity, slideDownTranslate]);

  // Slide-down on acceptance
  useEffect(() => {
    if (isMissionAccepted) {
      slideDownTranslate.value = withTiming(layout.totalHeight + 100, { duration: 600 });
      containerOpacity.value = withTiming(0, { duration: 500 });
    }
  }, [isMissionAccepted, layout.totalHeight, slideDownTranslate, containerOpacity]);

  // Swipe lock notifier
  const notifySwipeLock = useCallback((locked: boolean) => {
    if (isSwipeLockedRef.current !== locked) {
      isSwipeLockedRef.current = locked;
      try { onSwipeLockChangeRef.current?.(locked); } catch { /* safe */ }
    }
  }, []);

  // Stable scroll proxy stubs (never recreated)
  const _swipeStartRef = useRef<() => void>(() => {});
  const _endDragRef = useRef<(x: number) => void>(() => {});
  const _momentumBeginRef = useRef<() => void>(() => {});
  const _momentumEndRef = useRef<(x: number) => void>(() => {});

  const stableOnBeginDrag = useCallback(() => { _swipeStartRef.current(); }, []);
  const stableOnEndDrag = useCallback((x: number) => { _endDragRef.current(x); }, []);
  const stableOnMomentumBegin = useCallback(() => { _momentumBeginRef.current(); }, []);
  const stableOnMomentumEnd = useCallback((x: number) => { _momentumEndRef.current(x); }, []);

  const hasMomentumRef = useRef(false);
  const endDragSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleRafRef = useRef<number | null>(null);
  const focusedMissionCallIdRef = useRef(0);
  const swipeGenerationRef = useRef(0);

  const handleSwipeStart = useCallback(() => {
    if (!isMountedRef.current) return;
    hasMomentumRef.current = false;
    if (scrollSettleTimerRef.current) { clearTimeout(scrollSettleTimerRef.current); scrollSettleTimerRef.current = null; }
    if (transitionTimerRef.current) { clearTimeout(transitionTimerRef.current); transitionTimerRef.current = null; }
    if (endDragSettleTimerRef.current) { clearTimeout(endDragSettleTimerRef.current); endDragSettleTimerRef.current = null; }
    if (focusDwellTimerRef.current !== null) { clearTimeout(focusDwellTimerRef.current); focusDwellTimerRef.current = null; }
    if (settleRafRef.current !== null) { cancelAnimationFrame(settleRafRef.current); settleRafRef.current = null; }
    // FIRST-SWIPE GUARD: Cancel the initial mount notification (150ms timer) if it
    // hasn't fired yet. Without this, a fast first-swipe racing with the initial
    // notification would cause two back-to-back onFocusedMissionChange calls before
    // the reqId stale guard has a chance to increment. The post-swipe settle will
    // call onFocusedMissionChange correctly for the new focused mission.
    if (mountNotificationTimerRef.current !== null) {
      clearTimeout(mountNotificationTimerRef.current);
      mountNotificationTimerRef.current = null;
    }
    isTransitioningRef.current = true;
    swipeGenerationRef.current++;
    notifySwipeLock(true);
    try { onSwipeStartRef.current?.(); } catch (e) {
      if (__DEV__) console.warn('Carousel: onSwipeStart error:', e);
    }
  }, [notifySwipeLock]);

  const handleSwipeEnd = useCallback(() => {
    if (!isMountedRef.current) return;
    if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) isTransitioningRef.current = false;
    }, 200);
    try { onSwipeEndRef.current?.(); } catch (e) {
      if (__DEV__) console.warn('Carousel: onSwipeEnd error:', e);
    }
  }, []);

  const handleScrollSettle = useCallback((index: number) => {
    if (scrollSettleTimerRef.current) { clearTimeout(scrollSettleTimerRef.current); scrollSettleTimerRef.current = null; }
    const generation = swipeGenerationRef.current;
    scrollSettleTimerRef.current = setTimeout(() => {
      if (!isMountedRef.current) return;
      if (generation !== swipeGenerationRef.current) return;
      if (settleRafRef.current !== null) cancelAnimationFrame(settleRafRef.current);
      settleRafRef.current = requestAnimationFrame(() => {
        settleRafRef.current = null;
        if (!isMountedRef.current) return;
        if (generation !== swipeGenerationRef.current) return;
        try {
          const currentMissions = missionsRef.current;
          if (!currentMissions || currentMissions.length === 0) { notifySwipeLock(false); return; }
          const safeIndex = Math.max(0, Math.min(index, currentMissions.length - 1));
          const mission = currentMissions[safeIndex];
          if (settledIndexRef.current !== safeIndex) {
            settledIndexRef.current = safeIndex;
            currentIndexRef.current = safeIndex;
            setSettledIndex(safeIndex);
          }
          logMemorySnapshot('carousel-settle', safeIndex);
          if (mission && mission.id !== lastNotifiedMissionIdRef.current) {
            lastNotifiedMissionIdRef.current = mission.id;
            ++focusedMissionCallIdRef.current;
            if (focusDwellTimerRef.current !== null) clearTimeout(focusDwellTimerRef.current);
            const capturedMission = mission;
            const capturedIndex = safeIndex;
            const capturedGeneration = generation;
            focusDwellTimerRef.current = setTimeout(() => {
              focusDwellTimerRef.current = null;
              if (!isMountedRef.current) return;
              if (swipeGenerationRef.current !== capturedGeneration) return;
              if (settledIndexRef.current !== capturedIndex) return;
              try { onFocusedMissionChangeRef.current(capturedMission, capturedIndex); } catch (e) {
                if (__DEV__) console.warn('Carousel: onFocusedMissionChange error:', e);
              }
            }, FOCUS_DWELL_MS);
          }
          notifySwipeLock(false);
        } catch (e) {
          if (__DEV__) console.error('Carousel: handleScrollSettle error:', e);
          if (isMountedRef.current) notifySwipeLock(false);
        }
      });
    }, SCROLL_SETTLE_DELAY);
  }, [notifySwipeLock]);

  const handleMomentumSettleFromUI = useCallback((offsetX: number) => {
    const snap = layout.snapInterval > 0 ? layout.snapInterval : MIN_SNAP_INTERVAL;
    const idx = Math.round(offsetX / snap);
    const maxIdx = Math.max(0, missionsLengthRef.current - 1);
    const validIdx = Math.max(0, Math.min(idx, maxIdx));
    handleSwipeEnd();
    handleScrollSettle(validIdx);
  }, [layout.snapInterval, handleSwipeEnd, handleScrollSettle]);

  const handleDragEnd = useCallback((offsetX: number) => {
    if (!isMountedRef.current) return;
    hasMomentumRef.current = false;
    if (endDragSettleTimerRef.current) clearTimeout(endDragSettleTimerRef.current);
    endDragSettleTimerRef.current = setTimeout(() => {
      if (!isMountedRef.current) return;
      endDragSettleTimerRef.current = null;
      if (!hasMomentumRef.current) handleMomentumSettleFromUI(offsetX);
    }, 80);
  }, [handleMomentumSettleFromUI]);

  const handleMomentumBegin = useCallback(() => {
    if (!isMountedRef.current) return;
    hasMomentumRef.current = true;
    if (endDragSettleTimerRef.current) { clearTimeout(endDragSettleTimerRef.current); endDragSettleTimerRef.current = null; }
  }, []);

  useEffect(() => { _swipeStartRef.current = handleSwipeStart; }, [handleSwipeStart]);
  useEffect(() => { _endDragRef.current = handleDragEnd; }, [handleDragEnd]);
  useEffect(() => { _momentumBeginRef.current = handleMomentumBegin; }, [handleMomentumBegin]);
  useEffect(() => { _momentumEndRef.current = handleMomentumSettleFromUI; }, [handleMomentumSettleFromUI]);

  // Scroll handler worklet — created ONCE, never recreated
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      'worklet';
      scrollX.value = event.contentOffset.x;
    },
    onBeginDrag: () => {
      'worklet';
      isScrolling.value = true;
      runOnJS(stableOnBeginDrag)();
    },
    onEndDrag: (event) => {
      'worklet';
      isScrolling.value = false;
      runOnJS(stableOnEndDrag)(event.contentOffset.x);
    },
    onMomentumBegin: () => {
      'worklet';
      runOnJS(stableOnMomentumBegin)();
    },
    onMomentumEnd: (event) => {
      'worklet';
      isScrolling.value = false;
      runOnJS(stableOnMomentumEnd)(event.contentOffset.x);
    },
  }, []); // Empty deps — worklet created once

  // Cleanup
  useEffect(() => {
    return () => {
      if (scrollSettleTimerRef.current) clearTimeout(scrollSettleTimerRef.current);
      if (transitionTimerRef.current) clearTimeout(transitionTimerRef.current);
      if (endDragSettleTimerRef.current) clearTimeout(endDragSettleTimerRef.current);
      if (focusDwellTimerRef.current !== null) { clearTimeout(focusDwellTimerRef.current); focusDwellTimerRef.current = null; }
      if (mountNotificationTimerRef.current !== null) { clearTimeout(mountNotificationTimerRef.current); mountNotificationTimerRef.current = null; }
      if (settleRafRef.current !== null) cancelAnimationFrame(settleRafRef.current);
    };
  }, []);

  const containerAnimatedStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
    transform: [{ translateY: slideDownTranslate.value }],
  }));

  // Stable card select handlers
  const handleCardSelect = useCallback((mission: Mission) => {
    onSelectMissionRef.current(mission);
  }, []);

  const selectHandlersRef = useRef<Record<string, () => void>>({});
  const getSelectHandler = useCallback((mission: Mission) => {
    if (!selectHandlersRef.current[mission.id]) {
      selectHandlersRef.current[mission.id] = () => handleCardSelect(mission);
    }
    return selectHandlersRef.current[mission.id];
  }, [handleCardSelect]);

  useEffect(() => {
    const ids = new Set(missions.map(m => m.id));
    const handlers = selectHandlersRef.current;
    for (const key of Object.keys(handlers)) {
      if (!ids.has(key)) delete handlers[key];
    }
  }, [missions]);

  // Fully stable renderCard — reads refs only, zero JS-thread state captures.
  // MEMORY OPTIMIZATION (v11.1): streetPath/userLocation props removed from
  // MissionCard — the card never rendered them, yet renderCard was computing
  // streetPath for every card on every render pass. This eliminates per-card
  // ref reads and conditional allocation during rapid swipes.
  const renderCard = useCallback(({ item, index }: { item: Mission; index: number }) => {
    return (
      <MissionCard
        mission={item}
        index={index}
        scrollX={scrollX}
        cardWidth={layout.cardWidth}
        snapInterval={layout.snapInterval}
        onSelect={getSelectHandler(item)}
        isLowPowerMode={isLowPowerMode}
      />
    );
  }, [scrollX, layout.cardWidth, layout.snapInterval, getSelectHandler, isLowPowerMode]);

  const keyExtractor = useCallback((item: Mission) => item.id, []);

  const getItemLayout = useCallback((_: unknown, index: number) => ({
    length: layout.snapInterval,
    offset: layout.snapInterval * index,
    index,
  }), [layout.snapInterval]);

  // ═══════════════════════════════════════════════════════════════════════
  // BOUNDED PAGINATION: Sliding window of dots capped at MAX_VISIBLE_DOTS
  // ═══════════════════════════════════════════════════════════════════════
  // For ≤MAX_VISIBLE_DOTS missions: render all dots (no change from before).
  // For >MAX_VISIBLE_DOTS missions: render a sliding window centered on the
  // settled card. This prevents creating hundreds of <View> elements and
  // re-rendering them all on every swipe.
  const paginationDots = useMemo<number[]>(() => {
    const total = missions.length;
    if (total <= MAX_VISIBLE_DOTS) {
      // Small set — show all dots
      return Array.from({ length: total }, (_, i) => i);
    }
    // Sliding window: center on settledIndex
    const halfWindow = Math.floor(MAX_VISIBLE_DOTS / 2);
    let start = settledIndex - halfWindow;
    let end = settledIndex + halfWindow;

    // Clamp to bounds
    if (start < 0) {
      end += -start;
      start = 0;
    }
    if (end >= total) {
      start -= (end - total + 1);
      end = total - 1;
      if (start < 0) start = 0;
    }

    const dots: number[] = [];
    for (let i = start; i <= end; i++) dots.push(i);
    return dots;
  }, [missions.length, settledIndex]);

  if (!isVisible || missions.length === 0) return null;

  return (
    <Animated.View
      style={[styles.container, { height: layout.totalHeight }, containerAnimatedStyle]}
    >
      {/* Gradient backdrop — soft fade from transparent to near-opaque */}
      <View style={styles.backgroundLayer} pointerEvents="none">
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.82)']}
          locations={[0, 0.3, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <View style={styles.contentLayer} pointerEvents="box-none">
        {/* Dismiss button */}
        <TouchableOpacity
          style={styles.dismissButton}
          onPress={() => onDismissRef.current()}
          hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
          activeOpacity={0.7}
        >
          <View style={styles.dismissButtonInner}>
            <Text style={styles.dismissButtonText}>✕</Text>
          </View>
        </TouchableOpacity>

        {/* Slim header */}
        <View style={styles.header} pointerEvents="none">
          <Text style={styles.headerTitle}>Choose Your Adventure</Text>
          <Text style={styles.headerSubtitle}>
            {missions.length} mission{missions.length !== 1 ? 's' : ''} available · swipe to explore
          </Text>
        </View>

        {/* Carousel */}
        <View style={[styles.carouselWrapper, CAROUSEL_WRAPPER_HEIGHT_STYLE]} pointerEvents="box-none">
          <Animated.FlatList
            ref={flatListRef}
            data={missions}
            renderItem={renderCard}
            keyExtractor={keyExtractor}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToOffsets={snapOffsets}
            snapToAlignment="start"
            decelerationRate={Platform.OS === 'ios' ? 0.985 : 0.982}
            disableIntervalMomentum={true}
            removeClippedSubviews={false}
            // ── MEMORY GUARD: Tuned rendering params to prevent heap spikes ──
            // initialNumToRender=3: mount only visible card + 1 neighbor each side
            // maxToRenderPerBatch=2: cap per-batch renders so rapid swiping doesn't
            //   trigger mass card allocation (was missions.length → O(n) per swipe)
            // windowSize=5: keep ~2 screens each direction = 2-3 cards buffered,
            //   but removeClippedSubviews=false still prevents SVG destruction on Android
            initialNumToRender={3}
            maxToRenderPerBatch={2}
            windowSize={5}
            updateCellsBatchingPeriod={50}
            contentContainerStyle={listContentContainerStyle}
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            getItemLayout={getItemLayout}
            bounces={true}
            bouncesZoom={false}
            overScrollMode="never"
            scrollEnabled={true}
            nestedScrollEnabled={false}
          />
        </View>

        {/* Pagination indicators — bounded to MAX_VISIBLE_DOTS to prevent
             O(n) View allocations when swiping through hundreds of missions.
             Shows a sliding window of dots around the settled card. */}
        <View style={indicatorsStyle} pointerEvents="none">
          {paginationDots.map((dotIndex) => (
            <View
              key={dotIndex}
              style={[styles.indicator, dotIndex === settledIndex && styles.indicatorActive]}
            />
          ))}
        </View>
      </View>
    </Animated.View>
  );
};

/**
 * React.memo wrapper with custom comparator.
 * Intentionally skips userLocation and all callbacks (accessed via stable refs).
 */
/**
 * React.memo wrapper with custom comparator.
 * v11.1: Removed focusedPreviewMissionId/focusedPreviewPath from comparator —
 * those props were removed because MissionCard never rendered route data.
 * Their presence in the comparator was forcing a full carousel re-render on
 * every focus change, cascading through all layout hooks and callback closures
 * for zero visual effect. This fix eliminates 1 full re-render per swipe settle.
 */
export const HorizontalQuestCarousel = React.memo(
  HorizontalQuestCarouselInner,
  (prev, next) => {
    if (prev.isVisible !== next.isVisible) return false;
    if (prev.isMissionAccepted !== next.isMissionAccepted) return false;
    if (prev.missions !== next.missions) return false;
    if (prev.isLowPowerMode !== next.isLowPowerMode) return false;
    return true;
  }
);

HorizontalQuestCarousel.displayName = 'HorizontalQuestCarousel';

// ============================================================================
// STYLES — Premium Compact Aesthetic
// ============================================================================
const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 900,
  },
  backgroundLayer: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  contentLayer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
  },

  // ── Dismiss button ─────────────────────────────────────────────────────────
  dismissButton: {
    position: 'absolute',
    top: 18,
    right: 22,
    zIndex: 100,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 8,
  },
  dismissButtonInner: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(0,0,0,0.50)',
  },
  dismissButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },

  // ── Slim header ────────────────────────────────────────────────────────────
  header: {
    paddingHorizontal: 28,
    paddingTop: 28,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '900',
    color: '#fff',
    marginBottom: 5,
    letterSpacing: -0.9,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  headerSubtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.78)',
    fontWeight: '500',
    letterSpacing: 0.1,
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },

  // ── Carousel wrapper ───────────────────────────────────────────────────────
  carouselWrapper: {
    width: '100%',
    overflow: 'visible',
  },
  cardWrapper: {
    height: CARD_HEIGHT,
    justifyContent: 'center',
  },
  cardContainer: {
    flex: 1,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.14)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.30,
    shadowRadius: 32,
    elevation: 20,
  },
  cardBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.93)',
  },
  glassBorder: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  accentGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 4,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.7,
    shadowRadius: 16,
  },
  cardContent: {
    flex: 1,
    overflow: 'hidden',
  },
  cardContentContainer: {
    padding: 18,
    paddingBottom: 0,
  },

  // ── Title row ──────────────────────────────────────────────────────────────
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  questTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '900',
    color: '#111',
    lineHeight: 25,
    letterSpacing: -0.6,
  },
  vibeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.96)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    gap: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.07,
    shadowRadius: 3,
    elevation: 2,
  },
  vibeIcon: {
    fontSize: 13,
  },
  vibeLabel: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.1,
  },

  // ── Mission Brief ──────────────────────────────────────────────────────────
  briefContainer: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
  },
  briefLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  briefText: {
    fontSize: 13,
    color: '#2a2a2a',
    lineHeight: 18,
    fontWeight: '500',
  },

  // ── Tags row ───────────────────────────────────────────────────────────────
  tagsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    gap: 4,
  },
  tagIcon: {
    fontSize: 12,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  // ── Metrics grid ───────────────────────────────────────────────────────────
  metricsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  metricCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
    gap: 4,
  },
  metricIconText: {
    fontSize: 16,
  },
  metricValue: {
    fontSize: 14,
    fontWeight: '900',
    color: '#111',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  metricLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#666',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    textAlign: 'center',
  },

  // ── Destination badge — Real POI details ─────────────────────────────────
  destinationBadge: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
    overflow: 'hidden',
  },
  destinationTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  destinationCategoryIcon: {
    fontSize: 20,
  },
  destinationNameBlock: {
    flex: 1,
  },
  destinationName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111',
    letterSpacing: -0.2,
  },
  destinationCategory: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginTop: 1,
  },
  ratingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 193, 7, 0.12)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 3,
  },
  ratingStar: {
    fontSize: 11,
  },
  ratingValue: {
    fontSize: 12,
    fontWeight: '800',
    color: '#444',
  },
  destinationBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  addressRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  addressIcon: {
    fontSize: 10,
  },
  addressText: {
    flex: 1,
    fontSize: 11,
    color: '#777',
    fontWeight: '500',
  },
  openNowBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(34, 197, 94, 0.10)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  openNowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#22C55E',
  },
  openNowText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#16A34A',
    letterSpacing: 0.2,
  },
  discoveryRibbon: {
    position: 'absolute',
    top: 0,
    right: 0,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderBottomLeftRadius: 8,
  },
  discoveryRibbonText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#fff',
    letterSpacing: 0.5,
  },

  // ── Spacer + fade overlay ──────────────────────────────────────────────────
  buttonSpacer: {
    height: 80,
  },
  fadeOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 110,
    zIndex: 5,
  },

  // ── Accept Mission CTA ─────────────────────────────────────────────────────
  acceptButton: {
    position: 'absolute',
    bottom: 18,
    left: 18,
    right: 18,
    borderRadius: 18,
    overflow: 'hidden',
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 12,
  },
  acceptButtonPressed: {
    transform: [{ scale: 0.985 }],
    opacity: 0.94,
  },
  acceptButtonGradient: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 28,
    gap: 10,
  },
  acceptButtonGradientPressed: {
    opacity: 0.94,
  },
  acceptButtonText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.3,
    textShadowColor: 'rgba(0,0,0,0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 5,
  },
  acceptButtonArrow: {
    fontSize: 20,
    color: '#fff',
    fontWeight: '900',
  },

  // ── Low-Power Mode styles ──────────────────────────────────────────────────
  lpVibeChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    alignSelf: 'flex-start' as const,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1.5,
    backgroundColor: 'transparent',
  },
  lpBriefContainer: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
    backgroundColor: 'transparent',
  },
  lpMetricCard: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  lpAcceptButtonInner: {
    flexDirection: 'row' as const,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingVertical: 16,
    paddingHorizontal: 28,
    gap: 10,
    borderRadius: 18,
  },

  // ── Pagination indicators ──────────────────────────────────────────────────
  indicators: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 10,
  },
  indicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.38)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  indicatorActive: {
    width: 26,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#fff',
    shadowColor: '#fff',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 10,
  },
});
