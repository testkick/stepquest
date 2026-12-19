import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  Text,
  Platform,
  Pressable,
  Animated,
  AppState,
  Dimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, usePathname } from 'expo-router';

import { PulsingMarker } from '@/components/PulsingMarker';
import { DiscoveryCard } from '@/components/DiscoveryCard';
import { DiagnosticPanel } from '@/components/DiagnosticPanel';
import { DebugOverlay } from '@/components/DebugOverlay';
import { ScanAreaButton } from '@/components/ScanAreaButton';
import { FloatingActionButton } from '@/components/FloatingActionButton';
import { HorizontalQuestCarousel, CAROUSEL_OVERLAY_BASE_HEIGHT } from '@/components/HorizontalQuestCarousel';
import { PremiumDestinationMarker } from '@/components/PremiumDestinationMarker';
import { PremiumUserMarker } from '@/components/PremiumUserMarker';
// SILENT LEDGER: OperativeProfileSetup deferred to Ledger Authorization flow
import { LocationOffBanner, MapCenterPin } from '@/components/LocationOffBanner';
import { UnfinishedReconOverlay } from '@/components/UnfinishedReconOverlay';
import { useDataBackbone } from '@/hooks/useDataBackbone';
import { logQuestSegment, completeQuestLog, sendHeartbeat, interruptQuestLog } from '@/services/dataBackboneService';
import { updateBackgroundHeartbeatData } from '@/services/backgroundHeartbeat';
import { useSync } from '@/contexts/SyncContext';
import { enqueueHeartbeat } from '@/services/syncEngine';
import { ActiveMissionPanel } from '@/components/ActiveMissionPanel';
import { NavigationHUD } from '@/components/NavigationHUD';
import { TacticalEdgeIndicators } from '@/components/TacticalEdgeIndicators';
import UnifiedTacticalCommandPanel from '@/components/UnifiedTacticalCommandPanel';
import LevelUpOverlay from '@/components/LevelUpOverlay';
import ReconSummaryOverlay from '@/components/ReconSummaryOverlay';
import * as Haptics from 'expo-haptics';
import * as ExpoLocation from 'expo-location';
import { usePlayerProgression } from '@/hooks/usePlayerProgression';
import { usePassiveXP } from '@/hooks/usePassiveXP';
import { LevelUpData } from '@/types/progression';
import {
  calculateRegionForRoute,
  isRegionSignificantlyDifferent,
} from '@/utils/mapRegion';
import { isValidCoordinate, isValidCoordinateFast, validateLocation } from '@/utils/coordinateValidation';
import { validateRegion, isRegionValid, PREMIUM_FALLBACK_REGION } from '@/utils/regionValidator';
import {
  getAbsoluteSafeMarkerCoordinate,
  isNearNullIsland,
} from '@/utils/coordinateFirewall';
import { locationGuardrail } from '@/utils/persistentLocationGuardrail';
import { getPremiumRouteStyle, getPreviewRouteStyle } from '@/utils/premiumRouteStyles';
import {
  isCoordinateValidStrict as sanityIsValidStrict,
  globalScanLock,
  globalCarouselLock,
} from '@/utils/coordinateSanitySystem';
import {
  updateUserLocationGlobal,
  getBestUserLocation,
} from '@/services/trustedCoordinateCache';
import { simplifyPathAggressive, simplifyPathConservative, getSimplificationStats } from '@/utils/pathSimplification';
import { validateRouteForRendering } from '@/utils/routeValidation';
import { useStickyLocation } from '@/hooks/useStickyLocation';
import { usePedometer } from '@/hooks/usePedometer';
import { useBattery } from '@/hooks/useBattery';
import { useMission } from '@/hooks/useMission';
import { useStepSync } from '@/hooks/useStepSync';
import { usePermissions } from '@/hooks/usePermissions';
import { usePermissionStatus } from '@/hooks/usePermissionStatus';
import { useDisplayCoordinates } from '@/hooks/useDisplayCoordinates';
import { useHealth } from '@/hooks/useHealth';
import { useSettlementBuffer } from '@/hooks/useSettlementBuffer';
import { useDoubleBufferedRoute } from '@/hooks/useDoubleBufferedRoute';
import { useLockdownProtocol } from '@/hooks/useLockdownProtocol';
import { useSingleSourceRoute } from '@/hooks/useSingleSourceRoute';
import { useMissionActivitySync } from '@/hooks/useMissionActivitySync';
// v5: atomicGateSingleCoordinate and propLevelKillSwitch removed from marker gates
// (over-aggressive gating caused markers to disappear on iOS)
import { Mission } from '@/types/mission';
import { Colors, Spacing, BorderRadius, Shadows, FontSizes } from '@/constants/theme';
import { daylightMapStyle, afterdarkMapStyle } from '@/constants/mapStyles';
import { useAfterdark } from '@/hooks/useAfterdark';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from '@/components/MapLib';
import { MapAnchorOverlay } from '@/components/MapAnchorOverlay';
import { LocationSearchingOverlay } from '@/components/LocationSearchingOverlay';
import { PreviewRouteOverlay } from '@/components/PreviewRouteOverlay';
import { TacticalStartMarker } from '@/components/TacticalStartMarker';
import { getViewportRatios } from '@/utils/viewportFraming';
import { LRUPathCache } from '@/utils/lruPathCache';
import { MapErrorBoundary } from '@/components/MapErrorBoundary';
import { VacuumTubeIndicator } from '@/components/VacuumTubeIndicator';
import { BrassCompass } from '@/components/BrassCompass';
import { BrassReticle } from '@/components/BrassReticle';
import { useTrackingEngine } from '@/hooks/useTrackingEngine';
import { useInertialDampening } from '@/hooks/useInertialDampening';
import { useHeavyHeadingDampening } from '@/hooks/useHeavyHeadingDampening';
import { MagneticGlideMarker } from '@/components/MagneticGlideMarker';
// processCartographicTrail import removed — walked route polyline disabled
import { RecenterButton } from '@/components/RecenterButton';
import { TacticalDebriefPanel } from '@/components/TacticalDebriefPanel';
import { RelicDiscoveryModal } from '@/components/RelicDiscoveryModal';
import { NarrativeEncounterModal } from '@/components/NarrativeEncounterModal';
import { WeatherOverlay } from '@/components/WeatherOverlay';
import { SanctumButton } from '@/components/SanctumButton';
import { VitalitySanctum } from '@/components/VitalitySanctum';
import { useRelicDiscovery } from '@/hooks/useRelicDiscovery';
import { useNarrativeEncounters } from '@/hooks/useNarrativeEncounters';
import { fetchWeather, WeatherState } from '@/services/weatherService';

// Street-level zoom deltas (~50-100m view) for on-the-ground navigation
const LATITUDE_DELTA = 0.003;
const LONGITUDE_DELTA = 0.003;
// Wider overview used during idle / pre-quest state
const IDLE_LATITUDE_DELTA = 0.008;
const IDLE_LONGITUDE_DELTA = 0.008;

// ============================================================================
// 🎭 ZERO-EMPTY-FRAME STRATEGY CONFIGURATION
// ============================================================================
// Enable the opacity kill switch for sub-frame flicker masking
// Set to true to activate the "nuclear option" that hides the map for 1 frame
// during route transitions to mask any remaining coordinate jumps
const ENABLE_OPACITY_KILL_SWITCH = false; // Disabled by default - anchor overlay should be sufficient

// ============================================================================
// MAP STYLES – Imported from constants/mapStyles.ts
// ============================================================================
// Daylight Mode: Clean, high-visibility parchment for bright conditions
// Afterdark Mode: Tactical Gold dark theme for night operations
// Mode selection is handled by the useAfterdark() hook inside the component
// ============================================================================

// ========================================================================
// 🚀 OPTIMIZED POLYLINE: Memoized component for buttery-smooth rendering
// ========================================================================
interface OptimizedPolylineProps {
  coordinates: { latitude: number; longitude: number }[];
  strokeColor: string;
  strokeWidth: number;
  lineDashPattern?: number[];
  keyPrefix: string;
  zIndex: number;
  aggressive?: boolean; // Use aggressive simplification for preview/carousel
}

const OptimizedPolyline = React.memo<OptimizedPolylineProps>(
  ({ coordinates, strokeColor, strokeWidth, lineDashPattern, keyPrefix, zIndex, aggressive = false }) => {
    // ========================================================================
    // 🛡️ FINAL RENDER GUARD: Strict Pre-Render Validation
    // ========================================================================
    // This is the ABSOLUTE FINAL guard before rendering.
    // If validation fails, DO NOT RENDER - keep previous route visible via double-buffer
    const validationResult = React.useMemo(() => {
      return validateRouteForRendering(coordinates, 2, `POLYLINE-${keyPrefix}`);
    }, [coordinates, keyPrefix]);

    // ========================================================================
    // 🚨 DATA SANITIZATION: Secondary layer (belt and suspenders)
    // ========================================================================
    // At this point we know all coordinates are valid, but we still
    // apply filtering as a backup defense layer
    // NOTE: We must call this hook unconditionally before any early returns
    const sanitizedInput = React.useMemo(() => {
      // Use validated coordinates if available, otherwise use empty array
      const coordsToProcess = validationResult.isValid ? validationResult.validCoordinates! : [];
      const EPSILON = 0.00001;
      const filtered = coordsToProcess.filter(coord => {
        // Reject null/undefined
        if (!coord || coord.latitude === undefined || coord.longitude === undefined) {
          if (__DEV__) console.warn('⚠️ POLYLINE FILTER: Removed null/undefined coordinate');
          return false;
        }

        // Reject exact (0,0)
        if (coord.latitude === 0 && coord.longitude === 0) {
          if (__DEV__) console.error('🚫 POLYLINE FILTER: Removed Null Island (0,0) coordinate');
          return false;
        }

        // Reject near-zero
        if (Math.abs(coord.latitude) < EPSILON && Math.abs(coord.longitude) < EPSILON) {
          if (__DEV__) console.error('🚫 POLYLINE FILTER: Removed near-zero coordinate', coord);
          return false;
        }

        // Reject out of bounds
        if (Math.abs(coord.latitude) > 90 || Math.abs(coord.longitude) > 180) {
          if (__DEV__) console.error('🚫 POLYLINE FILTER: Removed out-of-bounds coordinate', coord);
          return false;
        }

        return true;
      });

      if (filtered.length < coordsToProcess.length) {
        if (__DEV__) console.warn(`🚨 POLYLINE SANITIZATION [${keyPrefix}]: Removed ${coordsToProcess.length - filtered.length} invalid points`);
      }

      return filtered;
    }, [validationResult.isValid, validationResult.validCoordinates, keyPrefix]);

    // Memoize the simplified coordinates to prevent re-computation
    const simplifiedCoords = React.useMemo(() => {
      if (sanitizedInput.length <= 2) {
        // No simplification needed for straight lines
        return sanitizedInput;
      }

      const simplified = aggressive
        ? simplifyPathAggressive(sanitizedInput)
        : simplifyPathConservative(sanitizedInput);

      const stats = getSimplificationStats(sanitizedInput, simplified);
      if (__DEV__) {
        console.log(`📉 Path simplified [${keyPrefix}]:`, {
          original: stats.originalCount,
          simplified: stats.simplifiedCount,
          reduction: `${stats.reductionPercent.toFixed(1)}%`,
        });
      }

      return simplified;
    }, [sanitizedInput, aggressive, keyPrefix]);

    // ========================================================================
    // FINAL RENDER DECISION: Check all validation conditions
    // ========================================================================
    // REJECT rendering if validation failed OR insufficient coordinates
    if (!validationResult.isValid) {
      if (__DEV__) {
        console.error(
          `🚫 POLYLINE RENDER BLOCKED [${keyPrefix}]: ${validationResult.reason}`
        );
      }
      return null;
    }

    if (simplifiedCoords.length < 2) {
      if (__DEV__) console.error(`🚫 POLYLINE [${keyPrefix}]: Not enough valid coordinates after processing`);
      return null;
    }

    return (
      <Polyline
        key={`${keyPrefix}-${simplifiedCoords.length}`}
        coordinates={simplifiedCoords}
        strokeColor={strokeColor}
        strokeWidth={strokeWidth}
        lineDashPattern={lineDashPattern}
        lineCap="round"
        zIndex={zIndex}
      />
    );
  },
  // Custom comparison: only re-render if coordinates array length or first/last points change
  (prevProps, nextProps) => {
    if (prevProps.keyPrefix !== nextProps.keyPrefix) return false;
    if (prevProps.coordinates.length !== nextProps.coordinates.length) return false;
    if (prevProps.strokeColor !== nextProps.strokeColor) return false;
    if (prevProps.aggressive !== nextProps.aggressive) return false;

    // Check if first and last coordinates changed (quick check for path changes)
    const prevFirst = prevProps.coordinates[0];
    const prevLast = prevProps.coordinates[prevProps.coordinates.length - 1];
    const nextFirst = nextProps.coordinates[0];
    const nextLast = nextProps.coordinates[nextProps.coordinates.length - 1];

    if (!prevFirst || !prevLast || !nextFirst || !nextLast) return false;

    return (
      prevFirst.latitude === nextFirst.latitude &&
      prevFirst.longitude === nextFirst.longitude &&
      prevLast.latitude === nextLast.latitude &&
      prevLast.longitude === nextLast.longitude
    );
  }
);

OptimizedPolyline.displayName = 'OptimizedPolyline';

// Web fallback component
const WebMapFallback: React.FC = () => {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.webFallbackContainer}>
      <View style={styles.webFallbackPattern}>
        {[...Array(8)].map((_, i) => (
          <View
            key={`h-${i}`}
            style={[
              styles.gridLineHorizontal,
              { top: `${(i + 1) * 12}%` },
            ]}
          />
        ))}
        {[...Array(6)].map((_, i) => (
          <View
            key={`v-${i}`}
            style={[
              styles.gridLineVertical,
              { left: `${(i + 1) * 16}%` },
            ]}
          />
        ))}
      </View>

      <View style={[styles.webFallbackContent, { paddingTop: insets.top + 120 }]}>
        <View style={styles.markerPreviewContainer}>
          <PulsingMarker size={32} /> {/* No coordinate validation needed for preview */}
        </View>

        <View style={styles.webIconContainer}>
          <Ionicons name="map" size={64} color={Colors.primary} />
        </View>

        <Text style={styles.webFallbackTitle}>Explorer Map</Text>
        <Text style={styles.webFallbackSubtitle}>
          Interactive map view is available on mobile devices
        </Text>

        <View style={styles.deviceIndicator}>
          <Ionicons name="phone-portrait-outline" size={20} color={Colors.accent} />
          <Text style={styles.deviceIndicatorText}>
            Open on iOS or Android for the full experience
          </Text>
        </View>

        <View style={styles.featureList}>
          <View style={styles.featureItem}>
            <Ionicons name="location" size={18} color={Colors.primary} />
            <Text style={styles.featureText}>Real-time GPS tracking</Text>
          </View>
          <View style={styles.featureItem}>
            <Ionicons name="footsteps" size={18} color={Colors.primary} />
            <Text style={styles.featureText}>Step counting & distance</Text>
          </View>
          <View style={styles.featureItem}>
            <Ionicons name="compass" size={18} color={Colors.primary} />
            <Text style={styles.featureText}>AI-generated walking quests</Text>
          </View>
        </View>
      </View>
    </View>
  );
};

export default function ExplorerDashboard() {
  const mapRef = useRef<any>(null);
  const insets = useSafeAreaInsets();
  // Track current path so the guard never fires a new redirect when the user is
  // already in an onboarding modal presented on top of this screen.
  const currentPathname = usePathname();
  // Prevent the guard from redirecting more than once per mount until conditions change
  const guardHasFiredRef = useRef(false);
  // Ref so volatile insets value is accessible inside stable useCallback closures
  const insetsBottomRef = useRef(insets.bottom);
  useEffect(() => { insetsBottomRef.current = insets.bottom; }, [insets.bottom]);
  const [isMapReady, setIsMapReady] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  // ========================================================================
  // 🌦️ WEATHER STATE: Real-world weather for map overlays
  // ========================================================================
  const [weatherState, setWeatherState] = useState<WeatherState | null>(null);
  const weatherFetchedRef = useRef(false);

  // ========================================================================
  // 🌗 AFTERDARK MODE: Time-based theme switching (Daylight/Afterdark)
  // ========================================================================
  // Daylight (06:00–19:59): Clean light map with high outdoor readability
  // Afterdark (20:00–05:59): Tactical Gold dark map with glowing streets
  // Transitions automatically based on time of day.
  const { isAfterdark, toggle: toggleThemeMode } = useAfterdark();
  const activeMapStyle = useMemo(
    () => (isAfterdark ? afterdarkMapStyle : daylightMapStyle),
    [isAfterdark]
  );

  // ========================================================================
  // 🗺️ MAP VISIBILITY GATE: Prevent Null Island flash on startup
  // ========================================================================
  // The native MapView can briefly show (0,0) before initialRegion takes effect.
  // We keep the map invisible until onMapReady fires AND we've confirmed/forced
  // the correct camera position, then fade it in for a premium feel.
  const mapFadeAnim = useRef(new Animated.Value(0)).current;
  const hasConfirmedMapPosition = useRef(false);
  // State-based map visibility flag – triggers re-renders for overlay dismissal
  const [hasMapFadedInState, setHasMapFadedInState] = useState(false);

  // ========================================================================
  // 🎥 CAMERA ANIMATION THROTTLE: Prevent stuttering during rapid swipes
  // ========================================================================
  // Single-slot "last-wins" debounce: stores the RAF ID so old frames can
  // be cancelled before the next swipe's animation fires.  The complex
  // multi-branch cameraAnimationInProgressRef pattern that previously
  // caused race conditions on iOS has been replaced with this simpler model:
  //   1. Each handleFocusedMissionChange cancels any pending RAF + timer
  //   2. A single 250ms timer defers the camera move to let swipes settle
  //   3. The RAF fires once, checks reqId, then calls safeAnimateToRegion
  // This eliminates all races between stale RAF callbacks and new swipes.
  const pendingRafIdRef = useRef<number | null>(null);
  const pendingCameraAnimationRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // v11.1: Tracked timer for camera ownership release after route preview animation.
  // Without tracking, rapid swipes stacked uncancellable setTimeout callbacks
  // (one per swipe) that could fire after the carousel is dismissed. While
  // the callbacks are idempotent (guarded ref write), the timer accumulation
  // itself was unnecessary work for the JS timer queue.
  const cameraOwnerReleaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Legacy flag kept for safeAnimateToRegion's queue path (harmless but unused)
  const cameraAnimationInProgressRef = useRef(false);

  // ========================================================================
  // 🎛️ CAMERA COORDINATION SYSTEM: Prevents GMSMapView thrashing
  // ========================================================================
  // Tracks which subsystem currently "owns" camera control. Only the owner
  // may issue camera animations. This prevents the crash caused by
  // user-location follow mode and route-based carousel animations competing
  // for the native GMSMapView camera simultaneously.
  //
  // Owners:
  //   'none'         – no active owner, any system may animate
  //   'routePreview' – carousel route preview / focused mission camera
  //   'routeFrame'   – post-acceptance route framing sequence
  //   'followUser'   – heading-based follow mode during active quest
  //
  // Rules:
  //   • When carousel is visible (selecting state), followUser is suppressed
  //   • Route animations claim ownership and release on completion
  //   • Follow mode checks ownership before every animateCamera call
  type CameraOwner = 'none' | 'routePreview' | 'routeFrame' | 'followUser';
  const cameraOwnerRef = useRef<CameraOwner>('none' as CameraOwner);
  // Timestamp when the last route-based camera animation was initiated.
  // Follow mode respects a cooldown period after route animations to prevent
  // the native map from thrashing between two competing camera targets.
  const routeAnimationTimestampRef = useRef<number>(0);
  // Cooldown in ms: follow mode will NOT fire within this window after a
  // route-based animation starts. Must exceed the longest route animation
  // duration (typically 500-1200ms) to guarantee the native animation has
  // fully settled before follow mode resumes camera control.
  const ROUTE_ANIMATION_COOLDOWN_MS = 1500;

  // ========================================================================
  // 🔢 FOCUSED MISSION REQUEST ID: Cancel stale in-flight direction fetches
  // ========================================================================
  // Each call to handleFocusedMissionChange increments this counter.
  // Before any state update, the current value is compared to the captured
  // ID at call time. If they differ, a newer swipe has started and this
  // result is discarded – preventing memory staircase from stale closures.
  const focusedMissionReqIdRef = useRef(0);

  // ========================================================================
  // 📦 CACHED DYNAMIC IMPORT: Eliminates microtask yield on every swipe
  // ========================================================================
  // `await import()` yields to the microtask queue even when the module is
  // already cached by the bundler. During rapid swiping, this creates an
  // unnecessary async gap per focus change where multiple closures can stack
  // up before the reqId guard fires. Caching the resolved module reference
  // makes subsequent calls synchronous (zero yield, zero stacking risk).
  const getWalkingDirectionsCachedRef = useRef<
    ((origin: { latitude: number; longitude: number }, dest: { latitude: number; longitude: number }) => Promise<any>) | null
  >(null);
  const warmDirectionsImport = useCallback(async () => {
    if (!getWalkingDirectionsCachedRef.current) {
      const mod = await import('@/services/googleDirections');
      getWalkingDirectionsCachedRef.current = mod.getWalkingDirections;
    }
    return getWalkingDirectionsCachedRef.current;
  }, []);

  // CRITICAL: Prevent transient marker renders during coordinate computation
  const [isComputingPreview, setIsComputingPreview] = useState(false);

  // ========================================================================
  // 🚨 SCAN TRANSITION LOCK: Blanking window during scan initiation
  // ========================================================================
  // This flag is TRUE during the brief (300ms) window when transitioning to scanning state.
  // When true, the user location marker returns null (complete unmount) to prevent
  // ANY possibility of rendering at (0,0) during the state transition race condition.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [isScanTransitionLocked, setIsScanTransitionLocked] = useState(false);
  const scanTransitionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ========================================================================
  // 🚨 MASTER MAP VALIDATION HOOK: Null Island monitoring on map ready
  // ========================================================================
  // v5 FIX: Changed from every-render to targeted trigger (isMapReady).
  // Running on every render created unnecessary timer churn and contributed
  // to the "Maximum update depth" crash when combined with the marker
  // mounting loop. The initial region firewall and onRegionChangeComplete
  // guard are sufficient for ongoing protection.
  useEffect(() => {
    if (!mapRef.current || !isMapReady) return;

    const currentRegion = lastValidRegionRef.current;
    if (!currentRegion) return;

    // Emergency correction if somehow at Null Island
    if (
      (currentRegion.latitude === 0 && currentRegion.longitude === 0) ||
      (Math.abs(currentRegion.latitude) < 0.00001 && Math.abs(currentRegion.longitude) < 0.00001)
    ) {
      const safeRegion = PREMIUM_FALLBACK_REGION;
      lastValidRegionRef.current = safeRegion;
      try {
        mapRef.current?.animateToRegion(safeRegion, 0);
      } catch {
        // Non-critical
      }
    }
  }, [isMapReady]);

  // ========================================================================
  // 🎯 CAMERA LOCK: Coordinate Projection Gating
  // ========================================================================
  // During transitions (idle -> scanning, swiping quests), lock camera
  // Ensures marker position is strictly derived from stickyMarkerCoordinateRef
  const [isCameraLocked, setIsCameraLocked] = useState(false);

  // ========================================================================
  // 🚨 CAROUSEL SWIPE STATE: Track when user is actively swiping
  // ========================================================================
  // This is critical for the Display Layer to know when to freeze/mask markers
  const [isCarouselSwiping, setIsCarouselSwiping] = useState(false);
  const isCarouselSwipingRef = useRef(false); // REF mirror – stable for callbacks
  const swipeEndTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ========================================================================
  // 🔒 CAROUSEL SWIPE LOCK: Prevent route updates during animations
  // ========================================================================
  // This state is controlled by the carousel - when true, ALL route updates
  // are blocked to prevent map flashing during swipe gestures
  const [isCarouselSwipeLocked, setIsCarouselSwipeLocked] = useState(false);

  // ========================================================================
  // 🔒 TOTAL LOCKDOWN PROTOCOL: "Quiet Bridge" swipe crash prevention
  // ========================================================================
  // Centralized state machine that coordinates ALL subsystems during carousel
  // swipe gestures. When active: map camera frozen, markers hidden, route
  // updates suppressed, and MissionCard in Low-Power Mode.
  const [lockdownState, lockdownActions] = useLockdownProtocol();

  // Stable refs for lockdown — prevents callback recreation
  const lockdownActionsRef = useRef(lockdownActions);
  lockdownActionsRef.current = lockdownActions;
  const lockdownStateRef = useRef(lockdownState);
  lockdownStateRef.current = lockdownState;
  // Track the last focused mission index for lockdown settle
  const lockdownSettledIndexRef = useRef(0);

  // Animated opacity for marker fade-in after lockdown releases
  const markerFadeAnim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (lockdownState.areMarkersHidden) {
      // Instant hide — no animation needed when swiping starts
      markerFadeAnim.setValue(0);
    } else {
      // Smooth fade-in when markers are restored after swipe settles
      Animated.timing(markerFadeAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start();
    }
  }, [lockdownState.areMarkersHidden, markerFadeAnim]);

  // ========================================================================
  // 🛡️ SWIPE LOCK SAFETY TIMEOUT: Prevents permanent lock if carousel crashes
  // ========================================================================
  // If the swipe lock is held for more than 5 seconds, force-release it.
  // This prevents the scenario where a carousel crash leaves route updates
  // permanently blocked.
  const swipeLockSafetyRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (isCarouselSwipeLocked) {
      // Start safety timer
      swipeLockSafetyRef.current = setTimeout(() => {
        if (__DEV__) console.warn('⚠️ SWIPE LOCK SAFETY: Lock held >5s, force releasing');
        setIsCarouselSwipeLocked(false);
      }, 5000);
    } else {
      // Lock released normally, clear safety timer
      if (swipeLockSafetyRef.current) {
        clearTimeout(swipeLockSafetyRef.current);
        swipeLockSafetyRef.current = null;
      }
    }

    return () => {
      if (swipeLockSafetyRef.current) {
        clearTimeout(swipeLockSafetyRef.current);
        swipeLockSafetyRef.current = null;
      }
    };
  }, [isCarouselSwipeLocked]);

  // (Removed: pendingPreviewRouteRef was causing double-updateRoute calls
  // on swipe-lock release. Effect 2015 already re-fires when
  // isCarouselSwipeLocked changes, so a separate queued-update effect
  // was redundant and created a "Maximum update depth exceeded" crash
  // on the first swipe.)

  // Queue for pending map animation during carousel swipe
  const pendingMapAnimationRef = useRef<{
    region: any;
    duration: number;
  } | null>(null);

  // ========================================================================
  // 🔒 CAROUSEL COORDINATE LOCK: Absolute freeze during transitions
  // ========================================================================
  // This lock COMPLETELY prevents any coordinate updates during carousel swipes
  // The user marker will use ONLY the locked coordinate - no fallbacks
  const carouselCoordinateLockRef = useRef<{
    latitude: number;
    longitude: number;
    accuracy: number | null;
  } | null>(null);

  // ========================================================================
  // 🎭 OPACITY KILL SWITCH - High-Speed Flicker Masking
  // ========================================================================
  // This state controls map opacity during critical route transitions
  // If any sub-frame flicker occurs, we can hide the map for exactly 1 frame
  // to mask coordinate jumps. This is the "nuclear option" for visual stability.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_mapOpacity, setMapOpacity] = useState(1);
  const opacityTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ========================================================================
  // 🚨 REFINED MARKER CONTROL: Separate User vs Destination Markers
  // ========================================================================
  // v5: Marker mount states are managed by effects but no longer gate the JSX render
  // (previously, reading these in the render path caused over-aggressive gating)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [userMarkerMounted, setUserMarkerMounted] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [destinationMarkersMounted, setDestinationMarkersMounted] = useState(false);
  const settlingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ========================================================================
  // 🎯 tracksViewChanges CONTROL: Prevent 60fps marker overlay re-renders
  // ========================================================================
  // tracksViewChanges={true} causes react-native-maps to re-snapshot the marker
  // view on EVERY animation frame (60fps) when the ripple animation is running.
  // This is the root cause of the "strobing" location dot.
  //
  // FIX: Start with true (to capture initial render), then switch to false after
  // 1000ms. With useNativeDriver:true animations, the ripple still runs on the
  // native thread and is fully visible — we just stop the 60fps re-snapshot cycle.
  //
  // Also store the last rendered coordinate so the marker stays mounted even when
  // safeUserCoord temporarily becomes null during transitions (which would cause
  // the component to unmount and its animation loop to restart = strobe).
  const [userMarkerTracksViewChanges, setUserMarkerTracksViewChanges] = useState(true);
  const lastRenderedUserCoordRef = useRef<{ latitude: number; longitude: number } | null>(null);

  const focusObjectiveTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // ========================================================================
  // 🎯 REF-BASED PERSISTENCE: Absolute source of truth
  // ========================================================================
  // Initialize with Vancouver default - NEVER null, always has a fallback
  // This is the LAST LINE OF DEFENSE against Null Island
  const DEFAULT_CITY_COORDINATES = {
    latitude: 49.2827,
    longitude: -123.1207,
    accuracy: null,
  };

  const lastValidLocationRef = useRef<{
    latitude: number;
    longitude: number;
    accuracy: number | null;
  }>(DEFAULT_CITY_COORDINATES);

  // ========================================================================
  // 🛡️ PERSISTENT LOCATION GUARDRAIL: Last known good map region
  // ========================================================================
  // This ref stores the last valid map region to prevent jumps to Null Island
  // If a region update contains invalid coordinates, we ignore it and stay at
  // the current valid position until proper data arrives
  const lastValidRegionRef = useRef<{
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  }>({
    latitude: DEFAULT_CITY_COORDINATES.latitude,
    longitude: DEFAULT_CITY_COORDINATES.longitude,
    latitudeDelta: LATITUDE_DELTA,
    longitudeDelta: LONGITUDE_DELTA,
  });

  // ========================================================================
  // 🎯 STICKY MARKER COORDINATE: Frame-perfect transition defense system
  // ========================================================================
  // This ref holds the ABSOLUTE LAST VERIFIED coordinate for marker display
  // Updated synchronously (not via setState) to eliminate race conditions
  // The marker rendering logic ALWAYS checks this ref first, ensuring zero frame gaps
  const stickyMarkerCoordinateRef = useRef<{
    latitude: number;
    longitude: number;
    accuracy: number | null;
  } | null>(null);

  // Track if marker has been shown for fade-in animation (only on first appearance)
  const hasShownMarkerRef = useRef(false);

  // ========================================================================
  // 🛡️ MASTER SAFE REGION ANIMATION - ABSOLUTE FIREWALL
  // ========================================================================
  // This is the FINAL line of defense against invalid map coordinates.
  // Uses the master region validator for ZERO-TOLERANCE validation.
  // NO (0,0) coordinates will EVER pass through this function.
  const safeAnimateToRegion = useCallback((region: any, duration: number = 700) => {
    if (!mapRef.current) {
      if (__DEV__) console.warn('🚫 REGION ANIMATION: Map ref not available');
      return;
    }

    // ========================================================================
    // 🚫 PARANOID NULL ISLAND CHECK: First line of defense
    // ========================================================================
    // CRITICAL: Check for (0,0) BEFORE any other validation
    if (region && (region.latitude === 0 || region.longitude === 0)) {
      if (__DEV__) {
        console.error('🚨🚨🚨 CRITICAL BLOCK: Attempted to animate to NULL ISLAND (0,0)! 🚨🚨🚨');
        console.error('  Blocked region:', region);
        console.error('  Stack trace:', new Error().stack);
      }
      // HARD STOP - do not animate, stay at current position
      return;
    }

    // Additional near-zero paranoia check
    if (region &&
        Math.abs(region.latitude) < 0.00001 &&
        Math.abs(region.longitude) < 0.00001) {
      if (__DEV__) {
        console.error('🚨🚨🚨 CRITICAL BLOCK: Near-zero coordinates detected! 🚨🚨🚨');
        console.error('  Blocked region:', region);
      }
      return;
    }

    // ========================================================================
    // 🔒 QUIET BRIDGE: ABSOLUTE MAP FREEZE (Lockdown Protocol + Swipe Lock)
    // ========================================================================
    // The Total Lockdown Protocol's isCameraFrozen flag supplements the
    // existing carousel swipe check. When EITHER is active, ALL map camera
    // transitions are blocked and queued for after swipe settles. This is
    // the "Quiet Bridge" — zero native bridge traffic during gestures.
    if (isCarouselSwipingRef.current || lockdownStateRef.current.isCameraFrozen) {
      if (__DEV__) console.log('🔒 MAP ANIMATION BLOCKED: Quiet Bridge active - map FROZEN, animation QUEUED');
      // Store the region to animate to after swipe completes
      pendingMapAnimationRef.current = { region, duration };
      return; // HARD BLOCK - no map movement during swipe
    }

    // ========================================================================
    // 🛡️ MASTER VALIDATOR: Absolute validation with zero tolerance
    // ========================================================================
    if (!isRegionValid(region, true)) {
      if (__DEV__) {
        console.error('🚫 MASTER REGION FIREWALL: BLOCKED invalid region', {
          attempted: region,
          lastValid: lastValidRegionRef.current || 'none',
        });
      }

      // If we have a last valid region, stay there (do nothing)
      // Otherwise, use premium fallback (Vancouver)
      if (lastValidRegionRef.current) {
        // Stay at last valid position
      } else {
        const safeRegion = PREMIUM_FALLBACK_REGION;
        mapRef.current.animateToRegion(safeRegion, duration);
        lastValidRegionRef.current = safeRegion;
      }

      return;
    }

    // ========================================================================
    // 🛡️ DOUBLE VALIDATION: Run through master validator for final safety
    // ========================================================================
    const validatedRegion = validateRegion(region, PREMIUM_FALLBACK_REGION, true);

    // ========================================================================
    // 🎯 SKIP UNNECESSARY ANIMATIONS: Performance & smoothness optimization
    // ========================================================================
    // If the map is already at this position (within tolerance), skip animation
    // This prevents micro-jitter and saves resources
    if (
      lastValidRegionRef.current &&
      !isRegionSignificantlyDifferent(lastValidRegionRef.current, validatedRegion, 0.00005)
    ) {
      // Already at target position (within tolerance) - skip animation
      return;
    }

    // Update last valid region reference
    lastValidRegionRef.current = validatedRegion;

    // Valid region approved, animating

    // ========================================================================
    // 🎬 SMOOTH ANIMATION: Choreographed camera movement
    // ========================================================================
    // Use consistent duration for all animations to maintain premium feel
    mapRef.current.animateToRegion(validatedRegion, duration);
  }, []); // STABLE: Uses refs only (isCarouselSwipingRef) – never recreated

  // Check permission status (location only, for overlay logic)
  const { allGranted, isChecking, recheckPermissions } = usePermissions();
  // Full permission status (health + motion + location + tracking)
  const permStatus = usePermissionStatus();
  // SILENT LEDGER: showOperativeSetup no longer needed - deferred to Ledger Authorization
  // Location denied overlay — shown when a returning user has revoked location
  const [showLocationDeniedOverlay, setShowLocationDeniedOverlay] = useState(false);

  // Location tracking — declared early so retry is available for permission handlers
  const { location, stickyPosition, isLoading, errorMsg: locationError, retry: retryLocation } = useStickyLocation();

  // Start the snapshot window only once the marker can actually render (map ready
  // AND a real coordinate). Previously the timer started on map-ready alone, so
  // when GPS arrived later (first launch, permission granted after onboarding)
  // the marker mounted with tracksViewChanges=false and iOS drew a blank image.
  // Keyed on LIVE GPS only: the marker never renders from the persisted
  // stickyPosition alone, so starting the window on that froze a marker that
  // hadn't mounted yet. Also re-opened whenever the app returns to the
  // foreground (e.g. back from Settings after granting location).
  const userMarkerCanRender = isMapReady && !!location;
  const [userMarkerRefreshKey, setUserMarkerRefreshKey] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setUserMarkerRefreshKey((k) => k + 1);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!userMarkerCanRender) return;
    setUserMarkerTracksViewChanges(true);
    const timer = setTimeout(() => {
      setUserMarkerTracksViewChanges(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, [userMarkerCanRender, userMarkerRefreshKey]);
  const locationRef = useRef(location); // REF mirror – stable for callbacks
  useEffect(() => { locationRef.current = location; }, [location]);

  // ========================================================================
  // 🏺 RELIC DISCOVERY: GPS-based hidden artifact detection
  // Only scans real GPS (not simulation mode)
  // ========================================================================
  const {
    pendingRelic,
    dismissPendingRelic,
  } = useRelicDiscovery(
    // Relics retired (journal Reliquary removed in 1.0.1): pass no coordinates so
    // the hook never scans or shows the discovery modal.
    null,
    null
  );

  // ========================================================================
  // ◈ NARRATIVE ENCOUNTERS: Location-based atmospheric events (Phase 5)
  // Triggers on regional shift, distance walked, or temporal windows
  // ========================================================================
  const {
    pendingEncounter,
    dismissEncounter,
  } = useNarrativeEncounters(
    location?.latitude ?? null,
    location?.longitude ?? null
  );

  // ========================================================================
  // 🌦️ WEATHER FETCH: Triggered once we have a real GPS location
  // ========================================================================
  useEffect(() => {
    if (!location || weatherFetchedRef.current) return;
    // Only fetch once per session (10-min cache in weatherService)
    weatherFetchedRef.current = true;
    fetchWeather(location.latitude, location.longitude)
      .then((weather) => {
        if (weather) setWeatherState(weather);
      })
      .catch(() => {/* Non-critical */});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.latitude, location?.longitude]);

  // Data Backbone: permissions, stats, unfinished quests, heartbeat
  const {
    operativeProfile: backboneProfile,
    profileLoaded,
    unfinishedQuest,
    unfinishedQuestChecked,
    dismissUnfinished,
    cloudStats,
    isStatsSyncing,
    saveMissionSnapshot,
    refreshAll: refreshBackbone,
  } = useDataBackbone();

  // Sync Context: Real-time sync status for SyncPulseDot
  const syncState = useSync();

  // Show unfinished quest overlay
  const [showUnfinishedOverlay, setShowUnfinishedOverlay] = useState(false);

  // Debug overlay state (triple-tap to show/hide)
  const [showDebugOverlay, setShowDebugOverlay] = useState(false);
  const lastTapRef = useRef<number>(0);
  const tapCountRef = useRef<number>(0);

  // Player progression state
  const { profile, completeQuest: recordQuest, refreshProfile } = usePlayerProgression();
  const [levelUpData, setLevelUpData] = useState<LevelUpData | null>(null);

  // Vitality Sanctum state
  const [isSanctumVisible, setIsSanctumVisible] = useState(false);

  // Triple-tap handler for debug overlay — RELEASE POLISH: Only in dev builds
  const handleScreenPress = useCallback(() => {
    if (!__DEV__) return; // No debug gestures in production

    const now = Date.now();
    const TRIPLE_TAP_DELAY = 400; // 400ms between taps

    if (now - lastTapRef.current < TRIPLE_TAP_DELAY) {
      tapCountRef.current += 1;

      if (tapCountRef.current >= 2) {
        setShowDebugOverlay(prev => !prev);
        tapCountRef.current = 0;
      }
    } else {
      tapCountRef.current = 0;
    }

    lastTapRef.current = now;
  }, []);

  // Root-level permission guard: send first-time users into onboarding
  // Sequence: welcome(1) → permissions(2) → tracking / ATT(3)
  useEffect(() => {
    // Skip the guard entirely if we are NOT on the root "/" path — the user is
    // already in an onboarding modal (ledger-authorization, etc.) presented on
    // top of this screen. Redirecting while a modal is open causes flicker.
    if (currentPathname !== '/') return;

    // Wait until both the basic permission check and the full status check are done.
    // Also wait until isPending clears (first real check has run) to avoid false
    // "revoked" or "needs onboarding" conclusions at startup.
    if (isChecking || permStatus.isChecking || permStatus.isPending) return;
    // Wait until profile is loaded so we can distinguish new vs returning users
    if (!profileLoaded) return;

    const hasCompletedOnboarding = backboneProfile?.onboardingCompleted === true;
    const locationOk = permStatus.location;
    const healthOk = permStatus.health;
    const motionOk = permStatus.motion;
    const allPermsGranted = locationOk && healthOk && motionOk;

    if (allPermsGranted) {
      // All permissions present — dismiss any overlay for returning users
      setShowLocationDeniedOverlay(false);
      if (!hasCompletedOnboarding && !guardHasFiredRef.current) {
        // Permissions done but onboarding never finished (quit before the ATT step)
        guardHasFiredRef.current = true;
        router.replace('/tracking');
        return;
      }
      guardHasFiredRef.current = false; // Reset so it can fire again if perms are revoked later
      return;
    }

    if (hasCompletedOnboarding) {
      // Returning user who revoked location → show location-denied overlay only when
      // location specifically is missing. If only health/motion is missing (e.g.
      // user denied HealthKit but kept location), skip the location overlay —
      // it cannot guide them to re-enable health. App will function without health data.
      if (!locationOk) {
        // Never asked yet (e.g. reinstall while still signed in): go to the
        // permissions screen so iOS can actually show its prompt. Only show the
        // "Open Settings" overlay when location was really denied.
        // Location off = "explore by map" mode (banner + centre pin), never a
        // blocking screen (App Store 5.1.5). Exception: a reinstall while still
        // signed in, where nothing has been asked yet -> permissions screen.
        setShowLocationDeniedOverlay(true);
        if (!guardHasFiredRef.current) {
          guardHasFiredRef.current = true;
          ExpoLocation.getForegroundPermissionsAsync()
            .then((p) => {
              if (p.status === 'undetermined' && !motionOk) router.replace('/permissions');
            })
            .catch(() => {});
        }
      } else {
        // Location is fine; health/motion may be missing but that's non-blocking.
        // Dismiss any leftover overlay so the user doesn't get stuck.
        setShowLocationDeniedOverlay(false);
        guardHasFiredRef.current = false;
      }
      return;
    }

    // Prevent redirect storm: only redirect once until conditions actually change.
    // guardHasFiredRef resets when allPermsGranted becomes true (above).
    if (guardHasFiredRef.current) return;
    guardHasFiredRef.current = true;

    // First-time user: start the 3-step onboarding. Location already granted
    // (e.g. reinstall) still goes through Welcome so ATT is asked up front.
    router.replace('/welcome');
  }, [
    currentPathname,
    isChecking,
    allGranted,
    permStatus.isChecking,
    permStatus.isPending,
    permStatus.location,
    permStatus.health,
    permStatus.motion,
    profileLoaded,
    backboneProfile?.onboardingCompleted,
  ]);

  // AppState listener: recheck permissions when returning from Settings
  useEffect(() => {
    const handleAppState = async (nextAppState: string) => {
      if (nextAppState === 'active' && showLocationDeniedOverlay) {
        const granted = await recheckPermissions();
        if (granted) {
          setShowLocationDeniedOverlay(false);
          // Re-initialize location tracking now that permission is granted
          retryLocation();
          // Reset map centering so it will lock on to user's position
          hasInitiallyCenter.current = false;
          hasMapFadedIn.current = false;
          setHasMapFadedInState(false);
        }
      }
    };

    const subscription = AppState.addEventListener('change', handleAppState);
    return () => subscription.remove();
  }, [showLocationDeniedOverlay, recheckPermissions, retryLocation]);


  const handleLocationPermissionRestored = useCallback(async () => {
    setShowLocationDeniedOverlay(false);
    await recheckPermissions();
    // Re-initialize location tracking now that permission is restored
    retryLocation();
    // Reset map centering flags so the map will re-center on the user's location
    hasInitiallyCenter.current = false;
    hasMapFadedIn.current = false;
    setHasMapFadedInState(false);
  }, [recheckPermissions, retryLocation]);

  // SILENT LEDGER: handleOperativeSetupComplete removed - deferred to Ledger Authorization

  // Show unfinished quest overlay when detected
  useEffect(() => {
    if (unfinishedQuestChecked && unfinishedQuest) {
      setShowUnfinishedOverlay(true);
    }
  }, [unfinishedQuestChecked, unfinishedQuest]);

  const handleUnfinishedResume = () => {
    setShowUnfinishedOverlay(false);
    // The quest ID is available for resuming mission flow
  };

  const handleUnfinishedDismiss = () => {
    setShowUnfinishedOverlay(false);
    dismissUnfinished();
  };

  // Quest log segment tracker
  const questSegmentRef = useRef(0);
  const lastLoggedStepsRef = useRef(0);

  const { steps: pedometerSteps, isAvailable: isPedometerAvailable, errorMsg: pedometerError } = usePedometer();
  const { batteryLevel, isAvailable: isBatteryAvailable, errorMsg: batteryError } = useBattery();

  // Health data integration (Apple Health / Google Fit)
  const {
    metrics: healthMetrics,
    isAuthorized: healthAuthorized,
    syncData: syncHealthData,
  } = useHealth();

  // Prioritize health data over pedometer when available
  const steps = healthAuthorized && healthMetrics ? healthMetrics.today.steps : pedometerSteps;
  const isStepsAvailable = healthAuthorized ? true : isPedometerAvailable;

  // Use REAL distance from device health data when authorized, fall back to step estimation
  const healthDistance = healthAuthorized && healthMetrics ? healthMetrics.today.distance : steps * 0.000762;

  // Track previous steps to detect movement
  const prevStepsRef = useRef(steps);
  const [isMoving, setIsMoving] = useState(false);

  // ========================================================================
  // 🧭 HEADING TRACKING & FOLLOW MODE (state declarations – effects below)
  // ========================================================================
  const [userHeading, setUserHeading] = useState<number | undefined>(undefined);
  const [isFollowMode, setIsFollowMode] = useState(false);
  const headingSubscriptionRef = useRef<ExpoLocation.LocationSubscription | null>(null);
  const lastHapticRef = useRef<number>(0);

  // ========================================================================
  // 🎯 TACTICAL MAP REGION: Track current viewport for edge indicators
  // ========================================================================
  const [currentMapRegion, setCurrentMapRegion] = useState<{
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  } | null>(null);

  // Build health snapshot for passive XP (distance + calories from health data)
  const healthSnapshotForXP = healthAuthorized && healthMetrics ? {
    steps: healthMetrics.today.steps,
    distance: healthMetrics.today.distance,
    calories: healthMetrics.today.calories,
  } : null;

  // Passive XP system integration (Foreground Catch-up with health data)
  const passiveXP = usePassiveXP(steps, isStepsAvailable, refreshProfile, healthSnapshotForXP);

  // Detect movement for XP bar pulse animation
  useEffect(() => {
    if (steps > prevStepsRef.current) {
      setIsMoving(true);
      const timeout = setTimeout(() => setIsMoving(false), 2000);
      return () => clearTimeout(timeout);
    }
    prevStepsRef.current = steps;
  }, [steps]);

  // Update background heartbeat cache whenever steps change significantly
  // Also enqueue via SyncEngine for resilient cloud sync
  useEffect(() => {
    if (steps > 0 && steps % 100 < 10) {
      const distanceKm = steps * 0.000762;
      updateBackgroundHeartbeatData(steps, distanceKm).catch(() => { /* non-critical */ });
      // Enqueue to SyncEngine for guaranteed delivery
      enqueueHeartbeat(steps, distanceKm).catch(() => { /* non-critical */ });
    }
  }, [steps]);

  // ========================================================================
  // 🚨 CONDITIONAL STATE UPDATES: Strict gating for location persistence
  // ========================================================================
  // Update last valid location ONLY when incoming coordinates pass ALL gates
  // This ensures we always have a fallback position during momentary GPS loss
  // CRITICAL: Also updates stickyMarkerCoordinateRef synchronously to prevent frame gaps
  // ENHANCED: Now integrates with the Trusted Coordinate Cache for multi-layer defense
  useEffect(() => {
    // GATE 1: Null/Undefined Check
    if (!location) return;

    // GATE 2: Zero Coordinate Check (Null Island prevention)
    if (location.latitude === 0 || location.longitude === 0) return;

    // GATE 3: Epsilon Check (Near-zero detection)
    const EPSILON = 0.00001; // ~1.1 meters
    if (Math.abs(location.latitude) < EPSILON || Math.abs(location.longitude) < EPSILON) return;

    // GATE 4: Coordinate Validation
    if (!isValidCoordinate(location)) return;

    // GATE 5: Quality Validation
    const validatedLoc = validateLocation(
      {
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy: location.accuracy,
      },
      false
    );
    if (!validatedLoc) return;

    // GATE 6: Sanity System Validation (Final gate)
    if (!sanityIsValidStrict(validatedLoc)) return;

    // Update both refs synchronously - no frame gap possible
    lastValidLocationRef.current = validatedLoc;
    stickyMarkerCoordinateRef.current = validatedLoc;

    // ENHANCED: Also update the trusted coordinate cache
    // This provides an additional layer of persistence across state transitions
    updateUserLocationGlobal({
      latitude: validatedLoc.latitude,
      longitude: validatedLoc.longitude,
      accuracy: validatedLoc.accuracy,
      altitude: null,
      heading: null,
      speed: null,
      timestamp: Date.now(),
    });

    // ========================================================================
    // 🛡️ PERSISTENT LOCATION GUARDRAIL - Multi-layer coordinate persistence
    // ========================================================================
    // Update the location guardrail with the validated GPS location
    // This provides the highest-priority fallback with velocity checks
    locationGuardrail.updateGPSLocation({
      latitude: validatedLoc.latitude,
      longitude: validatedLoc.longitude,
    });

    // All layers updated: sticky + last + trusted + guardrail
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.latitude, location?.longitude, location?.accuracy]);

  // Continuously sync steps to lifetime stats
  useStepSync({
    currentSteps: steps,
    isAvailable: isPedometerAvailable,
  });

  const {
    state: missionState,
    missions,
    activeMission,
    error: missionError,
    scanForMissions,
    selectMission,
    updateMissionProgress,
    addRoutePoint,
    completeMission,
    cancelMission,
    dismissMissions,
  } = useMission();

  // Stable ref for activeMission – lets useEffect read its value without
  // being listed as a dep (which would create an infinite render loop via
  // the updateMissionProgress → setActiveMission → activeMission-changed cycle).
  const activeMissionRef = useRef(activeMission);
  activeMissionRef.current = activeMission;

  // ========================================================================
  // 📊 DATA CONSISTENCY: Mission Activity Sync
  // ========================================================================
  // Integrates active mission tracking with unified activity sync manager
  // Prevents double-counting of steps between missions and health app
  useMissionActivitySync({
    activeMission,
    isCompleted: missionState === 'completed',
  });

  // ========================================================================
  // 🎯 TRACKING ENGINE: Resilient location tracking with signal management
  // ========================================================================
  // Integrates network transition handling, ghost filtering, signal quality
  // monitoring, zoom locking, compass mode, and background path simplification.
  const isActive = missionState === 'active';
  const isCompleted = missionState === 'completed';
  const [trackingState, trackingActions] = useTrackingEngine(
    location ? {
      latitude: location.latitude,
      longitude: location.longitude,
      accuracy: location.accuracy,
      speed: location.speed,
      timestamp: location.timestamp,
    } : null,
    isActive
  );

  // ========================================================================
  // ⚙️ INERTIAL DAMPENING: Uber-smooth movement & camera stability
  // ========================================================================
  // Wraps the GPS data in the Inertial Dampening Engine which provides:
  // - 60fps Magnetic Glide (smooth marker interpolation)
  // - Flight Controller (jitter scrubbing + predictive pathing)
  // - Stability Gates (speed-based camera zoom/altitude gating)
  // - Heading Averager (2-second directional average for Follow Heading)
  // - Anchor Logic (network hand-off position anchoring)
  //
  // HEADING-UP FIX: When the user is walking, prefer the GPS-derived course
  // bearing over the compass heading. The compass measures where the device
  // is *pointing* (which is unreliable when the phone is in a pocket or at
  // an angle), while GPS course gives the actual *travel direction* — which
  // is what "Heading-Up" mode should show at the top of the screen.
  // Fall back to compass heading when stationary (GPS bearing is meaningless
  // at low speeds).
  const effectiveHeading = (() => {
    const gpsCourse = location?.heading ?? null;
    const compassHeading = userHeading ?? null;
    const speed = location?.speed ?? 0;

    // Above 0.5 m/s: prefer GPS course bearing (actual travel direction)
    if (speed > 0.5 && gpsCourse != null && gpsCourse >= 0) {
      return gpsCourse;
    }
    // Fallback: use compass heading
    return compassHeading;
  })();

  const dampeningState = useInertialDampening(
    location ? {
      latitude: location.latitude,
      longitude: location.longitude,
      accuracy: location.accuracy,
      speed: location.speed,
      heading: effectiveHeading,
      timestamp: location.timestamp,
    } : null,
    {
      enabled: isActive,
      isNetworkTransitioning: trackingState.isNetworkTransitioning,
    }
  );

  // Process dampening reports for journal integration
  useEffect(() => {
    if (dampeningState.pendingReports.length > 0 && isActive) {
      trackingActions.processStabilizationReports(dampeningState.pendingReports);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dampeningState.pendingReports.length, isActive]);

  // ========================================================================
  // ⚙️ HEAVY HEADING DAMPENING — Mechanical flywheel for camera bearing
  // ========================================================================
  // Applies a second layer of dampening on top of the HeadingAverager's
  // 2-second circular mean. Creates a heavy, mechanical feel — like a
  // weighted brass gyroscope resisting rapid heading changes.
  const heavyHeading = useHeavyHeadingDampening(
    dampeningState.averagedHeading,
    isActive && trackingState.compassMode === 'follow-heading',
    dampeningState.headingStability
  );

  // ========================================================================
  // 🧭 MANUAL ROTATION DETECTION — Show re-center button
  // ========================================================================
  // Tracks when the user manually pans/rotates the map away from the
  // heading-up orientation during follow mode. The RecenterButton appears
  // only when this flag is true.
  const [isUserManuallyRotated, setIsUserManuallyRotated] = useState(false);
  const userManuallyRotatedRef = useRef(false);

  // Safe teardown flag — prevents the tracking engine from writing state
  // after the completion transition has begun, avoiding the Congrats crash.
  const isTearingDownRef = useRef(false);

  // ── Heading-only camera update throttling refs ──
  // Prevents the heading rotation effect from overwhelming the native map
  // or interrupting in-progress position camera animations.
  const lastHeadingCameraTimeRef = useRef(0);
  const lastPositionCameraTimeRef = useRef(0);

  // ── Camera animation guard: prevents ANY competing animation for a brief window ──
  const cameraAnimationGuardRef = useRef(0);
  const CAMERA_ANIMATION_GUARD_MS = 300; // ms after any camera animation before another can fire

  // ========================================================================
  // 🧭 HEADING TRACKING & FOLLOW MODE (effects – after useMission)
  // ========================================================================

  // Start/stop heading subscription based on active mission
  useEffect(() => {
    let cancelled = false;

    const startHeading = async () => {
      try {
        const sub = await ExpoLocation.watchHeadingAsync((heading) => {
          if (!cancelled && heading.trueHeading >= 0) {
            setUserHeading(heading.trueHeading);
          }
        });
        if (!cancelled) {
          headingSubscriptionRef.current = sub;
        } else {
          sub.remove();
        }
      } catch (error) {
        console.warn('⚠️ Heading subscription failed:', error);
      }
    };

    if (missionState === 'active' && Platform.OS !== 'web') {
      startHeading();
      // Auto-enable follow mode when quest starts
      setIsFollowMode(true);
    } else {
      setIsFollowMode(false);
    }

    return () => {
      cancelled = true;
      if (headingSubscriptionRef.current) {
        headingSubscriptionRef.current.remove();
        headingSubscriptionRef.current = null;
      }
    };
  }, [missionState]);

  // Haptic feedback when moving along the path during active quest
  useEffect(() => {
    if (missionState === 'active' && isMoving && Platform.OS !== 'web') {
      const now = Date.now();
      // Throttle haptics to every 5 seconds
      if (now - lastHapticRef.current > 5000) {
        lastHapticRef.current = now;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    }
  }, [missionState, isMoving]);

  // Calculate bearing to destination for HUD
  const bearingToDest = useCallback((): number | undefined => {
    if (!activeMission?.goalCoordinate || !location) return undefined;
    const lat1 = (location.latitude * Math.PI) / 180;
    const lat2 = (activeMission.goalCoordinate.latitude * Math.PI) / 180;
    const dLon = ((activeMission.goalCoordinate.longitude - location.longitude) * Math.PI) / 180;
    const y = Math.sin(dLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
    const bearing = (Math.atan2(y, x) * 180) / Math.PI;
    return ((bearing % 360) + 360) % 360;
  }, [activeMission?.goalCoordinate, location]);

  // ========================================================================
  // 🛡️ NULL ISLAND PROTECTION: All 6 layers active at startup
  // ========================================================================
  useEffect(() => {
    if (__DEV__) {
      if (!process.env.EXPO_PUBLIC_API_URL) {
        console.error('❌ CRITICAL: EXPO_PUBLIC_API_URL missing! Google lookups go through the StepQuest API.');
      }
    }
  }, []);

  const isWeb = Platform.OS === 'web';

  // ========================================================================
  // 🛡️ STICKY REF PERSISTENCE GUARD: Prevent accidental clearing
  // ========================================================================
  // This effect ensures that stickyMarkerCoordinateRef NEVER becomes null
  // during state transitions. If it's cleared but we have a fallback, restore it.
  const isScanning = missionState === 'scanning';
  const isSelecting = missionState === 'selecting';

  // ========================================================================
  // 🎬 2-FRAME SETTLEMENT BUFFER
  // ========================================================================
  // Delays marker visibility by 2 animation frames during transitions
  // Allows native bridge to settle on new coordinates before rendering
  const { isSettled: isQuestMarkersSettled } = useSettlementBuffer({
    trigger: activeMission?.id,
    enabled: isSelecting || isCarouselSwiping,
    additionalDelay: 0,
  });

  // ========================================================================
  // 🎯 UBER-STYLE DISPLAY LAYER: Coordinate Handshake Settlement
  // ========================================================================
  // This hook provides buttery-smooth marker transitions by:
  // 1. Only committing coordinates after 2+ frame settlement
  // 2. Freezing markers during swipe transitions
  // 3. Guarding the map bridge from transient coordinates
  const displayLayer = useDisplayCoordinates({
    isSwipeInProgress: isCarouselSwiping,
    isComputing: isComputingPreview,
    isSelecting: isSelecting,
  });

  // ─────────────────────────────────────────────────────────────────────────
  // STABLE DISPLAY LAYER FUNCTION REFS – Critical for avoiding infinite loops
  // ─────────────────────────────────────────────────────────────────────────
  // Same pattern as the route hook refs below: displayLayer returns a NEW
  // object reference when its internal state (userState/destState) changes.
  // If a useCallback lists `displayLayer` in its deps, calling
  // snapshotCurrentState() triggers a re-render → new displayLayer object
  // → callback recreated → cascading renders → Maximum update depth exceeded.
  //
  // The individual functions ARE stable (useCallback with [] deps inside the
  // hook). We mirror them into refs so callbacks can use them without listing
  // the whole displayLayer object as a dependency.
  const displayLayerSnapshotRef = useRef(displayLayer.snapshotCurrentState);
  displayLayerSnapshotRef.current = displayLayer.snapshotCurrentState;
  const displayLayerClearDestRef = useRef(displayLayer.clearDestination);
  displayLayerClearDestRef.current = displayLayer.clearDestination;

  // ========================================================================
  // 🎯 SINGLE-SOURCE ROUTE SYSTEM: Preview path (replaces double-buffer)
  // ========================================================================
  // Total Lockdown Protocol: Preview path uses single-source route to reduce
  // native memory pressure. Only ONE polyline exists at a time during carousel
  // browsing. The lockdown protocol's isRouteFrozen flag gates updates during
  // active swiping, ensuring zero bridge traffic while fingers are on screen.
  //
  // Quest Path + Walked Route still use double-buffered for active missions.
  const previewPathRoute = useSingleSourceRoute({
    routeId: 'preview-path',
    minCoordinates: 2,
    isFrozen: lockdownState.isRouteFrozen,
    debug: __DEV__,
  });

  // ─────────────────────────────────────────────────────────────────────────
  // STABLE ROUTE FUNCTION REFS – Critical for avoiding infinite render loops
  // ─────────────────────────────────────────────────────────────────────────
  // useSingleSourceRoute returns a memoized object that only changes when
  // the route changes. We still mirror functions into refs for consistency
  // with the double-buffered hooks below.
  const previewUpdateRouteRef = useRef(previewPathRoute.updateRoute);
  previewUpdateRouteRef.current = previewPathRoute.updateRoute;
  const previewClearRouteRef = useRef(previewPathRoute.clearRoute);
  previewClearRouteRef.current = previewPathRoute.clearRoute;

  const questPathRoute = useDoubleBufferedRoute({
    routeId: 'quest-path',
    minCoordinates: 2,
    debug: __DEV__,
  });

  // ─────────────────────────────────────────────────────────────────────────
  // STABLE ROUTE FUNCTION REFS for questPathRoute – same pattern as preview
  // ─────────────────────────────────────────────────────────────────────────
  const questUpdateRouteRef = useRef(questPathRoute.updateRoute);
  questUpdateRouteRef.current = questPathRoute.updateRoute;
  const questClearRouteRef = useRef(questPathRoute.clearRoute);
  questClearRouteRef.current = questPathRoute.clearRoute;

  const walkedRoute = useDoubleBufferedRoute({
    routeId: 'walked-route',
    minCoordinates: 2,
    debug: __DEV__,
  });

  // ─────────────────────────────────────────────────────────────────────────
  // STABLE ROUTE FUNCTION REFS for walkedRoute – clearRoute only (polyline disabled)
  // ─────────────────────────────────────────────────────────────────────────
  const walkedClearRouteRef = useRef(walkedRoute.clearRoute);
  walkedClearRouteRef.current = walkedRoute.clearRoute;

  useEffect(() => {
    // ENHANCED: Multi-layer recovery strategy using Trusted Coordinate Cache
    if (!stickyMarkerCoordinateRef.current) {
      // Strategy 1: Try lastValidLocationRef
      if (lastValidLocationRef.current && sanityIsValidStrict(lastValidLocationRef.current)) {
        if (__DEV__) console.warn('🛡️ STICKY REF GUARD: Restoring from lastValidLocationRef');
        stickyMarkerCoordinateRef.current = lastValidLocationRef.current;
        return;
      }

      // Strategy 2: Try trusted coordinate cache (most persistent)
      const cachedLocation = getBestUserLocation();
      if (cachedLocation && sanityIsValidStrict(cachedLocation)) {
        if (__DEV__) console.warn('🛡️ STICKY REF GUARD: Restoring from trusted coordinate cache');
        stickyMarkerCoordinateRef.current = {
          latitude: cachedLocation.latitude,
          longitude: cachedLocation.longitude,
          accuracy: null,
        };
        lastValidLocationRef.current = stickyMarkerCoordinateRef.current;
        return;
      }

      // Strategy 3: Try current location
      if (location && sanityIsValidStrict(location)) {
        if (__DEV__) console.warn('🛡️ STICKY REF GUARD: Restoring from current location');
        stickyMarkerCoordinateRef.current = {
          latitude: location.latitude,
          longitude: location.longitude,
          accuracy: location.accuracy,
        };
        return;
      }

      if (__DEV__) console.error('🚨 STICKY REF GUARD: All recovery strategies failed!');
    }
  }, [missionState, isScanning, isSelecting, location]); // Check on state transitions

  // ========================================================================
  // 🔒 PRE-EMPTIVE CAROUSEL LOCK: Lock coordinate when carousel appears
  // ========================================================================
  // This ensures the coordinate is locked BEFORE any swipe can happen,
  // preventing the Null Island flicker that occurs during the JS bridge delay
  useEffect(() => {
    if (isSelecting && missions.length > 0) {
      // Carousel is visible - pre-emptively lock the coordinate
      let coordinateToLock: { latitude: number; longitude: number; accuracy: number | null } | null = null;

      // Priority: stickyRef > lastValid > trusted cache > location
      if (stickyMarkerCoordinateRef.current && sanityIsValidStrict(stickyMarkerCoordinateRef.current)) {
        coordinateToLock = { ...stickyMarkerCoordinateRef.current };
      } else if (lastValidLocationRef.current && sanityIsValidStrict(lastValidLocationRef.current)) {
        coordinateToLock = { ...lastValidLocationRef.current };
      } else {
        const cachedLocation = getBestUserLocation();
        if (cachedLocation && sanityIsValidStrict(cachedLocation)) {
          coordinateToLock = {
            latitude: cachedLocation.latitude,
            longitude: cachedLocation.longitude,
            accuracy: null,
          };
        }
      }

      if (coordinateToLock) {
        // Pre-emptively lock for carousel - this prevents Null Island during swipe init
        carouselCoordinateLockRef.current = Object.freeze(coordinateToLock);
        globalCarouselLock.lock(coordinateToLock);
        // Coordinate locked at carousel appearance
      } else {
        if (__DEV__) console.error('🚫 PRE-EMPTIVE LOCK: No valid coordinate available!');
      }
    } else if (!isSelecting && carouselCoordinateLockRef.current) {
      // Carousel dismissed - release the lock
      carouselCoordinateLockRef.current = null;
      globalCarouselLock.unlock();
    }
  }, [isSelecting, missions.length]);

  // ========================================================================
  // 🚨 REFINED MARKER CONTROL: Separate User vs Destination Markers
  // ========================================================================
  // CRITICAL FIX (v5): Removed userMarkerMounted from deps to break infinite
  // re-render loop ("Maximum update depth exceeded"). The user marker state
  // is now managed independently of its own value, preventing the cycle:
  //   setUserMarkerMounted(true) → effect re-fires → setUserMarkerMounted(true)...
  //
  // User marker stays mounted whenever we have a valid coordinate.
  // Destination markers unmount during scan/compute and remount after settling.
  useEffect(() => {
    // Clear any pending settling timeout
    if (settlingTimeoutRef.current) {
      clearTimeout(settlingTimeoutRef.current);
      settlingTimeoutRef.current = null;
    }

    // Verify we have a valid coordinate for user marker
    const hasValidUserCoordinate = !!(stickyMarkerCoordinateRef.current &&
      isValidCoordinate(stickyMarkerCoordinateRef.current) &&
      stickyMarkerCoordinateRef.current.latitude !== 0 &&
      stickyMarkerCoordinateRef.current.longitude !== 0);

    // ========================================================================
    // USER LOCATION MARKER: Keep visible AT ALL TIMES (scan, preview, active)
    // ========================================================================
    // User marker is set once and stays mounted - no toggle loop.
    setUserMarkerMounted(hasValidUserCoordinate);

    // ========================================================================
    // DESTINATION MARKERS: Unmount during scan OR preview computation
    // ========================================================================
    if (isScanning || isComputingPreview) {
      setDestinationMarkersMounted(false);
      return;
    }

    // REMOUNT PHASE: Wait for settling delay before re-mounting destination markers
    const SETTLING_DELAY_MS = 150;

    settlingTimeoutRef.current = setTimeout(() => {
      setDestinationMarkersMounted(true);
      settlingTimeoutRef.current = null;
    }, SETTLING_DELAY_MS);

    return () => {
      if (settlingTimeoutRef.current) {
        clearTimeout(settlingTimeoutRef.current);
        settlingTimeoutRef.current = null;
      }
    };
  }, [isScanning, isComputingPreview]);

  // ========================================================================
  // 🚀 INITIAL MOUNT: Mount markers when app first loads with valid GPS
  // ========================================================================
  // FIX v5: Removed userMarkerMounted and destinationMarkersMounted from deps
  // to prevent infinite re-render loop. These are output-only state values
  // that should not trigger the effect that sets them.
  useEffect(() => {
    // Check if we have a valid location to mount markers
    if (location && isValidCoordinate(location) && isMapReady) {
      const EPSILON = 0.00001;
      if (location.latitude !== 0 &&
          location.longitude !== 0 &&
          Math.abs(location.latitude) > EPSILON &&
          Math.abs(location.longitude) > EPSILON) {

        // Mount user marker immediately (stays visible through transitions)
        if (!isScanning) {
          setUserMarkerMounted(true);
        }

        // Mount destination markers immediately if not in a blocking state
        if (!isScanning && !isComputingPreview) {
          setDestinationMarkersMounted(true);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.latitude, location?.longitude, isMapReady, isScanning, isComputingPreview]);

  // Sync health data when app comes to foreground during active mission
  useEffect(() => {
    const handleAppStateChange = (nextAppState: string) => {
      if (nextAppState === 'active' && missionState === 'active' && healthAuthorized) {
        syncHealthData();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [missionState, healthAuthorized, syncHealthData]);

  // Update mission progress when steps change or location updates.
  // ⚠️  activeMission is intentionally READ VIA REF here, not listed as a dep.
  //     Adding it to deps would create an infinite loop:
  //       updateMissionProgress → setActiveMission → activeMission changes
  //       → effect re-fires → updateMissionProgress again → ...
  //     The ref is kept in sync on every render (activeMissionRef.current = activeMission above).
  useEffect(() => {
    if (activeMissionRef.current && missionState === 'active' && location) {
      updateMissionProgress(steps, {
        latitude: location.latitude,
        longitude: location.longitude,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, location?.latitude, location?.longitude, missionState, updateMissionProgress]);

  // ========================================================================
  // 💾 MISSION STATE PERSISTENCE: Auto-save for crash recovery
  // ========================================================================
  // Periodically saves active mission state to AsyncStorage so it can
  // be precisely recovered if the app is interrupted/force-killed
  useEffect(() => {
    if (!activeMission || missionState !== 'active') return;

    const saveSnapshot = () => {
      saveMissionSnapshot(
        activeMission.id,
        activeMission.currentSteps,
        location?.latitude,
        location?.longitude,
        {
          title: activeMission.title,
          vibe: activeMission.vibe,
          stepTarget: activeMission.stepTarget,
          destinationType: activeMission.destinationType,
          poiName: activeMission.poiName,
        }
      ).catch(() => { /* non-critical */ });
    };

    // Save immediately and then every 30 seconds
    saveSnapshot();
    const snapshotInterval = setInterval(saveSnapshot, 30_000);

    return () => clearInterval(snapshotInterval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMission?.id, missionState, activeMission?.currentSteps, saveMissionSnapshot]);

  // ========================================================================
  // 🚨 APP BACKGROUNDING: Mark quest as interrupted when app goes to background
  // ========================================================================
  useEffect(() => {
    if (!activeMission || missionState !== 'active') return;

    const handleBgState = (nextState: string) => {
      if (nextState === 'background' || nextState === 'inactive') {
        interruptQuestLog(activeMission.id, {
          title: activeMission.title,
          vibe: activeMission.vibe,
          stepTarget: activeMission.stepTarget,
          currentSteps: activeMission.currentSteps,
          destinationType: activeMission.destinationType,
          poiName: activeMission.poiName,
          latitude: location?.latitude,
          longitude: location?.longitude,
        }).catch(() => { /* non-critical */ });
      }
    };

    const sub = AppState.addEventListener('change', handleBgState);
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMission?.id, missionState, activeMission?.currentSteps]);

  // Record GPS route when location updates during active mission
  // FIXED: Use location.latitude/longitude to prevent infinite loops
  useEffect(() => {
    if (location && missionState === 'active') {
      addRoutePoint(location.latitude, location.longitude);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.latitude, location?.longitude, missionState, addRoutePoint]);

  // ========================================================================
  // 🗺️ DEFERRED MAP FADE-IN: Reveal map once real GPS coordinates arrive
  // ========================================================================
  // If the map was kept invisible (opacity 0) because GPS wasn't ready at
  // onMapReady time, this effect will fade it in once we have a real fix.
  const hasMapFadedIn = useRef(false);

  // Helper: perform the actual map fade-in (reused by GPS arrival + fallback timeout)
  const performMapFadeIn = useCallback((
    coord?: { latitude: number; longitude: number } | null,
  ) => {
    if (hasMapFadedIn.current) return;
    hasMapFadedIn.current = true;
    setHasMapFadedInState(true);

    // Jump to coordinate first (instant) if provided, then fade in
    if (coord) {
      try {
        mapRef.current?.animateToRegion({
          latitude: coord.latitude,
          longitude: coord.longitude,
          latitudeDelta: IDLE_LATITUDE_DELTA,
          longitudeDelta: IDLE_LONGITUDE_DELTA,
        }, 0);
      } catch {
        // Non-critical — position correction is best-effort
      }
    }

    setTimeout(() => {
      Animated.timing(mapFadeAnim, {
        toValue: 1,
        duration: 600,
        useNativeDriver: true,
      }).start();
    }, 80);
  }, [mapFadeAnim]);

  // Deferred GPS-based fade-in
  useEffect(() => {
    if (hasMapFadedIn.current) return;
    if (!isMapReady || !hasConfirmedMapPosition.current) return;

    const hasRealCoord = (
      (stickyPosition && isValidCoordinate(stickyPosition) && !isNearNullIsland(stickyPosition)) ||
      (location && isValidCoordinate(location) && !isNearNullIsland(location))
    );

    if (hasRealCoord) {
      const realCoord = (stickyPosition && isValidCoordinate(stickyPosition) && !isNearNullIsland(stickyPosition))
        ? { latitude: stickyPosition.latitude, longitude: stickyPosition.longitude }
        : { latitude: location!.latitude, longitude: location!.longitude };
      performMapFadeIn(realCoord);
    }
  }, [isMapReady, location, stickyPosition, performMapFadeIn]);

  // FALLBACK TIMEOUT: Always show the map after 3 seconds, even without GPS
  // This prevents the map from being permanently invisible if GPS is slow
  useEffect(() => {
    if (hasMapFadedIn.current) return;
    if (!isMapReady) return;

    const fallbackTimer = setTimeout(() => {
      if (hasMapFadedIn.current) return;
      if (__DEV__) console.warn('⏱️ MAP FADE-IN FALLBACK: GPS not available after 3s, showing map anyway');
      // Use whatever best coordinate we have, or null (map shows at initialRegion)
      const bestCoord = (
        (stickyPosition && isValidCoordinate(stickyPosition) && !isNearNullIsland(stickyPosition))
          ? { latitude: stickyPosition.latitude, longitude: stickyPosition.longitude }
          : (location && isValidCoordinate(location) && !isNearNullIsland(location))
            ? { latitude: location.latitude, longitude: location.longitude }
            : null
      );
      performMapFadeIn(bestCoord);
    }, 3000);

    return () => clearTimeout(fallbackTimer);
  }, [isMapReady, location, stickyPosition, performMapFadeIn]);

  // Center map on user ONCE when location first becomes available
  const hasInitiallyCenter = useRef(false);
  const lastCameraUpdateRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const cameraUpdateThreshold = 10; // meters - only update camera when user moves this far

  useEffect(() => {
    // ========================================================================
    // 🎯 CAMERA LOCK: Gate camera animation during transitions
    // ========================================================================
    if (isCameraLocked) {
      return;
    }

    // ========================================================================
    // 🗺️ ENHANCED INITIAL CENTER: Use best available coordinate source
    // ========================================================================
    // Priority: live GPS location > stickyPosition > lastValidRef
    // This ensures the map centers ASAP even if GPS hasn't returned yet
    const bestSource = (() => {
      if (location && isValidCoordinate(location) && !isNearNullIsland(location)) {
        return { latitude: location.latitude, longitude: location.longitude, accuracy: location.accuracy, source: 'GPS' };
      }
      if (stickyPosition && isValidCoordinate(stickyPosition) && !isNearNullIsland(stickyPosition)) {
        return { latitude: stickyPosition.latitude, longitude: stickyPosition.longitude, accuracy: stickyPosition.accuracy, source: 'sticky' };
      }
      if (lastValidLocationRef.current && !isNearNullIsland(lastValidLocationRef.current)) {
        return { latitude: lastValidLocationRef.current.latitude, longitude: lastValidLocationRef.current.longitude, accuracy: lastValidLocationRef.current.accuracy, source: 'lastValid' };
      }
      return null;
    })();

    if (
      !isWeb &&
      bestSource &&
      mapRef.current &&
      isMapReady &&
      !hasInitiallyCenter.current
    ) {
      // Validate location before centering camera
      const validatedLoc = validateLocation(
        {
          latitude: bestSource.latitude,
          longitude: bestSource.longitude,
          accuracy: bestSource.accuracy,
        },
        false
      );

      if (validatedLoc) {
        // ========================================================================
        // 🚫 CAMERA REGION PROTECTION: Final validation before animation
        // ========================================================================
        const EPSILON = 0.00001;
        if (validatedLoc.latitude !== 0 && validatedLoc.longitude !== 0 &&
            Math.abs(validatedLoc.latitude) > EPSILON && Math.abs(validatedLoc.longitude) > EPSILON) {
          hasInitiallyCenter.current = true;
          lastCameraUpdateRef.current = {
            latitude: validatedLoc.latitude,
            longitude: validatedLoc.longitude,
          };
          safeAnimateToRegion(
            {
              latitude: validatedLoc.latitude,
              longitude: validatedLoc.longitude,
              latitudeDelta: LATITUDE_DELTA,
              longitudeDelta: LONGITUDE_DELTA,
            },
            1000
          );
        } else {
          if (__DEV__) console.error('🚫 CAMERA BLOCKED: Initial center coordinate too close to (0,0), camera stays still');
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.latitude, location?.longitude, stickyPosition?.latitude, stickyPosition?.longitude, isMapReady, isWeb, isCameraLocked]);

  // Smooth camera following during active mission
  // Only updates camera when user moves significantly to prevent constant re-centering
  useEffect(() => {
    // ========================================================================
    // 🛡️ SAFE TEARDOWN GUARD: Suppress all camera writes during completion
    // ========================================================================
    if (isTearingDownRef.current) {
      return;
    }

    // ========================================================================
    // 🎯 CAMERA LOCK: Gate camera animation during transitions
    // ========================================================================
    if (isCameraLocked) {
      return;
    }

    // ========================================================================
    // 🎛️ CAMERA COORDINATION GATE: Suppress follow mode when route owns camera
    // ========================================================================
    // If the carousel is swiping or a route-based camera animation is active,
    // skip follow mode camera updates entirely. This prevents the GMSMapView
    // crash caused by competing animateCamera / animateToRegion calls.
    if (isCarouselSwipingRef.current) {
      return;
    }
    // Respect route-animation cooldown: after any route preview or route frame
    // camera animation, wait for the native animation to fully settle before
    // allowing follow-mode to take over. Without this, the native map receives
    // two competing camera targets within the same animation frame, causing
    // state thrashing on GMSMapView.
    if (cameraOwnerRef.current === 'routePreview' || cameraOwnerRef.current === 'routeFrame') {
      return;
    }
    const msSinceRouteAnim = Date.now() - routeAnimationTimestampRef.current;
    if (msSinceRouteAnim < ROUTE_ANIMATION_COOLDOWN_MS) {
      return;
    }

    if (
      !isWeb &&
      missionState === 'active' &&
      // STABILITY: Suppress camera follow for the first 500ms after mission becomes active
      // to let the route-framing animation complete without interference
      (!activeMissionRef.current?.startedAt ||
          Date.now() - new Date(activeMissionRef.current.startedAt).getTime() > 500) &&
      location &&
      isValidCoordinate(location) &&
      mapRef.current &&
      isMapReady &&
      hasInitiallyCenter.current &&
      location.isSignificantMovement
    ) {
      // Validate location before camera update
      const validatedLoc = validateLocation(
        {
          latitude: location.latitude,
          longitude: location.longitude,
          accuracy: location.accuracy,
        },
        false
      );

      if (!validatedLoc) return; // Skip invalid locations

      const lastUpdate = lastCameraUpdateRef.current;

      if (lastUpdate) {
        // Calculate distance from last camera update
        const R = 6371e3; // Earth radius in meters
        const φ1 = (lastUpdate.latitude * Math.PI) / 180;
        const φ2 = (validatedLoc.latitude * Math.PI) / 180;
        const Δφ = ((validatedLoc.latitude - lastUpdate.latitude) * Math.PI) / 180;
        const Δλ = ((validatedLoc.longitude - lastUpdate.longitude) * Math.PI) / 180;

        const a =
          Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
          Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distance = R * c;

        // Only update camera if user has moved beyond threshold
        if (distance > cameraUpdateThreshold) {
          // ========================================================================
          // 🚫 CAMERA REGION PROTECTION: Final validation before animation
          // ========================================================================
          const EPSILON = 0.00001;
          if (validatedLoc.latitude !== 0 && validatedLoc.longitude !== 0 &&
              Math.abs(validatedLoc.latitude) > EPSILON && Math.abs(validatedLoc.longitude) > EPSILON) {

            // ========================================================================
            // 🎛️ DOUBLE-CHECK: Re-verify no route animation has started since the
            // top-of-effect gate. The async GPS callback can land mid-frame after
            // a carousel swipe triggered a route camera animation.
            // ========================================================================
            // Re-read the mutable ref to defeat TypeScript's flow narrowing –
            // the ref CAN change between the early-return gate and this point
            // because other effects or callbacks may have mutated it.
            const currentOwner = cameraOwnerRef.current as string;
            if (isCarouselSwipingRef.current ||
                currentOwner === 'routePreview' ||
                currentOwner === 'routeFrame' ||
                (Date.now() - routeAnimationTimestampRef.current) < ROUTE_ANIMATION_COOLDOWN_MS) {
              // Route camera is active — skip this follow update silently
            } else {
              // Claim camera ownership for follow mode
              cameraOwnerRef.current = 'followUser';

              // Smooth camera follow update
              lastCameraUpdateRef.current = {
                latitude: validatedLoc.latitude,
                longitude: validatedLoc.longitude,
              };

              // ========================================================================
              // 🧭 HEADS-UP FOLLOW MODE: Rotate map to match walking direction
              // ========================================================================
              // ========================================================================
              // 🎯 CINEMATIC DRONE FOLLOW: Weighted spring camera interpolation
              // ========================================================================
              // Uses Inertial Dampening's averaged heading (2-second window)
              // and Stability Gates for zoom/pitch to create cinematic drone feel.
              const followDuration = dampeningState.cameraDuration;

              // Clear manual rotation when camera follow re-engages
              if (userManuallyRotatedRef.current) {
                userManuallyRotatedRef.current = false;
                setIsUserManuallyRotated(false);
              }

              if (isFollowMode && userHeading !== undefined && mapRef.current?.animateCamera) {
                // Use HEAVY dampened heading for mechanical gyroscope feel
                const cameraHeading = trackingState.compassMode === 'follow-heading'
                  ? heavyHeading.dampenedHeading
                  : 0;

                // ============================================================
                // ANTI-POP FIX: Use REAL-TIME interpolated zoom/pitch values.
                // The previous approach read cached stabilityGate values that
                // were only refreshed on the last GPS tick. Between ticks,
                // these values were frozen, causing step-wise jumps when the
                // cinematic glide was mid-transition. The new getRealTimeCamera()
                // method recomputes the septic easing curve from Date.now(),
                // providing frame-accurate interpolation.
                // ============================================================
                const realTime = dampeningState.getRealTimeCamera();
                const cameraPitch = trackingState.compassMode === 'follow-heading'
                  ? realTime.pitch
                  : 0;
                const cameraZoom = realTime.zoom;

                lastPositionCameraTimeRef.current = Date.now();
                cameraAnimationGuardRef.current = Date.now();
                try {
                  mapRef.current.animateCamera(
                    {
                      center: {
                        latitude: validatedLoc.latitude,
                        longitude: validatedLoc.longitude,
                      },
                      heading: cameraHeading,
                      pitch: cameraPitch,
                      zoom: cameraZoom,
                    },
                    { duration: followDuration }
                  );
                } catch {
                  // Fallback to region animation if camera API unavailable
                  safeAnimateToRegion(
                    {
                      latitude: validatedLoc.latitude,
                      longitude: validatedLoc.longitude,
                      latitudeDelta: LATITUDE_DELTA,
                      longitudeDelta: LONGITUDE_DELTA,
                    },
                    followDuration
                  );
                }
              } else {
                // Standard smooth follow without rotation (interpolated glide)
                lastPositionCameraTimeRef.current = Date.now();
                cameraAnimationGuardRef.current = Date.now();
                safeAnimateToRegion(
                  {
                    latitude: validatedLoc.latitude,
                    longitude: validatedLoc.longitude,
                    latitudeDelta: LATITUDE_DELTA,
                    longitudeDelta: LONGITUDE_DELTA,
                  },
                  followDuration
                );
              }
            }
          } else {
            if (__DEV__) console.error('🚫 CAMERA BLOCKED: Smooth follow coordinate too close to (0,0), camera stays still');
          }
        }
      } else {
        // First update during mission
        lastCameraUpdateRef.current = {
          latitude: validatedLoc.latitude,
          longitude: validatedLoc.longitude,
        };
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    location?.latitude,
    location?.longitude,
    location?.isSignificantMovement,
    missionState,
    isMapReady,
    isWeb,
    isCameraLocked,
  ]);

  // ========================================================================
  // 🧭 CONTINUOUS HEADING ROTATION — Bridge 30fps heading dampening to the
  // native map camera between GPS fixes.
  // ========================================================================
  // The main camera follow effect only fires on GPS location changes (every
  // 1-5 seconds). The heavy heading dampening runs at 30fps but those
  // heading updates were never reaching the native map camera between GPS
  // fixes, causing the "starts to orient then stalls" behavior. This
  // dedicated effect applies heading rotation continuously, throttled to
  // ~5fps to avoid overwhelming GMSMapView, and coordinated with the main
  // follow effect to prevent animation fighting.
  //
  // ANTI-POP FIX: This effect now sends ONLY heading (+ center for stability)
  // to the native map camera. It NO LONGER sends pitch or zoom, because:
  //   1. The position-follow effect (above) already handles pitch/zoom via
  //      the cinematic glide interpolation with a 2200ms duration.
  //   2. Sending pitch/zoom here with a 250ms duration was overriding the
  //      in-progress 2200ms animation mid-glide, causing the most visible
  //      "camera pop" artifact — the 250ms snap interrupted the smooth glide.
  //   3. Between GPS ticks, the cached stabilityGate values were stale,
  //      so this effect was sending slightly different pitch/zoom than the
  //      position effect, creating frame-to-frame jitter.
  //
  // By limiting this effect to heading-only, the native map composites the
  // heading rotation onto the in-progress zoom/pitch animation without
  // interrupting it.
  //
  // GUARD TIME: Increased from 500ms → 1200ms to let the position
  // animation's heavy inertial easing establish itself (the first ~30% of
  // the septic curve is imperceptible, so no visual gap during the guard).
  useEffect(() => {
    if (isWeb || missionState !== 'active' || !isFollowMode) return;
    if (trackingState.compassMode !== 'follow-heading') return;
    if (!mapRef.current?.animateCamera || !isMapReady) return;

    // Camera ownership guard — don't fight route-based animations
    if (isCarouselSwipingRef.current ||
        cameraOwnerRef.current === 'routePreview' ||
        cameraOwnerRef.current === 'routeFrame') return;
    const msSinceRouteAnim = Date.now() - routeAnimationTimestampRef.current;
    if (msSinceRouteAnim < ROUTE_ANIMATION_COOLDOWN_MS) return;

    // Throttle to ~5fps (200ms) to prevent overwhelming the native map
    const now = Date.now();
    if (now - lastHeadingCameraTimeRef.current < 200) return;
    // Don't compete with ANY recent camera animation (position, route preview, etc.)
    if (now - cameraAnimationGuardRef.current < CAMERA_ANIMATION_GUARD_MS) return;

    // Don't interrupt an in-progress position animation — let the cinematic
    // glide's heavy inertial easing establish itself. Increased from 500ms
    // → 1200ms because the septic curve is imperceptible for the first ~30%
    // of the 4500ms glide (≈1350ms), so heading-only updates can safely
    // resume after 1200ms without any visual overlap.
    if (now - lastPositionCameraTimeRef.current < 1200) return;

    lastHeadingCameraTimeRef.current = now;

    // Use last known camera position — rotate without moving
    const center = lastCameraUpdateRef.current;
    if (!center) return;

    // HEADING-ONLY: Do NOT send pitch or zoom. Let the position-follow
    // effect's cinematic glide handle those parameters undisturbed.
    // The native map will composite heading rotation onto the existing
    // pitch/zoom animation without interrupting it.
    try {
      cameraAnimationGuardRef.current = now;
      mapRef.current.animateCamera(
        {
          center,
          heading: heavyHeading.dampenedHeading,
        },
        { duration: 350 }
      );
    } catch {
      // Heading rotation is best-effort — silently fail
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heavyHeading.dampenedHeading]);

  const handleCenterOnUser = useCallback(() => {
    if (!isWeb && mapRef.current) {
      // Use current location if valid, otherwise use last valid location
      let centerCoords: { latitude: number; longitude: number; accuracy: number | null } | null =
        null;

      // Validate current location
      if (location && isValidCoordinate(location)) {
        centerCoords = {
          latitude: location.latitude,
          longitude: location.longitude,
          accuracy: location.accuracy,
        };
      } else {
        // Fall back to last valid location
        centerCoords = lastValidLocationRef.current;
        if (centerCoords) {
          // Centering on last valid location (current location invalid)
        }
      }

      if (centerCoords && isValidCoordinate(centerCoords)) {
        const validatedLoc = validateLocation(centerCoords, false);

        if (validatedLoc) {
          // ========================================================================
          // 🚫 CAMERA REGION PROTECTION: Final validation before animation
          // ========================================================================
          const EPSILON = 0.00001;
          if (validatedLoc.latitude !== 0 && validatedLoc.longitude !== 0 &&
              Math.abs(validatedLoc.latitude) > EPSILON && Math.abs(validatedLoc.longitude) > EPSILON) {
            // Use street-level zoom during active quest, wider view when idle
            const isInQuest = missionState === 'active';
            const latD = isInQuest ? LATITUDE_DELTA : IDLE_LATITUDE_DELTA;
            const lonD = isInQuest ? LONGITUDE_DELTA : IDLE_LONGITUDE_DELTA;

            // ================================================================
            // 🎛️ CAMERA COORDINATION: Only use heading-follow when safe
            // ================================================================
            // Skip animateCamera if a route-based animation is active or
            // cooling down — this prevents GMSMapView camera thrashing.
            const routeAnimCooldownActive =
              cameraOwnerRef.current === 'routePreview' ||
              cameraOwnerRef.current === 'routeFrame' ||
              isCarouselSwipingRef.current ||
              (Date.now() - routeAnimationTimestampRef.current) < ROUTE_ANIMATION_COOLDOWN_MS;

            // If follow mode is active AND no route animation conflict, use camera API with heading
            if (isInQuest && isFollowMode && userHeading !== undefined && mapRef.current?.animateCamera && !routeAnimCooldownActive) {
              cameraOwnerRef.current = 'followUser';
              // Use HEAVY dampened heading for mechanical gyroscope feel
              const recentHeading = trackingState.compassMode === 'follow-heading'
                ? heavyHeading.dampenedHeading
                : 0;
              // ANTI-POP: Use real-time interpolated values for consistency
              const realTimeCenter = dampeningState.getRealTimeCamera();
              const recentPitch = trackingState.compassMode === 'follow-heading'
                ? realTimeCenter.pitch
                : 0;
              try {
                mapRef.current.animateCamera(
                  {
                    center: {
                      latitude: validatedLoc.latitude,
                      longitude: validatedLoc.longitude,
                    },
                    heading: recentHeading,
                    pitch: recentPitch,
                    zoom: realTimeCenter.zoom,
                  },
                  { duration: 500 }
                );
              } catch {
                safeAnimateToRegion(
                  { latitude: validatedLoc.latitude, longitude: validatedLoc.longitude, latitudeDelta: latD, longitudeDelta: lonD },
                  500
                );
              }
            } else {
              safeAnimateToRegion(
                { latitude: validatedLoc.latitude, longitude: validatedLoc.longitude, latitudeDelta: latD, longitudeDelta: lonD },
                500
              );
            }
          } else {
            if (__DEV__) console.error('🚫 CAMERA BLOCKED: Center on user coordinate too close to (0,0), camera stays still');
          }
        }
      } else {
        if (__DEV__) console.warn('⚠️ Cannot center on user - no valid location available');
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWeb, location, safeAnimateToRegion, missionState, isFollowMode, userHeading, trackingState.compassMode, dampeningState.averagedHeading, dampeningState.cameraPitch, dampeningState.stabilityGate.pitchAllowed, heavyHeading.dampenedHeading]);

  // ========================================================================
  // 🧭 RE-CENTER & FOLLOW MODE HANDLERS
  // ========================================================================
  const handleRecenter = useCallback(() => {
    handleCenterOnUser();
    if (!isWeb) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
  }, [handleCenterOnUser, isWeb]);

  const handleToggleFollowMode = useCallback(() => {
    setIsFollowMode(prev => !prev);
    if (!isWeb) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }, [isWeb]);

  // ========================================================================
  // 🎯 FOCUS OBJECTIVE: Cinematic camera transition to quest destination
  // ========================================================================
  const handleFocusObjective = useCallback(() => {
    if (!activeMission?.goalCoordinate || !mapRef.current || isWeb) return;

    // Cancel any in-progress focus sequence to prevent stacking
    focusObjectiveTimersRef.current.forEach(clearTimeout);
    focusObjectiveTimersRef.current = [];

    // Disable follow mode during focus
    setIsFollowMode(false);

    // 🎛️ CAMERA COORDINATION: Claim routeFrame ownership during cinematic sequence
    cameraOwnerRef.current = 'routeFrame';
    routeAnimationTimestampRef.current = Date.now();

    // Haptic feedback for the cinematic transition
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});

    const goalLat = activeMission.goalCoordinate.latitude;
    const goalLng = activeMission.goalCoordinate.longitude;

    // Capture location at invocation time so inner phases don't use stale refs
    const capturedLocation = location ? { latitude: location.latitude, longitude: location.longitude } : null;

    // Calculate a region that shows both user and destination with padding
    if (capturedLocation) {
      const minLat = Math.min(capturedLocation.latitude, goalLat);
      const maxLat = Math.max(capturedLocation.latitude, goalLat);
      const minLng = Math.min(capturedLocation.longitude, goalLng);
      const maxLng = Math.max(capturedLocation.longitude, goalLng);

      const latDelta = (maxLat - minLat) * 1.6 || 0.005;
      const lngDelta = (maxLng - minLng) * 1.6 || 0.005;

      const centerLat = (minLat + maxLat) / 2;
      const centerLng = (minLng + maxLng) / 2;

      // Phase 1: Zoom out to show both points (cinematic reveal)
      safeAnimateToRegion(
        {
          latitude: centerLat,
          longitude: centerLng,
          latitudeDelta: Math.max(latDelta, 0.005),
          longitudeDelta: Math.max(lngDelta, 0.005),
        },
        1200 // Smooth cinematic duration
      );

      // Phase 2: After showing both, zoom into the objective
      const phase2Timer = setTimeout(() => {
        if (!mapRef.current) return;
        safeAnimateToRegion(
          {
            latitude: goalLat,
            longitude: goalLng,
            latitudeDelta: 0.003,
            longitudeDelta: 0.003,
          },
          1000
        );

        // Phase 3: Return to user after dwelling on objective
        const phase3Timer = setTimeout(() => {
          if (!mapRef.current) return;
          routeAnimationTimestampRef.current = Date.now();
          safeAnimateToRegion(
            {
              latitude: capturedLocation.latitude,
              longitude: capturedLocation.longitude,
              latitudeDelta: LATITUDE_DELTA,
              longitudeDelta: LONGITUDE_DELTA,
            },
            800
          );
          // Release camera ownership and re-enable follow mode after animation
          setTimeout(() => {
            if (cameraOwnerRef.current === 'routeFrame') {
              cameraOwnerRef.current = 'none';
            }
            setIsFollowMode(true);
          }, 1000); // 800ms animation + 200ms buffer
        }, 2500);
        focusObjectiveTimersRef.current.push(phase3Timer);
      }, 1500);
      focusObjectiveTimersRef.current.push(phase2Timer);
    } else {
      // Fallback: just zoom to the objective
      safeAnimateToRegion(
        {
          latitude: goalLat,
          longitude: goalLng,
          latitudeDelta: 0.003,
          longitudeDelta: 0.003,
        },
        1200
      );
      // Release camera ownership after fallback animation settles
      setTimeout(() => {
        if (cameraOwnerRef.current === 'routeFrame') {
          cameraOwnerRef.current = 'none';
        }
      }, 1400);
    }
  }, [activeMission?.goalCoordinate, location, isWeb, safeAnimateToRegion]);

  // Freeze location during scan to prevent marker jumping
  // This ensures the marker stays at the exact position where the scan was initiated,
  // preventing any perceived location "popping" during the scan animation
  const [frozenScanLocation, setFrozenScanLocation] = useState<typeof location>(null);

  // State for carousel mission preview
  const [focusedMissionPreview, setFocusedMissionPreview] = useState<{
    mission: Mission;
    goalCoordinate: { latitude: number; longitude: number } | null;
    streetPath: { latitude: number; longitude: number }[] | null;
  } | null>(null);

  // ========================================================================
  // 🗺️ PREVIEW STREET PATHS CACHE: Bounded LRU cache for carousel mini-maps
  // ========================================================================
  // ARCHITECTURE (v10 – Single Active Path):
  //
  // The LRU cache (capacity=8) is a SILENT background store only. It holds
  // coordinate arrays for quick re-retrieval when the user swipes back to a
  // previously-seen mission. It NEVER drives React state directly.
  //
  // React state holds ONLY the single focused mission's preview:
  //   focusedMissionPreview – { mission, goalCoordinate, streetPath }
  //
  // This eliminates the root-cause allocation pattern where toRecord()
  // distributed ALL cached paths to ALL carousel cards simultaneously,
  // causing every visible card to allocate + process coordinate arrays
  // through simplifyStreetPath useMemo chains on every path load.
  //
  // Memory accounting:
  //   Before: up to 6 coord arrays × 5 visible cards × useMemo work = churn
  //   After:  exactly 1 coord array × 1 focused card × useMemo work = flat
  const pathCacheRef = useRef(new LRUPathCache(8));
  // v11.1: focusedPreviewMissionId / focusedPreviewPath states REMOVED.
  // They were only consumed by HorizontalQuestCarousel to feed MissionCard's
  // streetPath prop, but MissionCard never rendered route data. Removing them
  // eliminates 2 setState calls per focus change and prevents spurious
  // carousel re-renders that cascaded through all layout hooks.

  // ========================================================================
  // 🎬 MISSION ACCEPTANCE STATE: Control route visibility during browsing
  // ========================================================================
  // When false: User is browsing carousel, routes are hidden
  // When true: Mission accepted, routes revealed with animation
  const [isMissionAccepted, setIsMissionAccepted] = useState(false);
  const [showRouteWithReveal, setShowRouteWithReveal] = useState(false);
  const routeOpacityAnim = useRef(new Animated.Value(0)).current;
  // ========================================================================
  // 🛡️ ANTI-POP: Tracks whether the one-time route framing has completed.
  // Prevents the route overview zoom-out/zoom-in cycle from re-firing on
  // every GPS update (the PRIMARY cause of the cinematic camera "popping").
  // Reset when mission ID changes so new missions still get the initial frame.
  // ========================================================================
  const hasFramedRouteRef = useRef(false);

  // Reset acceptance states when mission state changes
  useEffect(() => {
    if (missionState !== 'selecting') {
      setIsMissionAccepted(false);
      setShowRouteWithReveal(false);
      hasFramedRouteRef.current = false; // ANTI-POP: Allow framing for next mission
      routeOpacityAnim.setValue(0);
      // ======================================================================
      // 🧹 ROUTE CACHE CLEANUP – Aggressive memory reclaim when carousel closes.
      // Delay ensures the carousel exit animation finishes before clearing.
      // Prevents unbounded growth of coordinate arrays in previewStreetPaths
      // (each entry can hold 50-200 LatLng objects = significant heap pressure).
      // ======================================================================
      const clearCacheTimer = setTimeout(() => {
        pathCacheRef.current.clear(); // zeros out all arrays, then clears map
        if (__DEV__) console.log('🧹 ROUTE CACHE: LRU cache cleared after carousel close');
      }, 800);
      return () => clearTimeout(clearCacheTimer);
    }
  }, [missionState, routeOpacityAnim]);

  // Animate route reveal when showRouteWithReveal becomes true
  useEffect(() => {
    if (showRouteWithReveal) {
      // Premium fade-in animation (800ms for smooth, luxurious feel)
      Animated.timing(routeOpacityAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }).start();
    } else {
      routeOpacityAnim.setValue(0);
    }
  }, [showRouteWithReveal, routeOpacityAnim]);

  // ========================================================================
  // 🔄 DOUBLE-BUFFERED ROUTE UPDATES: Seamless route transitions
  // ========================================================================

  // Update preview path route when focused mission preview changes
  useEffect(() => {
    // ========================================================================
    // 🔒 SWIPE LOCK CHECK: HARD BLOCK all route updates during swipes
    // ========================================================================
    // 🔒 TOTAL LOCKDOWN: HARD BLOCK during swipe — Quiet Bridge active
    // ========================================================================
    // During carousel swipes, we MUST NOT update the route. The single-source
    // route system keeps the CURRENT route visible. The lockdown protocol's
    // isRouteFrozen flag also gates the hook internally as a second defense.
    if (isCarouselSwipeLocked || lockdownState.isRouteFrozen) {
      if (__DEV__) {
        console.log('🔒 PREVIEW ROUTE: Update HARD BLOCKED (lockdown/swipe active)');
      }
      return;
    }

    // ========================================================================
    // 🔓 SWIPE UNLOCKED: Apply route update immediately
    // ========================================================================
    if (isSelecting && focusedMissionPreview?.streetPath && focusedMissionPreview.streetPath.length >= 2 && location) {
      // ========================================================================
      // ✨ PREMIUM PREVIEW STYLING - Vibe-specific colors
      // ========================================================================
      // NOTE: The explicit `.length >= 2` guard above is critical. An empty array
      // `[]` is truthy, so when the LRU cache zeros a shared array via `.length = 0`,
      // the old truthy check would pass, call updateRoute([]), get rejected by
      // validation, and leave a stale route from the previous mission in the buffer
      // while the camera has already moved — causing "compressed in corner" visuals.
      const previewStyle = getPreviewRouteStyle(focusedMissionPreview.mission.vibe, true);

      // ── PRE-SIMPLIFIED PATH (v11.1 memory fix) ────────────────────────────
      // The street path is ALREADY simplified via simplifyPathAggressive() at
      // write time (both cache-miss and prefetch paths in handleFocusedMissionChange).
      // Re-simplifying here was creating a redundant intermediate array on every
      // focus change — O(n) allocation + computation for zero visual benefit.
      // Now we pass the pre-simplified coordinates directly to the double-buffer.
      const previewCoords = focusedMissionPreview.streetPath;

      previewUpdateRouteRef.current(previewCoords, {
        color: previewStyle.primary.strokeColor,
        width: previewStyle.primary.strokeWidth,
        dashPattern: previewStyle.primary.lineDashPattern,
        zIndex: previewStyle.primary.zIndex,
      });

      if (__DEV__) {
        console.log('✅ PREVIEW ROUTE: Updated with street path');
      }
    } else if (isSelecting && focusedMissionPreview?.goalCoordinate && location) {
      // Straight line to goal if no street path
      const previewStyle = getPreviewRouteStyle(focusedMissionPreview.mission.vibe, true);

      const straightLine = [
        { latitude: location.latitude, longitude: location.longitude },
        {
          latitude: focusedMissionPreview.goalCoordinate.latitude,
          longitude: focusedMissionPreview.goalCoordinate.longitude,
        },
      ];

      previewUpdateRouteRef.current(straightLine, {
        color: previewStyle.primary.strokeColor,
        width: previewStyle.primary.strokeWidth,
        dashPattern: previewStyle.primary.lineDashPattern,
        zIndex: previewStyle.primary.zIndex,
      });

      if (__DEV__) {
        console.log('✅ PREVIEW ROUTE: Updated with straight line');
      }
    } else {
      previewClearRouteRef.current();
      if (__DEV__) {
        console.log('🧹 PREVIEW ROUTE: Cleared');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSelecting, focusedMissionPreview, location?.latitude, location?.longitude, isCarouselSwipeLocked, lockdownState.isRouteFrozen]);

  // (Removed: The separate "queued route update" effect was the root cause
  // of the "Maximum update depth exceeded" crash on first swipe. When
  // isCarouselSwipeLocked changed from true→false, BOTH this effect AND
  // the main preview-route effect above would fire, each calling
  // previewUpdateRouteRef.current() → useDoubleBufferedRoute.updateRoute()
  // → setState(). The double setState cascade, combined with the
  // useDisplayCoordinates settlement loop's own setState calls, exceeded
  // React's 50-render limit. The main effect (above) already re-fires when
  // isCarouselSwipeLocked changes because it's listed as a dependency,
  // and it sees the CURRENT focusedMissionPreview — making this queued
  // update entirely redundant.
  //
  // Additionally, this effect had `location` (the whole object) as a dep
  // instead of `location?.latitude, location?.longitude`, causing it to
  // fire on every GPS tick — increasing the chance of timing-based loops.)

  // ========================================================================
  // 🗺️ PRE-FETCH DIRECTIONS FOR ALL CAROUSEL MISSIONS
  // ========================================================================
  // When the carousel becomes visible, pre-fetch walking directions for ALL
  // missions (not just the focused one). This populates the TacticalMiniMap
  // in each card with a gold route as soon as the user swipes to it.
  const prefetchRequestIdRef = useRef(0);
  useEffect(() => {
    if (!isSelecting || !location || missions.length === 0) return;

    const newRequestId = ++prefetchRequestIdRef.current;
    const requestId = newRequestId;

    const prefetchDirections = async () => {
      // Use cached import ref for zero-yield on subsequent calls
      const fetchDirections = await warmDirectionsImport();

      for (const mission of missions) {
        // Abort if carousel is no longer showing or request is stale
        if (prefetchRequestIdRef.current !== requestId) return;

        // STABILITY FIX: Pause prefetch while user is actively swiping.
        // Writing to the LRU cache during a swipe contends with the focus
        // handler's cache reads and can cause cache evictions (with their
        // arr.length = 0 side effect) at the worst possible moment.
        if (isCarouselSwipingRef.current) {
          // Wait for the swipe to end before continuing
          await new Promise<void>(resolve => {
            const checkSwipe = () => {
              if (!isCarouselSwipingRef.current || prefetchRequestIdRef.current !== requestId) {
                resolve();
              } else {
                setTimeout(checkSwipe, 100);
              }
            };
            setTimeout(checkSwipe, 100);
          });
          if (prefetchRequestIdRef.current !== requestId) return;
        }

        // Skip if already in LRU cache (avoids redundant network requests)
        if (pathCacheRef.current.has(mission.id)) continue;

        const goalCoord = mission.realPOI
          ? { latitude: mission.realPOI.latitude, longitude: mission.realPOI.longitude }
          : null;

        if (!goalCoord) continue;

        try {
          const directionsResult = await fetchDirections(
            { latitude: location.latitude, longitude: location.longitude },
            goalCoord
          );

          // Abort if stale
          if (prefetchRequestIdRef.current !== requestId) return;

          const path: { latitude: number; longitude: number }[] =
            directionsResult.success && directionsResult.path && directionsResult.path.length >= 2
              ? directionsResult.path
              : [
                  { latitude: location.latitude, longitude: location.longitude },
                  goalCoord,
                ];

          // ── MEMORY GUARD: Simplify BEFORE cache write ───────────────────
          // Raw Google Directions responses can contain 100-300+ points.
          // Storing unsimplified paths in the LRU cache means every cache-hit
          // later creates a .slice() snapshot of the full-resolution array,
          // causing allocation churn during carousel swiping. By simplifying
          // here (≤50 pts via RDP + hard cap), all downstream consumers –
          // cache-hit reads, React state snapshots, polyline rendering –
          // work with compact arrays from the start, eliminating the massive
          // memory jumps that occurred when raw polylines entered the cache.
          const simplifiedPath = simplifyPathAggressive(path);
          pathCacheRef.current.set(mission.id, simplifiedPath);
          if (__DEV__) {
            console.log(`🗺️ PREFETCH CACHE: Stored simplified path for ${mission.id} (${path.length} → ${simplifiedPath.length} pts, size=${pathCacheRef.current.size})`);
          }
        } catch {
          // Fallback to straight line – cache only, no React state update
          if (prefetchRequestIdRef.current !== requestId) return;
          const fallbackPath = [
            { latitude: location.latitude, longitude: location.longitude },
            goalCoord,
          ];
          pathCacheRef.current.set(mission.id, fallbackPath);
        }
      }
    };

    // Small delay to avoid competing with the initial focused mission fetch
    const timer = setTimeout(prefetchDirections, 500);
    return () => {
      clearTimeout(timer);
      // Invalidate this request so in-flight fetches abort gracefully
      // Using requestId (captured above) avoids the stale ref.current warning
      if (prefetchRequestIdRef.current === requestId) {
        prefetchRequestIdRef.current = requestId + 1;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSelecting, missions, location?.latitude, location?.longitude, warmDirectionsImport]);

  // Update quest path route when active mission changes
  // NOTE: Uses questUpdateRouteRef / questClearRouteRef (not questPathRoute directly)
  // to avoid the infinite render loop:
  //   questPathRoute.updateRoute → setState in hook → new questPathRoute object
  //   → effect re-fires → updateRoute again → Maximum update depth exceeded
  // ========================================================================
  // 🛡️ ROUTE POPPING FIX: Prevent array resets on transient state changes
  // ========================================================================
  // The quest path is now only cleared when the mission truly ends (id changes
  // to null). Transient location nulls (GPS dropout) no longer trigger a clear,
  // which was the primary cause of the "popping" flicker every few seconds.
  // When using streetPath, the route only updates when mission or streetPath
  // changes — NOT on every location update (streetPath is static).
  const lastQuestRouteIdRef = useRef<string | null>(null);

  useEffect(() => {
    // GUARD: If mission is gone, clear only if we had a route before
    if (!activeMission || !activeMission.goalCoordinate) {
      if (lastQuestRouteIdRef.current !== null) {
        questClearRouteRef.current();
        lastQuestRouteIdRef.current = null;
      }
      return;
    }

    locationGuardrail.updateDestination({
      latitude: activeMission.goalCoordinate.latitude,
      longitude: activeMission.goalCoordinate.longitude,
    });

    const premiumStyle = getPremiumRouteStyle(activeMission.vibe);

    if (activeMission.streetPath && activeMission.streetPath.length > 0) {
      // Street path: Only rebuild when mission or streetPath changes (NOT on location)
      const routeKey = `${activeMission.id}-sp-${activeMission.streetPath.length}`;
      if (routeKey === lastQuestRouteIdRef.current) return; // Already rendered
      lastQuestRouteIdRef.current = routeKey;

      const questCoords = activeMission.streetPath.map(coord => ({
        latitude: coord.latitude,
        longitude: coord.longitude,
      }));

      questUpdateRouteRef.current(questCoords, {
        color: premiumStyle.primary.strokeColor,
        width: premiumStyle.primary.strokeWidth,
        dashPattern: undefined,
        zIndex: premiumStyle.primary.zIndex,
      });
    } else {
      // Straight line to goal needs a live location; keep any existing route otherwise
      if (!location) return;
      const straightLine = [
        { latitude: location.latitude, longitude: location.longitude },
        {
          latitude: activeMission.goalCoordinate.latitude,
          longitude: activeMission.goalCoordinate.longitude,
        },
      ];

      questUpdateRouteRef.current(straightLine, {
        color: premiumStyle.primary.strokeColor,
        width: premiumStyle.primary.strokeWidth,
        dashPattern: [8, 8],
        zIndex: premiumStyle.primary.zIndex,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMission?.id, activeMission?.goalCoordinate, activeMission?.streetPath, location?.latitude, location?.longitude]);

  // ========================================================================
  // 🛡️ WALKED ROUTE — Visual polyline disabled
  // ========================================================================
  // Route coordinates are still logged to activeMission.routeCoordinates by
  // useMission's addRoutePoint(). The polyline rendering has been removed;
  // the user sees their current position via the GPS dot instead.
  // We still clear the walked route buffer on mission end for cleanup.
  const lastWalkedLenRef = useRef(0);

  useEffect(() => {
    if (!activeMission) {
      // Mission ended — clear walked route buffer and reset tracking
      if (lastWalkedLenRef.current > 0) {
        walkedClearRouteRef.current();
        lastWalkedLenRef.current = 0;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMission?.id]);

  // ========================================================================
  // 🚨 ABSOLUTE SAFE ZONE VALIDATOR: Hard Gate for (0,0) Prevention
  // ========================================================================
  // This is the FINAL ABSOLUTE CHECK before any marker can render
  // No marker passes without this validation - stricter than ever
  const isInSafeZone = useCallback((coord: { latitude: number; longitude: number } | null | undefined): boolean => {
    if (!coord) {
      return false;
    }

    const { latitude, longitude } = coord;
    const EPSILON = 0.00001; // ~1.1 meters

    // Check 1: Basic validation
    if (!isValidCoordinate(coord)) {
      return false;
    }

    // Check 2: Exact Null Island
    if (latitude === 0 && longitude === 0) {
      return false;
    }

    // Check 3: Near Null Island (epsilon check)
    if (Math.abs(latitude) < EPSILON && Math.abs(longitude) < EPSILON) {
      return false;
    }

    // Check 4: Reasonable geographic bounds
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      return false;
    }

    // Check 5: Finite and not NaN
    if (!isFinite(latitude) || !isFinite(longitude) || isNaN(latitude) || isNaN(longitude)) {
      return false;
    }

    // ALL CHECKS PASSED - coordinate is in safe zone
    return true;
  }, []);

  const handleScanArea = useCallback(() => {
    // ========================================================================
    // 🚨 STEP 1: PRE-SCAN COORDINATE SANITIZATION (Using Coordinate Sanity System)
    // ========================================================================
    // BEFORE any state changes, validate and capture the coordinate using firewall
    // Priority: stickyRef > lastValid > trusted cache > current location

    let locationToFreeze: { latitude: number; longitude: number; accuracy: number | null } | null = null;

    // Location off: quests start from wherever the user has moved the map
    if (showLocationDeniedOverlay && lastValidRegionRef.current && sanityIsValidStrict(lastValidRegionRef.current)) {
      locationToFreeze = {
        latitude: lastValidRegionRef.current.latitude,
        longitude: lastValidRegionRef.current.longitude,
        accuracy: null,
      };
    }

    // Strategy 1: stickyMarkerCoordinateRef (most stable - already validated)
    if (!locationToFreeze && stickyMarkerCoordinateRef.current && sanityIsValidStrict(stickyMarkerCoordinateRef.current)) {
      locationToFreeze = { ...stickyMarkerCoordinateRef.current };
    }

    // Strategy 2: lastValidLocationRef
    if (!locationToFreeze && lastValidLocationRef.current && sanityIsValidStrict(lastValidLocationRef.current)) {
      locationToFreeze = { ...lastValidLocationRef.current };
    }

    // Strategy 3: Trusted Coordinate Cache (persistent across transitions)
    if (!locationToFreeze) {
      const cachedLocation = getBestUserLocation();
      if (cachedLocation && sanityIsValidStrict(cachedLocation)) {
        locationToFreeze = {
          latitude: cachedLocation.latitude,
          longitude: cachedLocation.longitude,
          accuracy: null,
        };
      }
    }

    // Strategy 4: Current location (only if passes strict validation)
    if (!locationToFreeze && location && sanityIsValidStrict(location)) {
      locationToFreeze = {
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy: location.accuracy,
      };
    }

    // BLOCK SCAN if no valid coordinate available
    if (!locationToFreeze) {
      console.error('🚫 SCAN BLOCKED: No valid coordinate available after pre-scan sanitization!');
      console.error('🚫 SANITY DIAGNOSTIC:', {
        stickyRef: stickyMarkerCoordinateRef.current,
        lastValid: lastValidLocationRef.current,
        cache: getBestUserLocation(),
        currentLocation: location,
      });
      return;
    }

    // ========================================================================
    // 🚨 STEP 2: LOCK COORDINATE SYNCHRONOUSLY (before any async state)
    // ========================================================================
    // Update refs FIRST, synchronously, to ensure they're set before any render
    stickyMarkerCoordinateRef.current = locationToFreeze;
    lastValidLocationRef.current = locationToFreeze;

    // ENHANCED: Lock in the global scan lock for absolute stability
    globalScanLock.lock(locationToFreeze);

    // ========================================================================
    // 🚨 STEP 3: ACTIVATE BLANKING WINDOW - Completely unmount marker
    // ========================================================================
    // This prevents ANY possibility of (0,0) rendering during state transition
    setIsScanTransitionLocked(true);
    setIsCameraLocked(true);

    // Clear any previous timeout
    if (scanTransitionTimeoutRef.current) {
      clearTimeout(scanTransitionTimeoutRef.current);
    }

    // ========================================================================
    // 🚨 STEP 4: DELAYED SCAN EXECUTION - After blanking window
    // ========================================================================
    const BLANKING_WINDOW_MS = 300;

    scanTransitionTimeoutRef.current = setTimeout(() => {
      // Set frozen location state
      setFrozenScanLocation({
        latitude: locationToFreeze!.latitude,
        longitude: locationToFreeze!.longitude,
        accuracy: locationToFreeze!.accuracy,
      } as typeof location);

      // Trigger the actual scan
      const locationContext = {
        latitude: locationToFreeze!.latitude,
        longitude: locationToFreeze!.longitude,
      };
      scanForMissions(locationContext);

      // Release blanking lock AFTER scan has started (marker will use frozen location)
      // Use another small delay to ensure state has propagated
      setTimeout(() => {
        setIsScanTransitionLocked(false);
      }, 100);

    }, BLANKING_WINDOW_MS);

  }, [scanForMissions, location, showLocationDeniedOverlay]);

  // STABILITY FIX v6: handleSelectMission now uses refs for volatile deps
  // (location, steps). This prevents callback identity changes on every GPS
  // tick or step count update, which previously caused the carousel outer memo
  // to allow unnecessary re-renders → "Maximum update depth exceeded" on rapid swipes.
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

  const handleSelectMission = useCallback((mission: Mission) => {
    // ========================================================================
    // 🎬 PREMIUM MISSION ACCEPTANCE FLOW
    // ========================================================================
    // Phase 1: Mark mission as accepted (triggers carousel slide-down)
    // Phase 2: Wait for carousel animation to complete
    // Phase 3: Reveal route with premium animation
    // Phase 4: Frame route on map
    // ========================================================================

    setIsMissionAccepted(true);

    // 🎛️ CAMERA COORDINATION: Claim routeFrame ownership during the entire
    // acceptance sequence (carousel slide-down + route reveal). This prevents
    // the newly-enabled heading follow (missionState transitions to 'active'
    // during this window) from competing with the route framing animation.
    cameraOwnerRef.current = 'routeFrame';
    routeAnimationTimestampRef.current = Date.now();

    // Phase 2: Wait for carousel slide-down animation (600ms)
    setTimeout(() => {
      // Clear any pending scan transition timeout
      if (scanTransitionTimeoutRef.current) {
        clearTimeout(scanTransitionTimeoutRef.current);
        scanTransitionTimeoutRef.current = null;
      }

      // ENHANCED: Unlock global scan and carousel locks
      globalScanLock.unlock();
      globalCarouselLock.unlock();

      setFrozenScanLocation(null);
      setFocusedMissionPreview(null);
      setIsComputingPreview(false);
      setIsCameraLocked(false);
      setIsScanTransitionLocked(false);

      // Pass current location for goal coordinate calculation
      // STABILITY FIX v6: Use refs for volatile values to keep callback identity stable
      const currentLocation = locationRef.current;
      const currentSteps = stepsRef.current;
      if (currentLocation) {
        selectMission(mission, currentSteps, {
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
        });
      }

      // Phase 3: Reveal route with fade-in animation (after 100ms)
      setTimeout(() => {
        setShowRouteWithReveal(true);
      }, 100);
    }, 600);
  // STABILITY FIX v6: Only stable deps – location & steps accessed via refs
  }, [selectMission]);

  // Frame route on map when mission becomes active (after acceptance)
  // Uses smart viewport framing to position route above the ActiveMissionPanel
  // ========================================================================
  // 🛡️ ANTI-POP FIX: This effect is now a ONE-SHOT per mission.
  // PREVIOUSLY: location?.latitude/longitude were in the dependency array,
  // causing this effect to re-fire on EVERY GPS update (~1-5 seconds).
  // Since showRouteWithReveal stays true for the entire active mission,
  // every GPS tick would: zoom OUT to route overview → wait 2.5s → zoom IN
  // to street level, creating the persistent "popping" artifact.
  // NOW: Uses hasFramedRouteRef guard + locationRef for the latest position.
  // The effect fires only when activeMission?.id or showRouteWithReveal
  // changes, and executes exactly ONCE per mission acceptance.
  // ========================================================================
  useEffect(() => {
    // ANTI-POP GUARD: Skip if we've already framed this mission's route
    if (hasFramedRouteRef.current) return;

    if (activeMission && showRouteWithReveal && locationRef.current && activeMission.goalCoordinate) {
      // Mark as framed IMMEDIATELY to prevent re-entry from concurrent updates
      hasFramedRouteRef.current = true;

      // Wait a bit for route to be fully revealed
      const frameTimer = setTimeout(() => {
        try {
          // Capture location at execution time via ref (not stale closure)
          const currentLocation = locationRef.current;
          if (!currentLocation) return;

          // Smart Centering: Frame route in visible area above ActiveMissionPanel
          const { bottomRatio: ACTIVE_PANEL_BOTTOM_RATIO, topRatio: NAV_HUD_TOP_RATIO } = getViewportRatios('activeMission');

          // Use the route path if available, otherwise user + destination
          const routePoints = activeMission.streetPath && activeMission.streetPath.length >= 2
            ? activeMission.streetPath
            : [
                { latitude: currentLocation.latitude, longitude: currentLocation.longitude },
                { latitude: activeMission.goalCoordinate.latitude, longitude: activeMission.goalCoordinate.longitude },
              ];

          const region = calculateRegionForRoute(
            routePoints,
            ACTIVE_PANEL_BOTTOM_RATIO,
            2.0,
            NAV_HUD_TOP_RATIO,
          );

          if (isRegionValid(region)) {
            // 🎛️ CAMERA COORDINATION: Claim routeFrame ownership to suppress
            // follow mode during the entire cinematic acceptance sequence.
            // This prevents the newly-enabled heading follow (missionState
            // just became 'active') from competing with the route overview.
            cameraOwnerRef.current = 'routeFrame';
            routeAnimationTimestampRef.current = Date.now();

            // Phase 1: Show full route overview (centered in visible gap)
            // Use safeAnimateToRegion instead of direct mapRef call for
            // coordinated animation that respects the validation pipeline.
            safeAnimateToRegion(region, 1200);

            // MAGNETIC GLIDE HAPTIC: Mechanical clicks during zoom-out transition
            if (!isWeb) {
              try {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}), 250);
                setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}), 600);
                setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}), 900);
              } catch { /* haptics unavailable */ }
            }

            // Phase 2: After overview, zoom into street level for navigation
            setTimeout(() => {
              // Re-read location from ref for the most current position
              const loc = locationRef.current;
              if (loc && mapRef.current) {
                // Refresh the route-animation timestamp so the cooldown
                // window extends to cover this second phase animation.
                routeAnimationTimestampRef.current = Date.now();
                safeAnimateToRegion(
                  {
                    latitude: loc.latitude,
                    longitude: loc.longitude,
                    latitudeDelta: LATITUDE_DELTA,
                    longitudeDelta: LONGITUDE_DELTA,
                  },
                  1200 // Cinematic 1.2s zoom in
                );
                // MAGNETIC GLIDE HAPTIC: Mechanical clicks during zoom-in transition
                if (!isWeb) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  try {
                    setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}), 200);
                    setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}), 500);
                    setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}), 800);
                  } catch { /* haptics unavailable */ }
                }

                // Phase 3: Release camera ownership and clear showRouteWithReveal
                // after street-level zoom settles, allowing follow mode to take over.
                setTimeout(() => {
                  if (cameraOwnerRef.current === 'routeFrame') {
                    cameraOwnerRef.current = 'none';
                  }
                  // ANTI-POP: Clear the reveal flag now that framing is complete.
                  // Belt-and-suspenders protection alongside hasFramedRouteRef.
                  setShowRouteWithReveal(false);
                }, 1400); // 1200ms animation + 200ms buffer
              } else {
                // No location / map ref — release ownership immediately
                if (cameraOwnerRef.current === 'routeFrame') {
                  cameraOwnerRef.current = 'none';
                }
                setShowRouteWithReveal(false);
              }
            }, 2500); // Wait for overview to settle
          }
        } catch (error) {
          console.error('Failed to frame route:', error);
        }
      }, 300);

      return () => clearTimeout(frameTimer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMission?.id, showRouteWithReveal]);

  const handleCompleteMission = useCallback(() => {
    if (!activeMission) return;

    // ========================================================================
    // 🛡️ INSTANT UI TRANSITION — JS thread must return to React immediately
    // ========================================================================
    // ROOT CAUSE FIX: The previous implementation was a single giant async
    // waterfall that blocked the JS thread for 10-30+ seconds with sequential
    // awaits on network calls, AI generation, native Haptics bridge calls,
    // and database writes — all AFTER the button tap. Under device load
    // (memory pressure, low battery, background processes), this caused an
    // ANR (Application Not Responding) that iOS interpreted as a frozen app,
    // killing the process and forcing a full reload ("redirect" behavior).
    //
    // THE FIX: This handler is now SYNCHRONOUS. It performs only instant
    // state transitions (camera, tracking flags) and fires completeMission()
    // without awaiting it. All heavy work (vault saves, AI, cloud sync,
    // quest logging, progression recording) runs in background promises
    // that never block the JS thread. The UI responds instantly to the tap.
    // ========================================================================
    try {
      isTearingDownRef.current = true;

      // 🎉 Haptic celebration — fire-and-forget (never await native bridge)
      if (!isWeb) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }

      // Step 1: Stop heading follow — prevents camera calls during transition
      setIsFollowMode(false);
      setIsUserManuallyRotated(false);
      userManuallyRotatedRef.current = false;

      // Step 2: Release camera ownership — prevents GMSMapView thrashing
      cameraOwnerRef.current = 'none';

      // Step 3: Cinematic zoom out — fire-and-forget (no await, no RAF gate)
      // The previous RAF await could hang 500ms+ under memory pressure.
      // Camera animation is purely visual and doesn't affect data integrity.
      if (location && mapRef.current && !isWeb) {
        // Haptic "Magnetic Glide" — fire-and-forget via setTimeout
        try {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}), 200);
          setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}), 500);
          setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}), 800);
        } catch { /* haptics unavailable */ }

        safeAnimateToRegion(
          {
            latitude: location.latitude,
            longitude: location.longitude,
            latitudeDelta: IDLE_LATITUDE_DELTA,
            longitudeDelta: IDLE_LONGITUDE_DELTA,
          },
          1200
        );
      }

      // Step 4: Complete mission — FIRE AND FORGET
      // completeMission() internally calls ensureUICompleted() after Vault 1
      // (local AsyncStorage save), which sets isCompleted=true and triggers
      // the TacticalDebriefPanel render. The remaining phases (AI reward,
      // cloud save, post-save ops) continue in the background without
      // blocking this handler or the JS thread.
      // Snapshot values we need for background operations BEFORE calling
      // completeMission (which may mutate activeMission state).
      const missionSnapshot = {
        id: activeMission.id,
        title: activeMission.title,
        description: activeMission.description,
        vibe: activeMission.vibe,
        stepTarget: activeMission.stepTarget,
        currentSteps: activeMission.currentSteps,
        rewardText: activeMission.rewardText,
        startedAt: activeMission.startedAt,
        routeCoordinates: activeMission.routeCoordinates,
      };

      completeMission();

      // 🔧 VAULT SEALED HAPTIC: Fire-and-forget via setTimeout (never await)
      // Sequential awaits on Haptics.impactAsync blocked JS thread 400-600ms.
      if (!isWeb) {
        setTimeout(() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
          setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}), 80);
          setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}), 160);
        }, 2000); // Delayed to fire after vault save completes (~1-2s)
      }

      // Allow tracking writes again after state has settled
      setTimeout(() => { isTearingDownRef.current = false; }, 500);

      // ====================================================================
      // BACKGROUND POST-SAVE OPERATIONS — Truly fire-and-forget
      // ====================================================================
      // These run in a detached async IIFE so they NEVER block the handler
      // or the JS thread. Each operation has its own try/catch. If ANY fail,
      // the mission is ALREADY saved (Vault 1) and the user sees the debrief.
      (async () => {
        // Small delay to let the UI transition settle (TacticalDebriefPanel
        // mount + stamp animation) before we start background network I/O.
        await new Promise(resolve => setTimeout(resolve, 1500));

        // Log final quest segment and mark as completed in quest_logs
        try {
          await logQuestSegment({
            userId: '',
            questId: missionSnapshot.id,
            segmentNumber: questSegmentRef.current + 1,
            stepsInSegment: missionSnapshot.currentSteps - lastLoggedStepsRef.current,
            distanceInSegment: 0,
            xpEarnedInSegment: 0,
            latitude: location?.latitude,
            longitude: location?.longitude,
            status: 'completed',
            metadata: { final: true },
          });
          await completeQuestLog(missionSnapshot.id);

          questSegmentRef.current = 0;
          lastLoggedStepsRef.current = 0;
        } catch (err) {
          console.warn('⚠️ Quest log completion failed (non-critical):', err);
        }

        // Record quest to progression system if user is logged in
        if (profile && missionSnapshot.routeCoordinates.length > 0) {
          try {
            const completedMission = {
              id: missionSnapshot.id,
              title: missionSnapshot.title,
              description: missionSnapshot.description,
              vibe: missionSnapshot.vibe,
              stepTarget: missionSnapshot.stepTarget,
              stepsCompleted: missionSnapshot.currentSteps,
              rewardText: missionSnapshot.rewardText || '',
              completedAt: new Date().toISOString(),
              durationMinutes: Math.round((Date.now() - missionSnapshot.startedAt.getTime()) / 60000),
            };

            const levelUpResult = await recordQuest(
              completedMission,
              missionSnapshot.routeCoordinates,
              missionSnapshot.description // Mission briefing
            );

            // Show level-up overlay if player leveled up
            if (levelUpResult) {
              setLevelUpData(levelUpResult);
            }

            // Send heartbeat after quest completion
            sendHeartbeat(pedometerSteps, pedometerSteps * 0.000762).catch(() => { /* non-critical */ });
            refreshBackbone();
          } catch (error) {
            console.error('❌ Failed to record quest (non-critical):', error);
          }
        }
      })().catch(err => {
        console.warn('⚠️ Background post-save operations failed:', err);
      });

    } catch (criticalError) {
      // ====================================================================
      // LAST-RESORT SAFETY NET: If the synchronous setup crashes, force the
      // mission state to 'completed' so the user isn't stuck on DiscoveryCard.
      // ====================================================================
      console.error('🚨 CRITICAL: handleCompleteMission crashed:', criticalError instanceof Error ? (criticalError as Error).message : String(criticalError));
      try {
        isTearingDownRef.current = false;
        completeMission();
      } catch { /* completeMission has its own safety net */ }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completeMission, activeMission, profile, recordQuest]);

  const handleDismissCompletion = useCallback(() => {
    cancelMission(); // Reset to idle state
  }, [cancelMission]);

  // ========================================================================
  // 🎭 OPACITY KILL SWITCH - High-Speed Flicker Masking
  // ========================================================================
  /**
   * Triggers a one-frame opacity mask to hide any sub-frame coordinate jumps.
   * This is the "nuclear option" for visual stability - it hides the map for
   * exactly 1 animation frame during critical transitions.
   *
   * USAGE: Call this at the START of a route transition if flicker is detected.
   */
  const triggerOpacityKillSwitch = useCallback(() => {
    // Clear any existing opacity timeout
    if (opacityTimeoutRef.current) {
      clearTimeout(opacityTimeoutRef.current);
      opacityTimeoutRef.current = null;
    }

    if (__DEV__) {
      console.log('🎭 OPACITY KILL SWITCH: Masking map for 1 frame');
    }

    // Hide map instantly
    setMapOpacity(0);

    // Wait for exactly 1 animation frame, then restore visibility
    requestAnimationFrame(() => {
      if (__DEV__) {
        console.log('🎭 OPACITY KILL SWITCH: Restoring map visibility');
      }
      setMapOpacity(1);
    });
  }, []);

  // Handle focused mission change in carousel - compute preview data
  // STABILITY FIX: Uses locationRef (not location state) so this callback
  // has a STABLE reference across GPS updates. The carousel effect will NOT
  // re-fire on every GPS tick, eliminating the "Maximum update depth" crash.
  //
  // MEMORY FIX v2:
  //  - Request ID guard: each call gets a unique ID. Before every state update
  //    we check that this ID is still current. If a newer swipe has started,
  //    the stale async closure discards its result entirely, preventing the
  //    staircase memory effect from multiple in-flight direction fetches.
  //  - Camera animation ONLY fires after swipe fully completes (momentum-end +
  //    settle delay). The existing `isCarouselSwipingRef` gate is respected;
  //    additionally we now clear `pendingMapAnimationRef` at the START of each
  //    new call so we never accumulate stacked camera transitions.
  const handleFocusedMissionChange = useCallback(
    async (mission: Mission, _index: number) => {
      // ═══════════════════════════════════════════════════════════════════════
      // 🔢 REQUEST ID – cancels every previous in-flight work for this slot.
      // ALL code paths that commit state MUST check this before acting.
      // ═══════════════════════════════════════════════════════════════════════
      const thisReqId = ++focusedMissionReqIdRef.current;

      const currentLocation = locationRef.current;
      if (!currentLocation) return;

      // ═══════════════════════════════════════════════════════════════════════
      // 🔒 LOCKDOWN: Track focused index for staggered restore
      // ═══════════════════════════════════════════════════════════════════════
      lockdownSettledIndexRef.current = _index;

      // ═══════════════════════════════════════════════════════════════════════
      // 🎭 OPACITY KILL SWITCH (optional, disabled by default)
      // ═══════════════════════════════════════════════════════════════════════
      if (ENABLE_OPACITY_KILL_SWITCH) {
        triggerOpacityKillSwitch();
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 🔒 LOCK USER COORDINATE: Snapshot before any async gap to prevent
      // the marker from teleporting if GPS updates during the fetch window.
      // ═══════════════════════════════════════════════════════════════════════
      let coordinateToLock: { latitude: number; longitude: number; accuracy: number | null } | null = null;

      if (carouselCoordinateLockRef.current && sanityIsValidStrict(carouselCoordinateLockRef.current)) {
        coordinateToLock = { ...carouselCoordinateLockRef.current };
      } else if (stickyMarkerCoordinateRef.current && sanityIsValidStrict(stickyMarkerCoordinateRef.current)) {
        coordinateToLock = { ...stickyMarkerCoordinateRef.current };
      } else if (lastValidLocationRef.current && sanityIsValidStrict(lastValidLocationRef.current)) {
        coordinateToLock = { ...lastValidLocationRef.current };
      } else if (currentLocation && sanityIsValidStrict(currentLocation)) {
        coordinateToLock = {
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
          accuracy: currentLocation.accuracy,
        };
      }

      if (!coordinateToLock) {
        if (__DEV__) console.error('🚫 PREVIEW: BLOCKED - No valid coordinate for mission preview');
        return;
      }

      stickyMarkerCoordinateRef.current = coordinateToLock;
      lastValidLocationRef.current = coordinateToLock;

      // ═══════════════════════════════════════════════════════════════════════
      // 📷 CAMERA CLEANUP: Hard-cancel EVERY pending animation from prior swipes.
      // Cancelling the RAF ID is critical — without it, an old requestAnimationFrame
      // callback can fire after this new request has reset cameraAnimationInProgressRef,
      // causing it to wrongly flip the flag and block the new swipe's camera move.
      // ═══════════════════════════════════════════════════════════════════════
      if (pendingRafIdRef.current !== null) {
        cancelAnimationFrame(pendingRafIdRef.current);
        pendingRafIdRef.current = null;
      }
      if (pendingCameraAnimationRef.current) {
        clearTimeout(pendingCameraAnimationRef.current);
        pendingCameraAnimationRef.current = null;
      }
      // v11.1: Cancel stacked camera release timers from prior swipes
      if (cameraOwnerReleaseTimerRef.current) {
        clearTimeout(cameraOwnerReleaseTimerRef.current);
        cameraOwnerReleaseTimerRef.current = null;
      }
      cameraAnimationInProgressRef.current = false;
      pendingMapAnimationRef.current = null;

      // ═══════════════════════════════════════════════════════════════════════
      // ⚡ SYNC PRE-WORK: Warm module cache + compute goal coordinate.
      // STABILITY FIX: Use cached import ref instead of `await import()`.
      // The await yield was creating an unnecessary async gap per swipe where
      // multiple closures stacked up before the reqId guard could fire.
      // ═══════════════════════════════════════════════════════════════════════
      const getWalkingDirections = await warmDirectionsImport();

      // Stale check after the import (now usually synchronous after first call)
      if (focusedMissionReqIdRef.current !== thisReqId) return;

      // Determine goal coordinate (pure synchronous arithmetic)
      let goalCoord: { latitude: number; longitude: number };

      if (mission.realPOI) {
        goalCoord = {
          latitude: mission.realPOI.latitude,
          longitude: mission.realPOI.longitude,
        };
      } else {
        const estimateDistance = (steps: number): number => {
          const AVERAGE_STRIDE_METERS = 0.762;
          return steps * AVERAGE_STRIDE_METERS;
        };

        const projectCoordinate = (
          lat: number,
          lon: number,
          distance: number,
          bearing: number
        ): { latitude: number; longitude: number } => {
          const R = 6371000;
          const angularDistance = distance / R;
          const lat1 = (lat * Math.PI) / 180;
          const lon1 = (lon * Math.PI) / 180;
          const bearingRad = (bearing * Math.PI) / 180;
          const lat2 = Math.asin(
            Math.sin(lat1) * Math.cos(angularDistance) +
              Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearingRad)
          );
          const lon2 =
            lon1 +
            Math.atan2(
              Math.sin(bearingRad) * Math.sin(angularDistance) * Math.cos(lat1),
              Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
            );
          return {
            latitude: (lat2 * 180) / Math.PI,
            longitude: (lon2 * 180) / Math.PI,
          };
        };

        const estimatedDistanceMeters = estimateDistance(mission.stepTarget);
        goalCoord = projectCoordinate(
          currentLocation.latitude,
          currentLocation.longitude,
          estimatedDistanceMeters,
          mission.targetBearing
        );
      }

      if (!isValidCoordinate(goalCoord) || !isInSafeZone(goalCoord)) {
        return;
      }

      // ═══════════════════════════════════════════════════════════════════════
      // ⚡ LRU CACHE FAST PATH (pre-simplified data)
      // ═══════════════════════════════════════════════════════════════════════
      // If this mission's path was previously fetched, serve it instantly from
      // the bounded LRU cache.  All cache entries are PRE-SIMPLIFIED via
      // simplifyPathAggressive (≤50 pts) at write time (both prefetch and
      // cache-miss paths), so this .slice() snapshot is always compact and
      // bounded – no raw high-resolution polylines ever enter React state.
      const cachedPath = pathCacheRef.current.get(mission.id);
      if (cachedPath && cachedPath.length >= 2) {
        if (__DEV__) {
          console.log(`⚡ PREVIEW: LRU Cache HIT for "${mission.id}" (${cachedPath.length} pts, pre-simplified) – instant serve, no network`);
        }
        // Final stale check before committing
        if (focusedMissionReqIdRef.current !== thisReqId) return;

        // SNAPSHOT: Create a shallow copy so React state is independent from the
        // LRU cache array. If the LRU later evicts this mission's entry and calls
        // arr.length = 0, the snapshot in React state is unaffected, preventing
        // the "compressed in corner" bug where an empty-but-truthy [] array
        // causes the stale previous-mission route to remain in the double buffer.
        const cachedPathSnapshot = cachedPath.slice();

        // v11.1 BATCH REDUCTION: 5 setState → 3 (focusedPreviewMissionId/Path removed)
        setIsCameraLocked(false);
        setIsComputingPreview(false);
        setFocusedMissionPreview({ mission, goalCoordinate: goalCoord, streetPath: cachedPathSnapshot });

        // 📍 COORDINATE TRACKING: Log route point count when mission is focused
        if (__DEV__) {
          console.log(`📍 [MAP CAMERA] Mission "${mission.title || mission.id}" focused (cache HIT) – route has ${cachedPath.length} coordinate points`);
        }

        // Camera animation for cached route – uses original cachedPath since this
        // is synchronous (LRU cannot zero between get() and calculateRegionForRoute())
        if (mapRef.current && !isWeb && isValidCoordinateFast(currentLocation) && isValidCoordinateFast(goalCoord)) {
          // 🎯 DYNAMIC MAP PADDING: Compute bottom ratio from the exact carousel
          // overlay height (card area + header/pagination + safe-area inset) so
          // the route is framed perfectly in the visible 'airspace' above the cards.
          const screenH = Dimensions.get('window').height;
          const carouselOverlayHeight = CAROUSEL_OVERLAY_BASE_HEIGHT + insetsBottomRef.current;
          const CAROUSEL_BOTTOM_RATIO = carouselOverlayHeight / screenH;
          const { topRatio: HEADER_TOP_RATIO } = getViewportRatios('carousel');
          const region = calculateRegionForRoute(
            cachedPath,
            CAROUSEL_BOTTOM_RATIO,
            2.2,
            HEADER_TOP_RATIO,
          );
          if (focusedMissionReqIdRef.current !== thisReqId) return;
          // ── "CALM CAMERA" SETTLE TIMER + LAST-WINS RAF (cache-hit path) ────
          // Problem: cache hits are instant, so rapid swipes A→B→C would fire
          // a camera animation for every card the user touches.  The result is
          // a frantic, stuttering camera that overwhelms the native map bridge.
          //
          // Fix: gate the RAF behind a 200ms settle timer.  Each new swipe
          // cancels the previous timer, so the camera ONLY moves once the user
          // has rested on a card for ≥200ms.  Combined with the carousel's own
          // 150ms Focus Thrash Guard (total ≥350ms stable window), this produces
          // a single, smooth camera glide to the mission route — never mid-swipe.
          if (pendingCameraAnimationRef.current) {
            clearTimeout(pendingCameraAnimationRef.current);
            pendingCameraAnimationRef.current = null;
          }
          if (pendingRafIdRef.current !== null) {
            cancelAnimationFrame(pendingRafIdRef.current);
            pendingRafIdRef.current = null;
          }
          const capturedReqId = thisReqId;
          pendingCameraAnimationRef.current = setTimeout(() => {
            pendingCameraAnimationRef.current = null;
            if (focusedMissionReqIdRef.current !== capturedReqId) return;
            pendingRafIdRef.current = requestAnimationFrame(() => {
              pendingRafIdRef.current = null;
              if (focusedMissionReqIdRef.current !== capturedReqId) return;
              // 🎛️ CAMERA COORDINATION: Claim ownership and stamp timestamp
              cameraOwnerRef.current = 'routePreview';
              routeAnimationTimestampRef.current = Date.now();
              safeAnimateToRegion(region, 500);
              // Release ownership after animation settles (tracked timer)
              if (cameraOwnerReleaseTimerRef.current) clearTimeout(cameraOwnerReleaseTimerRef.current);
              cameraOwnerReleaseTimerRef.current = setTimeout(() => {
                cameraOwnerReleaseTimerRef.current = null;
                if (cameraOwnerRef.current === 'routePreview') {
                  cameraOwnerRef.current = 'none';
                }
              }, 500 + 200);
            });
          }, 200); // 200ms settle: camera only moves when user pauses on a card
        }
        return; // ← DONE: served from cache, no network round-trip
      }

      // ═══════════════════════════════════════════════════════════════════════
      // ⏱️ FOCUS DWELL GUARD (cache miss path only)
      // ═══════════════════════════════════════════════════════════════════════
      // The carousel's own Focus Thrash Guard already added ~150ms of stability
      // before calling this handler.  We add a further 200ms here (total ~350ms
      // stable-focus window before any network work begins).
      //
      // CRITICAL: NO state updates happen before this await.  Rapid-fire swipes
      // through the carousel therefore produce:
      //   • Zero re-renders  (no setIsComputingPreview, no setIsCameraLocked)
      //   • Zero network calls (reqId check fails immediately after dwell)
      //   • Flat JS heap     (no coordinate arrays allocated or retained)
      //
      // This eliminates the staircase memory growth pattern entirely.
      const FOCUS_NETWORK_DWELL_MS = 200;
      await new Promise<void>(resolve => setTimeout(resolve, FOCUS_NETWORK_DWELL_MS));

      if (focusedMissionReqIdRef.current !== thisReqId) {
        if (__DEV__) {
          console.log(`⏱️ PREVIEW: Request ${thisReqId} abandoned during dwell – 0 network calls, 0 heap growth`);
        }
        return; // Clean exit – no state changes, no memory cost
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 🌐 GENUINE CACHE MISS: User has stably focused a new mission.
      // Only now set loading state and initiate the network request.
      // ═══════════════════════════════════════════════════════════════════════
      // Set computing state but keep old preview visible for seamless transition
      setIsComputingPreview(true);
      setIsCameraLocked(true);

      try {
        let streetPath: { latitude: number; longitude: number }[] | null = null;
        try {
          const directionsResult = await getWalkingDirections(
            { latitude: currentLocation.latitude, longitude: currentLocation.longitude },
            goalCoord
          );
          streetPath = (directionsResult.success && directionsResult.path) ? directionsResult.path : null;
        } catch (dirErr) {
          if (__DEV__) console.warn('🗺️ PREVIEW: Directions fetch failed, using straight line', dirErr);
        }

        // ════════════════════════════════════════════════════════════════════
        // 🔢 POST-FETCH STALE CHECK
        // ════════════════════════════════════════════════════════════════════
        // Primary memory guard: stale closures exit here without committing
        // coordinate arrays to state, preventing the heap staircase pattern.
        if (focusedMissionReqIdRef.current !== thisReqId) {
          if (__DEV__) console.log(`🚫 PREVIEW: Request ${thisReqId} stale after directions fetch – discarding`);
          // FIRST-SWIPE GUARD: This request called setIsComputingPreview(true) at
          // the start of the network fetch but is now stale. Reset the loading state
          // so the map doesn't get frozen in "computing" mode if this was the last
          // request to call setIsComputingPreview(true). The superseding request
          // will manage its own loading state correctly.
          setIsComputingPreview(false);
          setIsCameraLocked(false);
          return;
        }

        if (!streetPath || streetPath.length < 2) {
          streetPath = [
            { latitude: currentLocation.latitude, longitude: currentLocation.longitude },
            goalCoord,
          ];
        }

        // ════════════════════════════════════════════════════════════════════
        // 🛡️ MEMORY GUARD: Aggressively simplify BEFORE any cache/state write
        // ════════════════════════════════════════════════════════════════════
        // Raw Google Directions paths can contain 100-300+ coordinate points.
        // Storing unsimplified paths in the LRU cache or React state causes:
        //   1. Large .slice() snapshots on every cache-hit (allocation churn)
        //   2. High-resolution arrays entering React state → bridge pressure
        //   3. The "staircase" memory pattern during rapid carousel swiping
        // By simplifying ONCE here (RDP ε≈11m + hard cap at 50 pts), every
        // downstream consumer — LRU cache, React state, polyline renderer —
        // works with compact, low-pressure arrays from the start.
        const simplifiedStreetPath = simplifyPathAggressive(streetPath);
        if (__DEV__) {
          console.log(`📉 CACHE-MISS GUARD: Simplified ${streetPath.length} → ${simplifiedStreetPath.length} pts before commit`);
        }

        // ════════════════════════════════════════════════════════════════════
        // ✅ COMMIT STATE – only reaches here if still the latest request
        // ════════════════════════════════════════════════════════════════════
        setIsCameraLocked(false);
        setIsComputingPreview(false);

        // Store SIMPLIFIED path in LRU cache for instant retrieval on re-focus.
        // Dedup: only update cache entry when path data actually differs.
        // IMPORTANT: Cache stores the simplified reference. React state stores
        // a snapshot (.slice()) so LRU cache evictions cannot zero the arrays
        // that focusedMissionPreview.streetPath references via `.length = 0`.
        if (simplifiedStreetPath && simplifiedStreetPath.length >= 2) {
          const existingPath = pathCacheRef.current.get(mission.id);
          const pathUnchanged = existingPath &&
            existingPath.length === simplifiedStreetPath.length &&
            existingPath[0]?.latitude === simplifiedStreetPath[0]?.latitude &&
            existingPath[0]?.longitude === simplifiedStreetPath[0]?.longitude;

          if (!pathUnchanged) {
            pathCacheRef.current.set(mission.id, simplifiedStreetPath); // LRU keeps simplified reference
          }

          // Snapshot for React state – independent from the LRU cache entry
          const streetPathSnapshot = simplifiedStreetPath.slice();
          setFocusedMissionPreview({
            mission,
            goalCoordinate: goalCoord,
            streetPath: streetPathSnapshot,
          });
        } else {
          setFocusedMissionPreview({
            mission,
            goalCoordinate: goalCoord,
            streetPath: null,
          });
        }

        // ════════════════════════════════════════════════════════════════════
        // 🗺️ SMART ROUTE CENTERING
        // ════════════════════════════════════════════════════════════════════
        if (mapRef.current && !isWeb && isValidCoordinateFast(currentLocation) && isValidCoordinateFast(goalCoord)) {
          // 🎯 DYNAMIC MAP PADDING: Bottom ratio derived from actual rendered
          // carousel overlay height (base height + safe-area inset), ensuring
          // the route is framed in the visible 'airspace' above the card deck.
          const screenH = Dimensions.get('window').height;
          const carouselOverlayHeight = CAROUSEL_OVERLAY_BASE_HEIGHT + insetsBottomRef.current;
          const CAROUSEL_BOTTOM_RATIO = carouselOverlayHeight / screenH;
          const { topRatio: HEADER_TOP_RATIO } = getViewportRatios('carousel');

          // Use the already-simplified path for camera framing – avoids
          // keeping a reference to the raw high-resolution streetPath array.
          const routeForCamera = (simplifiedStreetPath && simplifiedStreetPath.length >= 2)
            ? simplifiedStreetPath
            : [
                { latitude: currentLocation.latitude, longitude: currentLocation.longitude },
                goalCoord,
              ];

          // 📍 COORDINATE TRACKING: Log route point count when mission is focused
          if (__DEV__) {
            console.log(`📍 [MAP CAMERA] Mission "${mission.title || mission.id}" focused (cache MISS) – route has ${routeForCamera.length} coordinate points (simplified)`);
          }

          const region = calculateRegionForRoute(
            routeForCamera,
            CAROUSEL_BOTTOM_RATIO,
            2.2,
            HEADER_TOP_RATIO,
          );

          // One final stale check before touching the map
          if (focusedMissionReqIdRef.current !== thisReqId) return;

          // ── SIMPLIFIED "LAST-WINS" RAF SCHEDULER (cache-miss path) ─────────
          // The previous multi-branch if/else with nested RAFs + timeouts created
          // hard-to-cancel race conditions on iOS when multiple fetches completed
          // in rapid succession. The new pattern is atomic: cancel everything,
          // schedule exactly one RAF, fire only if still the current request.
          if (pendingRafIdRef.current !== null) {
            cancelAnimationFrame(pendingRafIdRef.current);
            pendingRafIdRef.current = null;
          }
          if (pendingCameraAnimationRef.current) {
            clearTimeout(pendingCameraAnimationRef.current);
            pendingCameraAnimationRef.current = null;
          }
          const capturedReqId = thisReqId;
          pendingRafIdRef.current = requestAnimationFrame(() => {
            pendingRafIdRef.current = null;
            if (focusedMissionReqIdRef.current !== capturedReqId) return;
            // 🎛️ CAMERA COORDINATION: Claim ownership and stamp timestamp
            cameraOwnerRef.current = 'routePreview';
            routeAnimationTimestampRef.current = Date.now();
            safeAnimateToRegion(region, 750);
            // Release ownership after animation settles (tracked timer)
            if (cameraOwnerReleaseTimerRef.current) clearTimeout(cameraOwnerReleaseTimerRef.current);
            cameraOwnerReleaseTimerRef.current = setTimeout(() => {
              cameraOwnerReleaseTimerRef.current = null;
              if (cameraOwnerRef.current === 'routePreview') {
                cameraOwnerRef.current = 'none';
              }
            }, 750 + 200);
          });
        }
      } catch {
        // Stale check before error cleanup
        if (focusedMissionReqIdRef.current !== thisReqId) return;
        setFocusedMissionPreview(null);
        setIsComputingPreview(false);
        setIsCameraLocked(false);
      }
    },
    // STABILITY FIX: Only stable deps – refs used for volatile values (location, safeAnimateToRegion)
    [isWeb, isInSafeZone, safeAnimateToRegion, triggerOpacityKillSwitch, warmDirectionsImport]
  );

  const handleDismissMissions = useCallback(() => {
    // Clear any pending scan transition timeout
    if (scanTransitionTimeoutRef.current) {
      clearTimeout(scanTransitionTimeoutRef.current);
      scanTransitionTimeoutRef.current = null;
    }

    // ========================================================================
    // 🛑 CANCEL ALL IN-FLIGHT DIRECTION FETCHES
    // ========================================================================
    // Increment the request ID so all in-flight handleFocusedMissionChange
    // closures see a stale reqId and abandon their work (no state updates after
    // the carousel is dismissed). This prevents ghost updates from a previous
    // network request completing after the carousel has closed.
    focusedMissionReqIdRef.current = focusedMissionReqIdRef.current + 1000; // large increment to avoid collision

    setFrozenScanLocation(null);
    setFocusedMissionPreview(null);
    pathCacheRef.current.clear(); // Zero-out + evict all LRU cache entries
    setIsComputingPreview(false);
    setIsCameraLocked(false);
    setIsScanTransitionLocked(false); // Release blanking lock
    isCarouselSwipingRef.current = false; // REF first (synchronous)
    setIsCarouselSwiping(false); // Clear swipe state
    setIsMissionAccepted(false); // Reset acceptance state
    setShowRouteWithReveal(false); // Reset route reveal state
    // 🔒 TOTAL LOCKDOWN PROTOCOL: Force release on dismiss
    lockdownActionsRef.current.forceRelease();
    // 🎛️ CAMERA COORDINATION: Release any camera ownership on dismiss
    cameraOwnerRef.current = 'none';
    // STABILITY FIX: Use stable ref instead of displayLayer object to avoid
    // recreating this callback when displayLayer's internal state changes.
    displayLayerClearDestRef.current(); // Clear display layer
    dismissMissions();
  }, [dismissMissions]); // STABLE: Uses refs only (displayLayerClearDestRef) – never recreated on displayLayer change

  // ========================================================================
  // 🎯 CAROUSEL SWIPE HANDLERS: For Display Layer coordination
  // ========================================================================
  const handleCarouselSwipeStart = useCallback(() => {
    try {
    // ========================================================================
    // 🔒 VERIFY PRE-EMPTIVE LOCK: Should already be in place from carousel mount
    // ========================================================================
    // The pre-emptive lock effect should have already locked the coordinate
    // when the carousel appeared. Here we just verify it's still valid.

    if (!carouselCoordinateLockRef.current || !sanityIsValidStrict(carouselCoordinateLockRef.current)) {
      // Fallback: Lock wasn't set or became invalid - create one now
      if (__DEV__) console.warn('⚠️ CAROUSEL LOCK: Pre-emptive lock missing, creating emergency lock...');

      let coordinateToLock: { latitude: number; longitude: number; accuracy: number | null } | null = null;

      // Priority: stickyRef > lastValid > trusted cache > location
      if (stickyMarkerCoordinateRef.current && sanityIsValidStrict(stickyMarkerCoordinateRef.current)) {
        coordinateToLock = { ...stickyMarkerCoordinateRef.current };
      } else if (lastValidLocationRef.current && sanityIsValidStrict(lastValidLocationRef.current)) {
        coordinateToLock = { ...lastValidLocationRef.current };
      } else {
        const cachedLocation = getBestUserLocation();
        if (cachedLocation && sanityIsValidStrict(cachedLocation)) {
          coordinateToLock = {
            latitude: cachedLocation.latitude,
            longitude: cachedLocation.longitude,
            accuracy: null,
          };
        }
      }

      // ABORT SWIPE if no valid coordinate (should never happen with pre-emptive lock)
      if (!coordinateToLock) {
        console.error('🚫 CAROUSEL LOCK: CRITICAL FAILURE - No valid coordinate available!');
        return;
      }

      // Lock the coordinate SYNCHRONOUSLY
      carouselCoordinateLockRef.current = Object.freeze(coordinateToLock);
      globalCarouselLock.lock(coordinateToLock);
    } else {
      // Pre-emptive lock is valid
    }

    // ========================================================================
    // TRIGGER REACT STATE UPDATES
    // ========================================================================
    // Clear any pending swipe end timeout
    if (swipeEndTimeoutRef.current) {
      clearTimeout(swipeEndTimeoutRef.current);
      swipeEndTimeoutRef.current = null;
    }

    // Cancel any pending camera RAF + ownership release timer — prevents a
    // stale frame from a prior swipe firing mid-swipe.
    if (pendingRafIdRef.current !== null) {
      cancelAnimationFrame(pendingRafIdRef.current);
      pendingRafIdRef.current = null;
    }
    if (pendingCameraAnimationRef.current) {
      clearTimeout(pendingCameraAnimationRef.current);
      pendingCameraAnimationRef.current = null;
    }
    if (cameraOwnerReleaseTimerRef.current) {
      clearTimeout(cameraOwnerReleaseTimerRef.current);
      cameraOwnerReleaseTimerRef.current = null;
    }

    // ========================================================================
    // 🎛️ CAMERA COORDINATION: Claim ownership for route preview
    // ========================================================================
    // Immediately take camera ownership away from followUser to prevent
    // any in-flight or about-to-fire follow-mode animateCamera calls from
    // reaching the native GMSMapView while carousel camera is active.
    cameraOwnerRef.current = 'routePreview';
    routeAnimationTimestampRef.current = Date.now();

    // Immediately mark as swiping - this triggers Display Layer to freeze
    isCarouselSwipingRef.current = true; // REF first (synchronous)
    setIsCarouselSwiping(true);

    // ========================================================================
    // 🔒 TOTAL LOCKDOWN PROTOCOL: Engage "Quiet Bridge"
    // ========================================================================
    // Freeze map camera, hide markers, suppress route updates, and switch
    // MissionCard to Low-Power Mode — all in a single synchronous call.
    lockdownActionsRef.current.onSwipeBegin();

    // Snapshot current state in display layer
    // STABILITY FIX: Use stable ref instead of displayLayer object to avoid
    // recreating this callback on every displayLayer state change, which was
    // the root cause of the "Maximum update depth exceeded" crash on first swipe.
    displayLayerSnapshotRef.current();

    // Also immediately hide destination markers during swipe
    setDestinationMarkersMounted(false);
    } catch (e) {
      // FIRST-SWIPE GUARD: Any synchronous error inside swipe-start must not
      // propagate to the Reanimated runOnJS bridge — it would crash the app.
      // Ensure ref and state are at least partially consistent.
      isCarouselSwipingRef.current = true;
      if (__DEV__) console.warn('⚠️ handleCarouselSwipeStart error (recovered):', e);
    }
  }, []); // STABLE: Uses refs only (displayLayerSnapshotRef) – never recreated

  const handleCarouselSwipeEnd = useCallback(() => {
    // Swipe ended - keeping coordinate locked, clearing swipe state

    // Don't immediately clear swipe state - add a small debounce
    // to ensure all async operations have a chance to start
    if (swipeEndTimeoutRef.current) {
      clearTimeout(swipeEndTimeoutRef.current);
    }

    swipeEndTimeoutRef.current = setTimeout(() => {
      // ========================================================================
      // 🔓 CLEAR SWIPE STATE (but KEEP coordinate locked!)
      // ========================================================================
      // The pre-emptive lock will remain until carousel is dismissed
      // This prevents Null Island during rapid successive swipes
      isCarouselSwipingRef.current = false; // REF first (synchronous)
      setIsCarouselSwiping(false);

      // ========================================================================
      // 🔒 TOTAL LOCKDOWN PROTOCOL: Begin staggered restore
      // ========================================================================
      // Lockdown release is staggered: route+camera → markers → visuals.
      // The settled index is supplied by the carousel's onFocusedMissionChange
      // callback which fires after the dwell timer. Here we just signal settle.
      lockdownActionsRef.current.onSwipeSettle(lockdownSettledIndexRef.current);

      // ========================================================================
      // 🗺️ EXECUTE QUEUED MAP ANIMATION: Apply any pending map animation
      // ========================================================================
      // After swipe completes and state settles, execute the queued animation
      // This ensures smooth, glitch-free transitions between quest routes.
      // CAMERA COORDINATION FIX: Route through safeAnimateToRegion instead of
      // calling mapRef.current.animateToRegion directly. This ensures the
      // animation is validated and coordinated with follow mode.
      if (pendingMapAnimationRef.current && mapRef.current) {
        const { region, duration } = pendingMapAnimationRef.current;
        pendingMapAnimationRef.current = null; // Clear the queue

        // PARANOID: Check for (0,0) before any validation
        if (region.latitude === 0 || region.longitude === 0) {
          if (__DEV__) console.error('🚨 QUEUED ANIMATION: NULL ISLAND DETECTED - Aborting animation');
          // Release camera ownership since we're not animating
          cameraOwnerRef.current = 'none';
          return;
        }

        if (Math.abs(region.latitude) < 0.00001 && Math.abs(region.longitude) < 0.00001) {
          if (__DEV__) console.error('🚨 QUEUED ANIMATION: Near-zero coordinates detected - Aborting animation');
          cameraOwnerRef.current = 'none';
          return;
        }

        // 🎛️ CAMERA COORDINATION: Keep routePreview ownership during the
        // queued animation so follow mode stays suppressed throughout.
        cameraOwnerRef.current = 'routePreview';
        routeAnimationTimestampRef.current = Date.now();

        // Use safeAnimateToRegion to route through the validated animation
        // path instead of calling mapRef.current.animateToRegion directly.
        // This prevents the race where a direct native call competes with
        // a follow-mode animateCamera call in the same animation frame.
        safeAnimateToRegion(region, duration);

        // Release camera ownership after the animation has time to settle.
        // The ROUTE_ANIMATION_COOLDOWN_MS provides an additional buffer even
        // after ownership is released, preventing immediate follow-mode takeover.
        // STABILITY FIX: Track this timer in cameraOwnerReleaseTimerRef so it
        // can be cancelled on unmount / next swipe. The previous untracked
        // setTimeout accumulated one leaked timer per swipe during rapid swiping.
        if (cameraOwnerReleaseTimerRef.current) clearTimeout(cameraOwnerReleaseTimerRef.current);
        cameraOwnerReleaseTimerRef.current = setTimeout(() => {
          cameraOwnerReleaseTimerRef.current = null;
          if (cameraOwnerRef.current === 'routePreview') {
            cameraOwnerRef.current = 'none';
          }
        }, duration + 200);
      } else {
        // No queued animation — release camera ownership
        // KEEP routePreview ownership briefly so the cooldown window from
        // routeAnimationTimestampRef prevents follow-mode from immediately
        // thrashing the camera. The cooldown timer handles the handover.
        if (cameraOwnerRef.current === 'routePreview') {
          cameraOwnerRef.current = 'none';
        }
      }
    }, 300); // Increased debounce for smoother transitions
  }, [safeAnimateToRegion]);

  // Track street path for active mission (minimal logging)
  const streetPathLength = activeMission?.streetPath?.length;
  const missionTitle = activeMission?.title;
  const hasStreetPath = !!activeMission?.streetPath;
  useEffect(() => {
    if (activeMission && __DEV__) {
      // Only log in development
      if (hasStreetPath) {
        console.log(`Street path: ${streetPathLength} points for ${missionTitle}`);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streetPathLength, missionTitle, hasStreetPath]);

  // Cleanup on unmount
  useEffect(() => {
    // Capture ref values inside effect body so they're available at cleanup time
    // (React lint rule: refs may change before cleanup runs)
    const capturedPathCache = pathCacheRef.current;
    return () => {
      // Cleanup camera animation RAF + timer + ownership release
      if (pendingRafIdRef.current !== null) {
        cancelAnimationFrame(pendingRafIdRef.current);
        pendingRafIdRef.current = null;
      }
      if (pendingCameraAnimationRef.current) {
        clearTimeout(pendingCameraAnimationRef.current);
        pendingCameraAnimationRef.current = null;
      }
      if (cameraOwnerReleaseTimerRef.current) {
        clearTimeout(cameraOwnerReleaseTimerRef.current);
        cameraOwnerReleaseTimerRef.current = null;
      }
      // Cleanup scan transition timer
      if (scanTransitionTimeoutRef.current) {
        clearTimeout(scanTransitionTimeoutRef.current);
        scanTransitionTimeoutRef.current = null;
      }
      // Cleanup swipe end timer
      if (swipeEndTimeoutRef.current) {
        clearTimeout(swipeEndTimeoutRef.current);
        swipeEndTimeoutRef.current = null;
      }
      // Cleanup swipe lock safety timer
      if (swipeLockSafetyRef.current) {
        clearTimeout(swipeLockSafetyRef.current);
        swipeLockSafetyRef.current = null;
      }
      // Cleanup focus objective cinematic timers
      focusObjectiveTimersRef.current.forEach(clearTimeout);
      focusObjectiveTimersRef.current = [];
      // Cleanup settling timeout
      if (settlingTimeoutRef.current) {
        clearTimeout(settlingTimeoutRef.current);
        settlingTimeoutRef.current = null;
      }
      // Cleanup opacity timeout
      if (opacityTimeoutRef.current) {
        clearTimeout(opacityTimeoutRef.current);
        opacityTimeoutRef.current = null;
      }
      // Zero-out LRU path cache to release all coordinate memory
      capturedPathCache.clear();
      // Cancel stale prefetch requests
      prefetchRequestIdRef.current++;
      // Cancel stale focused mission requests
      focusedMissionReqIdRef.current += 1000;
    };
  }, []);

  // v11.1: memoizedCarouselUserLocation no longer needed (userLocation prop
  // removed from carousel). Hook kept as no-op to preserve hook call order.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const _unusedCarouselUserLocation = useMemo(() => null, []);

  // SILENT LEDGER: Skip OperativeProfileSetup on first launch
  // Profile setup is now deferred to the "Ledger Authorization" flow
  // triggered from the Journal page after sign-up

  // Show loading while checking permissions or initializing
  if (isChecking || isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar style={isAfterdark ? "light" : "dark"} />
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.loadingText}>
          {isChecking ? 'Checking Permissions...' : 'Initializing Explorer...'}
        </Text>
        <Text style={styles.loadingSubtext}>
          {isChecking ? 'Verifying access' : 'Acquiring location and sensors'}
        </Text>
      </View>
    );
  }

  // isScanning, isSelecting, isActive, isCompleted are now declared earlier (after useMission hook)
  const showScanButton = missionState === 'idle' || missionState === 'scanning';

  // GPS CONFIDENCE CHECK: Determine if GPS is ready for scanning
  // This prevents freezing an uninitialized (0,0) coordinate as the scan origin
  const hasHighConfidenceGPS = (() => {
    // Must have location data
    if (!location) return false;

    // Validate coordinate is not (0,0) or near-zero
    if (!isValidCoordinate(location)) return false;

    // Extra epsilon check for near-zero coordinates
    const EPSILON = 0.00001;
    if (Math.abs(location.latitude) < EPSILON && Math.abs(location.longitude) < EPSILON) {
      return false;
    }

    // Check accuracy if available (should be < 50m for high confidence)
    // If accuracy is not available, accept the location (some platforms don't provide accuracy)
    if (location.accuracy && location.accuracy > 50) {
      return false;
    }

    return true;
  })();

  // Determine if scan button should be disabled
  const isScanButtonDisabled = !hasHighConfidenceGPS && !showLocationDeniedOverlay;

  return (
    <Pressable style={{ flex: 1 }} onPress={handleScreenPress}>
      <View style={styles.container}>
        <StatusBar style={isAfterdark ? "light" : "dark"} />

        {/* Tracking Bar - Premium Journal-style stats panel (always visible) */}
        <UnifiedTacticalCommandPanel
          steps={steps}
          isStepsAvailable={isStepsAvailable}
          batteryLevel={batteryLevel}
          isBatteryAvailable={isBatteryAvailable}
          distance={healthDistance}
          isTracking={passiveXP.isTracking}
          isMoving={isMoving}
          cloudLevel={cloudStats?.level}
          cloudXPProgress={cloudStats ? undefined : undefined}
          isSyncing={isStatsSyncing || syncState.isSyncing}
          healthAuthorized={healthAuthorized}
        />

        {/* Recon Summary Overlay - Activity Summary with full metrics */}
        {passiveXP.showReconSummary && passiveXP.reconData ? (
          <ReconSummaryOverlay
            visible={passiveXP.showReconSummary}
            stepsWhileAway={passiveXP.reconData.stepsWhileAway}
            distanceWhileAway={passiveXP.reconData.distanceWhileAway}
            caloriesWhileAway={passiveXP.reconData.caloriesWhileAway}
            xpEarned={passiveXP.reconData.xpEarned}
            timeAway={passiveXP.reconData.sessionDuration}
            didLevelUp={passiveXP.didLevelUp}
            oldLevel={passiveXP.oldLevel}
            newLevel={passiveXP.newLevel}
            onComplete={passiveXP.dismissReconSummary}
          />
        ) : null}

        {levelUpData ? (
          <LevelUpOverlay
            levelUpData={levelUpData}
            onDismiss={() => setLevelUpData(null)}
          />
        ) : null}

        {unfinishedQuest && showUnfinishedOverlay ? (
          <UnfinishedReconOverlay
            quest={unfinishedQuest}
            onResume={handleUnfinishedResume}
            onDismiss={handleUnfinishedDismiss}
            visible={showUnfinishedOverlay}
          />
        ) : null}

      {/* Map View - Native only, wrapped in ErrorBoundary + Animated.View for fade-in */}
      {!isWeb ? (
        <MapErrorBoundary>
        <Animated.View style={[styles.map, { opacity: mapFadeAnim }]}>
        <MapView
          ref={mapRef}
          style={styles.mapInner}
          provider={PROVIDER_GOOGLE}
          customMapStyle={activeMapStyle}
          initialRegion={
            (() => {
              // ========================================================================
              // 🗺️ MASTER INITIAL REGION FIREWALL: Rock-solid startup with zero (0,0) risk
              // ========================================================================
              // Priority: stickyPosition > location > trusted cache > Vancouver premium fallback
              // All coordinates validated through master firewall before use
              const VANCOUVER_FALLBACK = { latitude: 49.2827, longitude: -123.1207 };

              // Try multiple sources in priority order
              let initialCoord = stickyPosition || location || null;

              // ENHANCED: If primary sources failed, try trusted cache
              if (!initialCoord || !isValidCoordinate(initialCoord)) {
                const cachedLocation = getBestUserLocation();
                if (cachedLocation && isValidCoordinate(cachedLocation)) {
                  // Using trusted coordinate cache for initial region
                  // Convert SanityCoordinate to expected type
                  initialCoord = {
                    latitude: cachedLocation.latitude,
                    longitude: cachedLocation.longitude,
                    accuracy: null,
                  };
                }
              }

              // Validate the coordinate - if invalid, use premium fallback
              let finalCoord: { latitude: number; longitude: number };
              if (!initialCoord || !isValidCoordinate(initialCoord)) {
                // Using Vancouver premium fallback (all sources invalid)
                finalCoord = VANCOUVER_FALLBACK;
              } else {
                // PARANOID: Additional (0,0) check even after validation
                if (initialCoord.latitude === 0 || initialCoord.longitude === 0) {
                  console.error('🚨 INITIAL REGION: NULL ISLAND DETECTED - Using fallback');
                  finalCoord = VANCOUVER_FALLBACK;
                } else if (Math.abs(initialCoord.latitude) < 0.00001 && Math.abs(initialCoord.longitude) < 0.00001) {
                  console.error('🚨 INITIAL REGION: Near-zero coordinates detected - Using fallback');
                  finalCoord = VANCOUVER_FALLBACK;
                } else {
                  // Using validated coordinate for initial region
                  finalCoord = { latitude: initialCoord.latitude, longitude: initialCoord.longitude };
                }
              }

              const region = {
                latitude: finalCoord.latitude,
                longitude: finalCoord.longitude,
                latitudeDelta: IDLE_LATITUDE_DELTA,
                longitudeDelta: IDLE_LONGITUDE_DELTA,
              };

              // MASTER VALIDATOR: Final safety check before map initialization
              const validatedRegion = validateRegion(region, PREMIUM_FALLBACK_REGION, true);

              // PARANOID: One last (0,0) check after all validation
              if (validatedRegion.latitude === 0 || validatedRegion.longitude === 0) {
                console.error('🚨🚨🚨 CRITICAL: Validated region contains (0,0) - FORCING FALLBACK');
                return PREMIUM_FALLBACK_REGION;
              }

              return validatedRegion;
            })()
          }
          showsUserLocation={false}
          showsMyLocationButton={false}
          showsCompass={false}
          showsScale={true}
          scrollEnabled={!isSelecting}
          zoomEnabled={!isSelecting && !trackingState.isZoomLocked}
          // ANTI-POP FIX: Disable native rotation/pitch gestures during
          // follow-heading mode. When programmatic animateCamera calls are
          // actively controlling heading + pitch, native touch gestures
          // (two-finger rotate, two-finger tilt) create conflicting camera
          // targets that the GMSMapView tries to reconcile — causing visible
          // "popping" and jitter. The user's manual pan gesture is still
          // detected via onPanDrag to show the recenter button.
          rotateEnabled={!isSelecting && !(isFollowMode && trackingState.compassMode === 'follow-heading')}
          pitchEnabled={!isSelecting && !(isFollowMode && trackingState.compassMode === 'follow-heading')}
          userInterfaceStyle={isAfterdark ? "dark" : "light"}
          onPanDrag={() => {
            // Detect manual map interaction during heading-follow mode
            // When user manually pans/rotates, show the RecenterButton
            if (isActive && isFollowMode && trackingState.compassMode === 'follow-heading') {
              if (!userManuallyRotatedRef.current) {
                userManuallyRotatedRef.current = true;
                setIsUserManuallyRotated(true);
              }
            }
          }}
          onRegionChangeComplete={(region: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number }) => {
            // Track current map viewport for tactical edge indicators
            // ENHANCED: Reject near-zero coordinates (Null Island prevention)
            const EPSILON = 0.0001;
            if (region &&
                region.latitude !== 0 && region.longitude !== 0 &&
                (Math.abs(region.latitude) > EPSILON || Math.abs(region.longitude) > EPSILON) &&
                Math.abs(region.latitude) <= 90 && Math.abs(region.longitude) <= 180 &&
                Number.isFinite(region.latitude) && Number.isFinite(region.longitude)) {
              setCurrentMapRegion(region);
              // Also update lastValidRegion ref
              lastValidRegionRef.current = region;

              // Detect off-center: compare map center to user location
              if (location && isValidCoordinate(location)) {
                const R = 6371e3;
                const φ1 = (region.latitude * Math.PI) / 180;
                const φ2 = (location.latitude * Math.PI) / 180;
                const Δφ = ((location.latitude - region.latitude) * Math.PI) / 180;
                const Δλ = ((location.longitude - region.longitude) * Math.PI) / 180;
                const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
                const offsetDist = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
                trackingActions.setMapOffCenter(offsetDist > 100); // >100m = off-center
              }
            }
          }}
          onMapReady={() => {
            setIsMapReady(true);

            // ========================================================================
            // 🗺️ IMMEDIATE POSITION CORRECTION ON MAP READY
            // ========================================================================
            // As soon as the native map is ready, force-animate to a known-valid
            // position. This eliminates ANY Null Island flash because the map is
            // still invisible (opacity 0) at this point. We animate to the best
            // available coordinate and THEN fade the map in.
            if (!hasConfirmedMapPosition.current) {
              hasConfirmedMapPosition.current = true;

              // Find the best available coordinate
              const bestCoord = (() => {
                // Priority: stickyPosition > location > lastValidRef > fallback
                if (stickyPosition && isValidCoordinate(stickyPosition) &&
                    !isNearNullIsland(stickyPosition)) {
                  return { latitude: stickyPosition.latitude, longitude: stickyPosition.longitude };
                }
                if (location && isValidCoordinate(location) &&
                    !isNearNullIsland(location)) {
                  return { latitude: location.latitude, longitude: location.longitude };
                }
                if (lastValidLocationRef.current &&
                    !isNearNullIsland(lastValidLocationRef.current)) {
                  return {
                    latitude: lastValidLocationRef.current.latitude,
                    longitude: lastValidLocationRef.current.longitude,
                  };
                }
                // Absolute fallback: Vancouver
                return { latitude: 49.2827, longitude: -123.1207 };
              })();

              // Instant jump (0ms) to correct position while still invisible
              try {
                mapRef.current?.animateToRegion({
                  latitude: bestCoord.latitude,
                  longitude: bestCoord.longitude,
                  latitudeDelta: IDLE_LATITUDE_DELTA,
                  longitudeDelta: IDLE_LONGITUDE_DELTA,
                }, 0);
              } catch (e) {
                console.warn('Map position correction failed:', e);
              }

              // RELEASE POLISH: Only fade in immediately if we have a real GPS coordinate.
              // If we're still on fallback, keep map invisible — the full-screen
              // LocationSearchingOverlay covers it until GPS locks.
              const hasRealCoord = (
                (stickyPosition && isValidCoordinate(stickyPosition) && !isNearNullIsland(stickyPosition)) ||
                (location && isValidCoordinate(location) && !isNearNullIsland(location))
              );

              if (hasRealCoord) {
                // Real GPS available — fade in immediately
                hasMapFadedIn.current = true;
                setHasMapFadedInState(true);
                setTimeout(() => {
                  Animated.timing(mapFadeAnim, {
                    toValue: 1,
                    duration: 400,
                    useNativeDriver: true,
                  }).start();
                }, 100);
              }
              // If no real coord, map stays at opacity 0; the deferred effect
              // or fallback timer will fade it in once GPS arrives or after 3s.
            }
          }}
        >
          {/* ========================================================================
               ⚓ PERMANENT ANCHOR OVERLAY - Zero-Empty-Frame Guarantee
               ========================================================================
               This invisible overlay ensures the map ALWAYS has valid geometry,
               preventing any possibility of "Null Island" (0,0) jumps during
               route transitions. It is NEVER removed or hidden.
               ======================================================================== */}
          <MapAnchorOverlay
            userLocation={location ? { latitude: location.latitude, longitude: location.longitude } : null}
          />

          {/* User location marker - ALWAYS VISIBLE when we have valid GPS */}
          {/* v5 STABILITY FIX: Simplified gating to prevent marker disappearance.
               The user marker must NEVER vanish unless we truly have zero valid
               coordinates. Previous over-aggressive gates (blanking window,
               carousel unmount on lock miss) caused the marker to disappear
               during normal quest selection flows. */}
          {(() => {
            // Gate 1: Map must be ready
            if (!isMapReady) return null;
            // Location off: no "you are here" marker (the centre pin is shown instead)
            if (showLocationDeniedOverlay) return null;

            // ========================================================================
            // COORDINATE RESOLUTION: Priority fallback chain
            // ========================================================================
            // The user marker uses the best available coordinate and NEVER unmounts
            // due to transient state changes (scanning, swiping, computing).
            let safeUserCoord: { latitude: number; longitude: number } | null = null;

            // Priority 1: Carousel lock (frozen during swipe)
            if (carouselCoordinateLockRef.current && sanityIsValidStrict(carouselCoordinateLockRef.current)) {
              safeUserCoord = {
                latitude: carouselCoordinateLockRef.current.latitude,
                longitude: carouselCoordinateLockRef.current.longitude,
              };
            }

            // Priority 2: Sticky ref (most stable persisted coordinate)
            if (!safeUserCoord && stickyMarkerCoordinateRef.current && sanityIsValidStrict(stickyMarkerCoordinateRef.current)) {
              safeUserCoord = getAbsoluteSafeMarkerCoordinate(stickyMarkerCoordinateRef.current, null);
            }

            // Priority 3: Frozen scan location
            if (!safeUserCoord && frozenScanLocation && sanityIsValidStrict(frozenScanLocation)) {
              safeUserCoord = getAbsoluteSafeMarkerCoordinate(frozenScanLocation, null);
            }

            // Priority 4: Last valid location ref
            if (!safeUserCoord && lastValidLocationRef.current && sanityIsValidStrict(lastValidLocationRef.current)) {
              safeUserCoord = getAbsoluteSafeMarkerCoordinate(lastValidLocationRef.current, null);
            }

            // Priority 5: Live GPS (only when not in a transition state)
            if (!safeUserCoord && location && !isCarouselSwiping && !isComputingPreview) {
              safeUserCoord = getAbsoluteSafeMarkerCoordinate(location, null);
            }

            // FINAL NULL ISLAND CHECK - only essential gate remaining
            if (!safeUserCoord || isNearNullIsland(safeUserCoord)) {
              // If we have a last-rendered coord, keep the marker MOUNTED but
              // invisible — this prevents the animation from resetting when the
              // coordinate is temporarily unavailable during transitions.
              if (!lastRenderedUserCoordRef.current) return null;
              // Use last known position, fade out via isVisible=false
              const frozenCoord = lastRenderedUserCoordRef.current;
              return (
                <Marker
                  key="user-location-marker"
                  coordinate={frozenCoord}
                  anchor={{ x: 0.5, y: 0.5 }}
                  flat={true}
                  tracksViewChanges={false}
                >
                  <PremiumUserMarker
                    coordinate={frozenCoord}
                    heading={userHeading}
                    accuracy={location?.accuracy ?? undefined}
                    isVisible={false}
                  />
                </Marker>
              );
            }

            // Valid coordinate — store it for fallback use during transitions
            lastRenderedUserCoordRef.current = safeUserCoord;

            // Track first appearance
            if (!hasShownMarkerRef.current) {
              hasShownMarkerRef.current = true;
            }

            return (
              <MagneticGlideMarker
                key="user-location-marker-glide"
                targetCoordinate={safeUserCoord}
                glideEnabled={isActive}
                speed={location?.speed ?? 0}
                anchor={{ x: 0.5, y: 0.5 }}
                flat={true}
                tracksViewChanges={userMarkerTracksViewChanges}
              >
                <PremiumUserMarker
                  coordinate={safeUserCoord}
                  heading={userHeading}
                  accuracy={location?.accuracy ?? undefined}
                  isVisible={true}
                />
              </MagneticGlideMarker>
            );
          })()}

          {/* ========================================================================
               🎯 DYNAMIC ROUTE PREVIEW – Tactical Briefing Overlay
               ========================================================================
               Renders a multi-layer tactical gold route preview as the user swipes
               through quest cards in the carousel. The route appears immediately
               during browsing for "geographic intelligence at a glance".

               Layers:
               1. PreviewRouteOverlay: 4-layer gold glow + dashed tactical line
               2. TacticalStartMarker: Origin pin at user location
               3. PremiumDestinationMarker: Destination pin (rendered separately)

               Double-buffered route system maintains smooth transitions between
               different quest routes during swipe gestures.
               ======================================================================== */}
          {/* ════════════════════════════════════════════════════════════════
               🎯 SINGLE-SOURCE PREVIEW ROUTE — Total Lockdown Protocol
               ════════════════════════════════════════════════════════════════
               Renders a SINGLE polyline for the preview route. During lockdown
               (active swiping), the useSingleSourceRoute hook drops all updates,
               keeping the last committed route stable. No background buffer
               exists, eliminating 50% of native bridge polyline traffic.
               ════════════════════════════════════════════════════════════════ */}
          {isSelecting && isMapReady && previewPathRoute.activeRoute ? (
            <PreviewRouteOverlay
              coordinates={previewPathRoute.activeRoute.coordinates}
              isActive={true}
              keyPrefix="tactical-preview"
            />
          ) : null}

          {/* ════════════════════════════════════════════════════════════════
               📍 TACTICAL START MARKER — Marker Virtualization
               ════════════════════════════════════════════════════════════════
               Hidden during active swiping (lockdown areMarkersHidden=true).
               Fades in with Animated.View after the lockdown releases and the
               camera has settled. This prevents native Marker mount/unmount
               churn from competing with the scroll gesture for bridge time.
               ════════════════════════════════════════════════════════════════ */}
          {(() => {
            // Only show during carousel preview
            if (!isSelecting) return null;
            // 🔒 LOCKDOWN: Hide markers during active swiping
            if (lockdownState.areMarkersHidden) return null;

            // Get safe user coordinate for start marker
            const safeStartCoord = getAbsoluteSafeMarkerCoordinate(
              carouselCoordinateLockRef.current || stickyMarkerCoordinateRef.current,
              lastValidLocationRef.current || location
            );

            if (!safeStartCoord || isNearNullIsland(safeStartCoord)) return null;

            return (
              <Marker
                key="quest-start-marker"
                coordinate={safeStartCoord}
                anchor={{ x: 0.5, y: 0.5 }}
                flat={true}
                tracksViewChanges={false}
              >
                <Animated.View style={{ opacity: markerFadeAnim }}>
                  <TacticalStartMarker
                    coordinate={safeStartCoord}
                    isActive={true}
                  />
                </Animated.View>
              </Marker>
            );
          })()}

          {/* ========================================================================
               🎯 QUEST PATH - TRUE DOUBLE-BUFFER OVERLAY SWAP
               ========================================================================
               Renders BOTH background and active routes during transitions to ensure
               ZERO frames with empty map overlays. This applies when an active mission
               path is being updated or when switching between missions.
               ======================================================================== */}
          {activeMission && isMapReady && isQuestMarkersSettled ? (
            <>
              {questPathRoute.backgroundRoute ? (
                <OptimizedPolyline
                  key={questPathRoute.backgroundRoute.id}
                  coordinates={questPathRoute.backgroundRoute.coordinates}
                  strokeColor={questPathRoute.backgroundRoute.color}
                  strokeWidth={questPathRoute.backgroundRoute.width}
                  lineDashPattern={questPathRoute.backgroundRoute.dashPattern}
                  keyPrefix="quest-path-background"
                  zIndex={questPathRoute.backgroundRoute.zIndex}
                  aggressive={false}
                />
              ) : null}
              {questPathRoute.activeRoute ? (
                <OptimizedPolyline
                  key={questPathRoute.activeRoute.id}
                  coordinates={questPathRoute.activeRoute.coordinates}
                  strokeColor={questPathRoute.activeRoute.color}
                  strokeWidth={questPathRoute.activeRoute.width}
                  lineDashPattern={questPathRoute.activeRoute.dashPattern}
                  keyPrefix="quest-path-active"
                  zIndex={questPathRoute.activeRoute.zIndex}
                  aggressive={false}
                />
              ) : null}
            </>
          ) : null}

          {/* ========================================================================
               🎯 WALKED ROUTE — Visual polyline disabled
               ========================================================================
               Route coordinates are still logged to activeMission.routeCoordinates
               for post-mission summaries and cloud sync. The walked-path polyline
               has been removed from the live map; the user's current position is
               shown via the GPS dot (PremiumUserMarker) instead.
               ======================================================================== */}

          {/* ════════════════════════════════════════════════════════════════
               📍 PREVIEW DESTINATION MARKER — Marker Virtualization
               ════════════════════════════════════════════════════════════════
               Hidden during active swiping (lockdown). Fades in after swipe
               settles and camera has finished its transition. */}
          {(() => {
            // Basic state: must be selecting with a focused mission
            if (!isSelecting || !focusedMissionPreview) return null;
            if (!focusedMissionPreview.goalCoordinate) return null;
            // 🔒 LOCKDOWN: Hide markers during active swiping
            if (lockdownState.areMarkersHidden) return null;

            // Get safe coordinate
            const safePreviewCoord = getAbsoluteSafeMarkerCoordinate(
              focusedMissionPreview.goalCoordinate,
              null
            );

            if (!safePreviewCoord || isNearNullIsland(safePreviewCoord)) return null;

            return (
              <Marker
                key="quest-preview-marker"
                coordinate={safePreviewCoord}
                anchor={{ x: 0.5, y: 0.8 }}
                flat={false}
                tracksViewChanges={false}
              >
                <Animated.View style={{ opacity: markerFadeAnim }}>
                  <PremiumDestinationMarker
                    vibe={focusedMissionPreview.mission.vibe}
                    coordinate={safePreviewCoord}
                    isActive={true}
                  />
                </Animated.View>
              </Marker>
            );
          })()}

          {/* Goal marker - Active mission destination */}
          {/* v5 FIX: Simplified gating – shows immediately when mission is active
               with valid goal coordinates. Only essential Null Island check remains. */}
          {(() => {
            if (!activeMission || !activeMission.goalCoordinate) return null;

            const safeGoalCoord = getAbsoluteSafeMarkerCoordinate(
              activeMission.goalCoordinate,
              null
            );

            if (!safeGoalCoord || isNearNullIsland(safeGoalCoord)) return null;

            return (
              <Marker
                key="quest-goal-marker"
                coordinate={safeGoalCoord}
                anchor={{ x: 0.5, y: 0.8 }}
                flat={false}
                tracksViewChanges={true}
              >
                <PremiumDestinationMarker
                  vibe={activeMission.vibe}
                  coordinate={safeGoalCoord}
                  isActive={true}
                  distanceMeters={activeMission.distanceToGoal}
                />
              </Marker>
            );
          })()}
        </MapView>
        </Animated.View>
        </MapErrorBoundary>
      ) : (
        <WebMapFallback />
      )}


      {/* 🧭 NAVIGATION HUD – Glassmorphism overlay during active quest */}
      {activeMission && !isWeb ? (
        <NavigationHUD
          isVisible={isActive && !activeMission.hasArrived}
          metersRemaining={activeMission.distanceToGoal || 0}
          questTitle={activeMission.title}
          destinationName={activeMission.poiName || activeMission.destinationArchetype}
          bearingToDest={bearingToDest()}
          userHeading={userHeading}
          isOnPath={true}
          isFollowMode={isFollowMode}
          onRecenter={handleRecenter}
          onToggleFollowMode={handleToggleFollowMode}
          onFocusObjective={handleFocusObjective}
        />
      ) : null}

      {activeMission && !isWeb && isActive && !activeMission.hasArrived ? (
        <TacticalEdgeIndicators
          isVisible={true}
          userLocation={location ? { latitude: location.latitude, longitude: location.longitude } : null}
          goalCoordinate={
            activeMission.goalCoordinate
              ? { latitude: activeMission.goalCoordinate.latitude, longitude: activeMission.goalCoordinate.longitude }
              : null
          }
          mapRegion={currentMapRegion}
          distanceMeters={activeMission.distanceToGoal || 0}
          topInset={insets.top}
          bottomInset={insets.bottom}
        />
      ) : null}

      {/* ================================================================
           📡 VACUUM TUBE SIGNAL INDICATOR – GPS quality at-a-glance
           ================================================================ */}
      {!isWeb && !isSelecting && !isCompleted ? (
        <View style={{
          position: 'absolute',
          top: insets.top + 8,
          right: 16,
          zIndex: 15,
        }}>
          <VacuumTubeIndicator
            signalQuality={trackingState.signalQuality}
            accuracy={trackingState.gpsAccuracy}
            isTransitioning={trackingState.isNetworkTransitioning}
            compact={!isActive}
            isVisible={true}
          />
        </View>
      ) : null}

      {/* ================================================================
           ⚙️ VITALITY SANCTUM MODAL — Full-screen immersive health dashboard
           ================================================================ */}
      <VitalitySanctum
        isVisible={isSanctumVisible}
        onClose={() => setIsSanctumVisible(false)}
        userLocation={location ?? null}
        totalXP={profile?.totalXP ?? 0}
        currentLevel={profile?.level ?? 1}
      />

      {/* ================================================================
           🛰️ GPS ACTIVE: PRECISE — Transparency indicator (bottom-left corner)
           ================================================================ */}
      {!isWeb && location ? (
        <View style={{
          position: 'absolute',
          bottom: insets.bottom + 8,
          left: 12,
          zIndex: 15,
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: 'rgba(20, 14, 6, 0.72)',
          borderRadius: 10,
          paddingVertical: 4,
          paddingHorizontal: 8,
          borderWidth: 1,
          borderColor: 'rgba(200, 168, 78, 0.22)',
          gap: 5,
        }}>
          <Ionicons name="locate" size={11} color="#5AC8FA" />
          <Text style={{
            fontSize: 10,
            fontWeight: '700',
            color: '#5AC8FA',
            letterSpacing: 0.4,
          }}>
            GPS Active: Precise
          </Text>
        </View>
      ) : null}

      {/* Premium Floating Action Buttons - Hidden during mission selection and completion */}
      {!isSelecting && !isCompleted && !isActive ? (
        <>
          <FloatingActionButton
            icon="shield"
            label="Hero"
            onPress={() => router.push('/hero')}
            position="left"
            bottom={insets.bottom + 250}
            color={Colors.goldLight}
            size="medium"
          />
          <FloatingActionButton
            icon="book"
            label="Journal"
            onPress={() => router.push('/journal')}
            position="left"
            bottom={insets.bottom + 190}
            color={Colors.gold}
            size="medium"
          />
          {/* Sanctum Button — below Journal icon */}
          {!isWeb ? (
            <View style={{
              position: 'absolute',
              left: 16,
              bottom: insets.bottom + 130,
              zIndex: 12,
            }}>
              <SanctumButton onPress={() => setIsSanctumVisible(true)} />
            </View>
          ) : null}
          {!isWeb ? (
            <View style={{
              position: 'absolute',
              right: 16,
              bottom: insets.bottom + 130,
              zIndex: 10,
            }}>
              <BrassReticle
                onPress={handleCenterOnUser}
                isOffCenter={trackingState.isMapOffCenter}
                isVisible={true}
                isSignalStable={dampeningState.isSignalStable}
              />
            </View>
          ) : null}
          {!isWeb ? (
            <FloatingActionButton
              icon={isAfterdark ? "sunny" : "moon"}
              onPress={toggleThemeMode}
              position="right"
              bottom={insets.bottom + 200}
              color={isAfterdark ? Colors.gold : '#555555'}
              size="medium"
            />
          ) : null}
        </>
      ) : null}

      {isActive && !isSelecting && !isCompleted ? (
        <>
          <FloatingActionButton
            icon="book"
            label="Journal"
            onPress={() => router.push('/journal')}
            position="left"
            bottom={insets.bottom + 100}
            color={Colors.gold}
            size="medium"
          />
          {/* Sanctum Button — below Journal icon during active mission */}
          {!isWeb ? (
            <View style={{
              position: 'absolute',
              left: 16,
              bottom: insets.bottom + 40,
              zIndex: 12,
            }}>
              <SanctumButton onPress={() => setIsSanctumVisible(true)} />
            </View>
          ) : null}
          {!isWeb ? (
            <View style={{
              position: 'absolute',
              right: 16,
              bottom: insets.bottom + 230,
              zIndex: 10,
            }}>
              <BrassCompass
                mode={trackingState.compassMode}
                heading={userHeading ?? 0}
                onToggle={() => {
                  trackingActions.toggleCompassMode();
                  handleToggleFollowMode();
                  userManuallyRotatedRef.current = false;
                  setIsUserManuallyRotated(false);
                }}
                isVisible={true}
                isStabilizing={dampeningState.isStabilizing}
                isAnchored={dampeningState.anchor.isAnchored}
              />
              <View style={{ marginTop: 8 }}>
                <RecenterButton
                  isVisible={isUserManuallyRotated}
                  onPress={() => {
                    userManuallyRotatedRef.current = false;
                    setIsUserManuallyRotated(false);
                    handleRecenter();
                    if (!isWeb) {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    }
                  }}
                />
              </View>
            </View>
          ) : null}
          {!isWeb ? (
            <View style={{
              position: 'absolute',
              right: 16,
              bottom: insets.bottom + 170,
              zIndex: 10,
            }}>
              <BrassReticle
                onPress={handleRecenter}
                isOffCenter={trackingState.isMapOffCenter}
                isVisible={true}
                isSignalStable={dampeningState.isSignalStable}
              />
            </View>
          ) : null}
        </>
      ) : null}

      {/* Permission/Error Banner */}
      {(locationError || pedometerError || batteryError || missionError) && !isWeb && !isSelecting ? (
        <View style={[styles.errorBanner, { bottom: insets.bottom + (isActive ? 240 : 180) }]}>
          <Ionicons name="warning" size={16} color={Colors.accent} />
          <Text style={styles.errorText}>
            {missionError || locationError || pedometerError || batteryError}
          </Text>
        </View>
      ) : null}

      {/* Scan Area Button - Positioned above floating buttons to avoid overlap */}
      {showScanButton ? (
        <View style={[styles.scanButtonContainer, { bottom: insets.bottom + 50 }]}>
          <ScanAreaButton
            onPress={handleScanArea}
            onLongPress={__DEV__ ? () => setShowDiagnostics(true) : undefined}
            isScanning={isScanning}
            disabled={isScanButtonDisabled}
          />
          {isScanButtonDisabled && !isWeb ? (
            <View style={styles.gpsWaitingBanner}>
              <ActivityIndicator size="small" color={Colors.primary} />
              <Text style={styles.gpsWaitingText}>Waiting for high-quality GPS...</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Quest Carousel - Horizontal mission selection with map preview */}
      <HorizontalQuestCarousel
        missions={missions}
        onSelectMission={handleSelectMission}
        onFocusedMissionChange={handleFocusedMissionChange}
        isVisible={isSelecting}
        isMissionAccepted={isMissionAccepted}
        onDismiss={handleDismissMissions}
        onSwipeStart={handleCarouselSwipeStart}
        onSwipeEnd={handleCarouselSwipeEnd}
        onSwipeLockChange={setIsCarouselSwipeLocked}
        isLowPowerMode={lockdownState.isLowPowerMode}
      />

      {/* Active Mission Panel - Shown during active quest */}
      {activeMission ? (
        <ActiveMissionPanel
          mission={activeMission}
          onCancel={cancelMission}
          onComplete={handleCompleteMission}
          isVisible={isActive}
          onFocusObjective={handleFocusObjective}
          distanceToObjective={activeMission.distanceToGoal}
        />
      ) : null}

      {activeMission && activeMission.hasArrived && !isCompleted ? (
        <DiscoveryCard
          isVisible={true}
          destinationArchetype={activeMission.destinationArchetype || 'Local Destination'}
          destinationNarrative={activeMission.destinationNarrative}
          poiName={activeMission.poiName}
          poiAddress={activeMission.poiAddress}
          discoveryStory={activeMission.discoveryStory}
          onCollectReward={handleCompleteMission}
        />
      ) : null}

      {activeMission && isCompleted ? (
        <TacticalDebriefPanel
          mission={activeMission}
          onDismiss={handleDismissCompletion}
          isVisible={isCompleted}
        />
      ) : null}

      {__DEV__ ? (
        <>
          <DiagnosticPanel
            isVisible={showDiagnostics}
            onClose={() => setShowDiagnostics(false)}
            currentLocation={location ? { latitude: location.latitude, longitude: location.longitude } : undefined}
          />
          <DebugOverlay
            visible={showDebugOverlay}
            onClose={() => setShowDebugOverlay(false)}
          />
        </>
      ) : null}

      {/* Location Searching Overlay — Full-screen Null Island prevention guard */}
      {/* RELEASE POLISH: Shows a premium full-screen parchment overlay until real GPS
          coordinates are acquired. This completely hides the map (and any potential
          Null Island flash) with a branded loading experience. The overlay covers:
          - Initial app startup before GPS lock
          - GPS signal temporarily lost
          - Location being acquired after permission grant */}
      <LocationSearchingOverlay
        visible={
          !showLocationDeniedOverlay &&
          !isCompleted &&
          !hasMapFadedInState &&
          (
            // Show while map isn't faded in yet (GPS hasn't arrived)
            (!location && !stickyPosition) ||
            // Show while acquiring location after map is ready
            (isMapReady && !location && !stickyPosition && !isLoading)
          )
        }
        state={locationError ? 'reconnecting' : isLoading ? 'acquiring' : 'searching'}
      />

      {/* Location Permission Denied Overlay — Premium Journal overlay for revoked location */}
      {showLocationDeniedOverlay && !isActive && !isSelecting && !isCompleted ? (
        <>
          <MapCenterPin />
          <LocationOffBanner onGranted={handleLocationPermissionRestored} />
        </>
      ) : null}

      {/* 🌦️ WEATHER OVERLAY — Subtle atmospheric effects reflecting real weather */}
      {weatherState && !isWeb && hasMapFadedInState ? (
        <WeatherOverlay
          condition={weatherState.condition}
          description={weatherState.description}
          intensity={0.55}
          showLabel={!isActive && !isSelecting}
        />
      ) : null}

      {/* 🏺 RELIC DISCOVERY MODAL — Appears when a relic is within GPS range */}
      <RelicDiscoveryModal
        relic={pendingRelic}
        visible={pendingRelic !== null}
        onDismiss={dismissPendingRelic}
      />

      {/* ◈ NARRATIVE ENCOUNTER MODAL — Atmospheric events from movement/region/time */}
      <NarrativeEncounterModal
        encounter={pendingEncounter}
        visible={pendingEncounter !== null}
        onDismiss={dismissEncounter}
      />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.offWhite,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.offWhite,
  },
  loadingText: {
    marginTop: Spacing.lg,
    fontSize: FontSizes.xl,
    fontWeight: '600',
    color: Colors.text,
  },
  loadingSubtext: {
    marginTop: Spacing.sm,
    fontSize: FontSizes.md,
    color: Colors.text,
    opacity: 0.6,
  },
  map: {
    flex: 1,
  },
  mapInner: {
    flex: 1,
  },
  // Floating action buttons now use FloatingActionButton component
  errorBanner: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(200, 168, 78, 0.9)',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    gap: Spacing.sm,
  },
  errorText: {
    flex: 1,
    color: Colors.white,
    fontSize: FontSizes.sm,
    fontWeight: '500',
  },
  scanButtonContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 10,
    alignItems: 'center',
  },
  gpsWaitingBanner: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(46, 125, 50, 0.1)',
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    gap: Spacing.sm,
  },
  gpsWaitingText: {
    fontSize: FontSizes.sm,
    color: Colors.primary,
    fontWeight: '500',
  },
  // Web fallback styles
  webFallbackContainer: {
    flex: 1,
    backgroundColor: Colors.secondary,
    position: 'relative',
    overflow: 'hidden',
  },
  webFallbackPattern: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.3,
  },
  gridLineHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: Colors.primary,
    opacity: 0.2,
  },
  gridLineVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: Colors.primary,
    opacity: 0.2,
  },
  webFallbackContent: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  markerPreviewContainer: {
    marginBottom: Spacing.xl,
  },
  webIconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: Colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.lg,
    ...Shadows.large,
  },
  webFallbackTitle: {
    fontSize: FontSizes.xxxl,
    fontWeight: '700',
    color: Colors.text,
    marginBottom: Spacing.sm,
  },
  webFallbackSubtitle: {
    fontSize: FontSizes.md,
    color: Colors.text,
    opacity: 0.7,
    textAlign: 'center',
    marginBottom: Spacing.xl,
  },
  deviceIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 111, 0, 0.1)',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.full,
    gap: Spacing.sm,
    marginBottom: Spacing.xl,
  },
  deviceIndicatorText: {
    fontSize: FontSizes.sm,
    color: Colors.accent,
    fontWeight: '500',
  },
  featureList: {
    gap: Spacing.md,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  featureText: {
    fontSize: FontSizes.md,
    color: Colors.text,
    opacity: 0.8,
  },
});
