/**
 * ============================================================================
 * 🧭 NAVIGATION HUD – Glassmorphism Heads-Up Display
 * ============================================================================
 *
 * Premium glassmorphism overlay for active quest navigation. Includes:
 * - Top card: Navigation instruction with next waypoint direction
 * - Bottom HUD: Tactical distance readout + compass + focus objective button
 *
 * Uses the off-white / gold / charcoal grey palette throughout.
 */

import React, { useEffect, useRef, memo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Animated,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, FontSizes, Spacing, BorderRadius } from '@/constants/theme';

// ============================================================================
// TYPES
// ============================================================================

interface NavigationHUDProps {
  /** Whether the HUD is visible (during active quest) */
  isVisible: boolean;
  /** Distance remaining in meters */
  metersRemaining: number;
  /** Quest title / next instruction */
  questTitle: string;
  /** Destination name if available */
  destinationName?: string;
  /** Bearing to destination in degrees (0-360) */
  bearingToDest?: number;
  /** User's current heading */
  userHeading?: number;
  /** Whether the user is currently on the gold path */
  isOnPath?: boolean;
  /** Whether the follow mode is active */
  isFollowMode: boolean;
  /** Callback to re-centre map on user */
  onRecenter: () => void;
  /** Callback to toggle follow mode */
  onToggleFollowMode: () => void;
  /** Callback to focus the camera on the objective */
  onFocusObjective?: () => void;
}

// ============================================================================
// HELPERS
// ============================================================================

function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)}m`;
  }
  return `${(meters / 1000).toFixed(1)}km`;
}

function formatDistanceLarge(meters: number): { value: string; unit: string } {
  if (meters < 1000) {
    return { value: `${Math.round(meters)}`, unit: 'm' };
  }
  return { value: `${(meters / 1000).toFixed(1)}`, unit: 'km' };
}

function getDirectionLabel(bearing?: number, userHeading?: number): string {
  if (bearing === undefined) return 'Head towards destination';
  const relativeBearing = bearing - (userHeading || 0);
  const normalised = ((relativeBearing % 360) + 360) % 360;
  if (normalised < 30 || normalised > 330) return 'Continue straight ahead';
  if (normalised >= 30 && normalised < 60) return 'Bear slight right';
  if (normalised >= 60 && normalised < 120) return 'Turn right';
  if (normalised >= 120 && normalised < 150) return 'Turn sharp right';
  if (normalised >= 150 && normalised < 210) return 'Turn around';
  if (normalised >= 210 && normalised < 240) return 'Turn sharp left';
  if (normalised >= 240 && normalised < 300) return 'Turn left';
  return 'Bear slight left';
}

function getDirectionIcon(bearing?: number, userHeading?: number): string {
  if (bearing === undefined) return 'navigate';
  const relativeBearing = bearing - (userHeading || 0);
  const normalised = ((relativeBearing % 360) + 360) % 360;
  if (normalised < 30 || normalised > 330) return 'arrow-up';
  if (normalised >= 30 && normalised < 150) return 'arrow-forward';
  if (normalised >= 150 && normalised < 210) return 'arrow-down';
  return 'arrow-back';
}

/** Estimate walking time in minutes */
function estimateWalkingTime(meters: number): string {
  // Average walking speed ~1.4 m/s (~5 km/h)
  const minutes = Math.round(meters / 84);
  if (minutes < 1) return '<1 min';
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const remainingMin = minutes % 60;
    return remainingMin > 0 ? `${hours}h ${remainingMin}m` : `${hours}h`;
  }
  return `${minutes} min`;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const NavigationHUD = memo<NavigationHUDProps>(
  ({
    isVisible,
    metersRemaining,
    questTitle,
    destinationName,
    bearingToDest,
    userHeading,
    isOnPath,
    isFollowMode,
    onRecenter,
    onToggleFollowMode,
    onFocusObjective,
  }) => {
    const insets = useSafeAreaInsets();
    const slideTopAnim = useRef(new Animated.Value(-120)).current;
    const slideBottomAnim = useRef(new Animated.Value(120)).current;
    const fadeAnim = useRef(new Animated.Value(0)).current;

    // Pulsing animation for tactical distance readout
    const pulseAnim = useRef(new Animated.Value(1)).current;

    // ========================================================================
    // SLIDE IN / OUT ANIMATIONS
    // ========================================================================
    useEffect(() => {
      if (isVisible) {
        Animated.parallel([
          Animated.spring(slideTopAnim, {
            toValue: 0,
            damping: 18,
            stiffness: 120,
            useNativeDriver: true,
          }),
          Animated.spring(slideBottomAnim, {
            toValue: 0,
            damping: 18,
            stiffness: 120,
            useNativeDriver: true,
          }),
          Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 400,
            useNativeDriver: true,
          }),
        ]).start();

        // Start pulsing for distance indicator when close
        if (metersRemaining < 200) {
          Animated.loop(
            Animated.sequence([
              Animated.timing(pulseAnim, {
                toValue: 1.05,
                duration: 800,
                useNativeDriver: true,
              }),
              Animated.timing(pulseAnim, {
                toValue: 1,
                duration: 800,
                useNativeDriver: true,
              }),
            ])
          ).start();
        } else {
          pulseAnim.setValue(1);
        }
      } else {
        Animated.parallel([
          Animated.timing(slideTopAnim, {
            toValue: -120,
            duration: 250,
            useNativeDriver: true,
          }),
          Animated.timing(slideBottomAnim, {
            toValue: 120,
            duration: 250,
            useNativeDriver: true,
          }),
          Animated.timing(fadeAnim, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          }),
        ]).start();
      }
    }, [isVisible, slideTopAnim, slideBottomAnim, fadeAnim, metersRemaining, pulseAnim]);

    if (!isVisible) return null;

    const directionLabel = getDirectionLabel(bearingToDest, userHeading);
    const directionIcon = getDirectionIcon(bearingToDest, userHeading);
    const distParts = formatDistanceLarge(metersRemaining);
    const eta = estimateWalkingTime(metersRemaining);

    // Dynamic urgency level based on distance
    const isClose = metersRemaining < 200;
    const isVeryClose = metersRemaining < 50;

    const TopCardContent = (
      <View style={styles.topCardInner}>
        <View style={styles.directionIconWrap}>
          <Ionicons
            name={directionIcon as any}
            size={22}
            color={Colors.gold}
          />
        </View>
        <View style={styles.topCardText}>
          <Text style={styles.directionLabel} numberOfLines={1}>
            {directionLabel}
          </Text>
          <Text style={styles.destinationLabel} numberOfLines={1}>
            {destinationName || questTitle}
          </Text>
        </View>
        <View style={styles.distanceBadge}>
          <Text style={styles.distanceBadgeText}>
            {formatDistance(metersRemaining)}
          </Text>
        </View>
      </View>
    );

    const MetersContent = (
      <View style={styles.metersInner}>
        {/* Tactical distance readout */}
        <View style={styles.tacticalDistance}>
          <Text style={styles.tacticalLabel}>DIST TO OBJ</Text>
          <View style={styles.tacticalValueRow}>
            <Text
              style={[
                styles.tacticalValue,
                isVeryClose && styles.tacticalValueClose,
              ]}
            >
              {distParts.value}
            </Text>
            <Text
              style={[
                styles.tacticalUnit,
                isVeryClose && styles.tacticalUnitClose,
              ]}
            >
              {distParts.unit}
            </Text>
          </View>
        </View>

        {/* Separator */}
        <View style={styles.tacticalSeparator} />

        {/* ETA and path status */}
        <View style={styles.tacticalETA}>
          <Text style={styles.tacticalLabel}>ETA</Text>
          <Text style={styles.tacticalETAValue}>{eta}</Text>
        </View>

        {/* Path indicator */}
        {isOnPath !== undefined && (
          <View
            style={[
              styles.pathIndicator,
              { backgroundColor: isOnPath ? Colors.gold : Colors.pathGrey },
            ]}
          >
            <Ionicons
              name={isOnPath ? 'checkmark' : 'close'}
              size={10}
              color="#FFF"
            />
          </View>
        )}
      </View>
    );

    return (
      <>
        {/* ================================================================
            TOP CARD – Navigation Instruction
            ================================================================ */}
        <Animated.View
          style={[
            styles.topCard,
            {
              top: insets.top + 70,
              transform: [{ translateY: slideTopAnim }],
              opacity: fadeAnim,
            },
          ]}
          pointerEvents="none"
        >
          {Platform.OS === 'ios' ? (
            <BlurView intensity={70} tint="light" style={styles.blurFill}>
              {TopCardContent}
            </BlurView>
          ) : (
            <View style={[styles.blurFill, styles.androidGlass]}>
              {TopCardContent}
            </View>
          )}
        </Animated.View>

        {/* ================================================================
            BOTTOM HUD – Tactical Distance + Compass + Focus Objective
            ================================================================ */}
        <Animated.View
          style={[
            styles.bottomHUD,
            {
              bottom: insets.bottom + 16,
              transform: [{ translateY: slideBottomAnim }],
              opacity: fadeAnim,
            },
          ]}
          pointerEvents="box-none"
        >
          {/* Tactical distance readout card */}
          <Animated.View
            style={[
              styles.metersCard,
              { transform: [{ scale: isClose ? pulseAnim : 1 }] },
            ]}
          >
            {Platform.OS === 'ios' ? (
              <BlurView intensity={70} tint="light" style={styles.blurFill}>
                {MetersContent}
              </BlurView>
            ) : (
              <View style={[styles.blurFill, styles.androidGlass]}>
                {MetersContent}
              </View>
            )}
          </Animated.View>

          {/* Button group: Focus Objective + Compass */}
          <View style={styles.buttonGroup}>
            {/* Focus Objective button */}
            {onFocusObjective && (
              <TouchableOpacity
                style={styles.focusButton}
                onPress={onFocusObjective}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={['rgba(38, 50, 56, 0.9)', 'rgba(38, 50, 56, 0.95)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.focusGradient}
                >
                  <Ionicons name="scan" size={20} color={Colors.gold} />
                </LinearGradient>
              </TouchableOpacity>
            )}

            {/* Re-center / Follow Mode compass button */}
            <TouchableOpacity
              style={styles.compassButton}
              onPress={onRecenter}
              onLongPress={onToggleFollowMode}
              activeOpacity={0.8}
            >
              <LinearGradient
                colors={
                  isFollowMode
                    ? [Colors.goldLight, Colors.gold]
                    : ['rgba(250,248,240,0.9)', 'rgba(242,237,224,0.95)']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.compassGradient}
              >
                <Ionicons
                  name="compass"
                  size={26}
                  color={isFollowMode ? '#FFFFFF' : Colors.gold}
                />
              </LinearGradient>
              {isFollowMode && <View style={styles.followIndicator} />}
            </TouchableOpacity>
          </View>
        </Animated.View>
      </>
    );
  }
);

NavigationHUD.displayName = 'NavigationHUD';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  // ──── TOP CARD ────
  topCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 8,
  },
  blurFill: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: BorderRadius.xl,
  },
  androidGlass: {
    backgroundColor: 'rgba(250, 248, 240, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.2)',
  },
  topCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  directionIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(200, 168, 78, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.sm + 2,
  },
  topCardText: {
    flex: 1,
    marginRight: Spacing.sm,
  },
  directionLabel: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.charcoal,
    letterSpacing: 0.2,
  },
  destinationLabel: {
    fontSize: FontSizes.sm,
    color: Colors.charcoalLight,
    marginTop: 1,
  },
  distanceBadge: {
    backgroundColor: 'rgba(200, 168, 78, 0.15)',
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 1,
    borderRadius: BorderRadius.md,
  },
  distanceBadgeText: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.gold,
  },

  // ──── BOTTOM HUD ────
  bottomHUD: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metersCard: {
    flex: 1,
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
    marginRight: Spacing.sm + 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 6,
  },
  metersInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },

  // ──── TACTICAL DISTANCE READOUT ────
  tacticalDistance: {
    marginRight: Spacing.sm,
  },
  tacticalLabel: {
    fontSize: 8,
    fontWeight: '700',
    color: Colors.gold,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    opacity: 0.8,
  },
  tacticalValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  tacticalValue: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.charcoal,
    letterSpacing: -0.5,
  },
  tacticalValueClose: {
    color: Colors.gold,
  },
  tacticalUnit: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.charcoalLight,
    marginLeft: 2,
  },
  tacticalUnitClose: {
    color: Colors.goldDark,
  },
  tacticalSeparator: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(200, 168, 78, 0.3)',
    marginHorizontal: Spacing.sm,
  },
  tacticalETA: {
    flex: 1,
  },
  tacticalETAValue: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.charcoal,
  },

  pathIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // ──── BUTTON GROUP ────
  buttonGroup: {
    flexDirection: 'column',
    gap: 8,
    alignItems: 'center',
  },

  // ──── FOCUS OBJECTIVE BUTTON ────
  focusButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 6,
  },
  focusGradient: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.goldBorder,
  },

  // ──── COMPASS BUTTON ────
  compassButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    shadowColor: Colors.gold,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  compassGradient: {
    width: 54,
    height: 54,
    borderRadius: 27,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.5)',
  },
  followIndicator: {
    position: 'absolute',
    bottom: -2,
    alignSelf: 'center',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.gold,
    borderWidth: 1.5,
    borderColor: '#FFF',
  },
});
