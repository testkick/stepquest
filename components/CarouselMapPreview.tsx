/**
 * ============================================================================
 * 🗺️ CAROUSEL MAP PREVIEW - Persistent Location Fallback System
 * ============================================================================
 *
 * A small map preview component specifically designed for carousel cards.
 * Implements a reference-based persistent location system to completely
 * eliminate any (0,0) coordinate flashes during swipe transitions.
 *
 * FEATURES:
 * - Persistent Ref: Stores last valid map region across all transitions
 * - Default Fallback: Initializes with Vancouver city coordinates
 * - Strict Gating: Only updates ref when coordinates are validated as non-zero
 * - Transition-Safe: Map remains stable at last valid position during swipes
 * - Zero Glitches: No visual snapping or momentary jumps to Null Island
 */

import React, { useMemo, useRef, useEffect } from 'react';
import { View, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from '@/components/MapLib';
import { Mission } from '@/types/mission';
import { Colors } from '@/constants/theme';
import {
  validateCoordinate,
  calculateBoundingBox,
} from '@/utils/geospatialValidation';
import {
  getAbsoluteSafeMarkerCoordinate,
  isNearNullIslandStrict,
  LatLng,
  MapRegion,
} from '@/utils/coordinateFirewall';
import { DEFAULT_CITY_COORDINATES } from '@/services/stickyMapPersistence';

// ============================================================================
// TYPES
// ============================================================================

interface CarouselMapPreviewProps {
  mission: Mission;
  /** Whether this card is currently focused in the carousel */
  isFocused: boolean;
  /** Whether a swipe transition is in progress */
  isTransitioning: boolean;
  /** User's current location for map centering */
  userLocation?: LatLng | null;
  /** Height of the map preview */
  height?: number;
}

// ============================================================================
// MINIMAL MAP STYLE FOR CAROUSEL PREVIEW
// ============================================================================

const PREVIEW_MAP_STYLE = [
  {
    elementType: 'geometry',
    stylers: [{ color: '#f5f5dc' }],
  },
  {
    featureType: 'poi',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'transit',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#ffffff' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#b3e5fc' }],
  },
];

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export const CarouselMapPreview: React.FC<CarouselMapPreviewProps> = ({
  mission,
  isFocused,
  isTransitioning,
  userLocation,
  height = 120,
}) => {
  // ========================================================================
  // 🏙️ PERSISTENT LOCATION FALLBACK - Last Valid Map Region Reference
  // ========================================================================

  /**
   * This ref stores the LAST VALID map region and NEVER resets to null or (0,0).
   * It is initialized with Vancouver city coordinates as a sensible default.
   *
   * CRITICAL: This ref is the SINGLE SOURCE OF TRUTH for map rendering.
   * It only gets updated when new coordinates pass ALL validation gates.
   */
  const lastValidMapRegionRef = useRef<MapRegion>({
    latitude: DEFAULT_CITY_COORDINATES.vancouver.latitude,
    longitude: DEFAULT_CITY_COORDINATES.vancouver.longitude,
    latitudeDelta: 0.01,
    longitudeDelta: 0.01,
  });

  // ========================================================================
  // 🚨 GEOSPATIAL FIREWALL - Step 1: Validate Destination Coordinate
  // ========================================================================

  const destinationCoordinate = useMemo(() => {
    // Extract destination from mission's realPOI
    const dest = mission.realPOI;

    if (!dest) {
      if (__DEV__) {
        console.warn(`🚫 CAROUSEL MAP [${mission.id}]: No destination found`);
      }
      return null;
    }

    // Validate using geospatialValidation utility
    const validation = validateCoordinate(
      dest.latitude,
      dest.longitude,
      `Carousel-${mission.id}`
    );

    if (!validation.isValid || !validation.coordinate) {
      if (__DEV__) {
        console.error(`🚫 CAROUSEL MAP [${mission.id}]: Invalid destination -`, validation.error);
      }
      return null;
    }

    // Double-check with strict Null Island detection
    if (isNearNullIslandStrict(validation.coordinate)) {
      if (__DEV__) {
        console.error(`🚫 CAROUSEL MAP [${mission.id}]: Destination near Null Island!`);
      }
      return null;
    }

    return validation.coordinate;
  }, [mission.id, mission.realPOI]);

  // ========================================================================
  // 🚨 GEOSPATIAL FIREWALL - Step 2: Validate User Location
  // ========================================================================

  const safeUserLocation = useMemo(() => {
    if (!userLocation) return null;

    const validation = validateCoordinate(
      userLocation.latitude,
      userLocation.longitude,
      `Carousel-UserLoc-${mission.id}`
    );

    if (!validation.isValid || !validation.coordinate) {
      return null;
    }

    if (isNearNullIslandStrict(validation.coordinate)) {
      return null;
    }

    return validation.coordinate;
  }, [userLocation, mission.id]);

  // ========================================================================
  // 📍 MAP REGION CALCULATION - Updates Persistent Ref Only When Valid
  // ========================================================================

  /**
   * Calculate the desired map region, but ONLY update the persistent ref
   * if ALL validation gates pass. During transitions or with invalid data,
   * the ref remains unchanged, keeping the map stable at the last valid position.
   */
  useEffect(() => {
    // GATE 1: Must have valid destination coordinate
    if (!destinationCoordinate) {
      if (__DEV__) {
        console.log(`⏸️ CAROUSEL MAP [${mission.id}]: No valid destination, keeping last region`);
      }
      return; // Keep last valid region - DO NOT UPDATE REF
    }

    // GATE 2: During transitions, keep the map stable - DO NOT UPDATE REF
    if (isTransitioning) {
      if (__DEV__) {
        console.log(`⏸️ CAROUSEL MAP [${mission.id}]: Transition in progress, keeping last region`);
      }
      return; // Keep last valid region during swipe
    }

    // GATE 3: Double-check destination is not near Null Island
    if (isNearNullIslandStrict(destinationCoordinate)) {
      if (__DEV__) {
        console.error(`🚫 CAROUSEL MAP [${mission.id}]: Destination near Null Island, keeping last region`);
      }
      return; // Keep last valid region - DO NOT UPDATE REF
    }

    // ALL GATES PASSED - Calculate and update the persistent ref
    let newRegion: MapRegion;

    // If we have both user and destination, show both
    if (safeUserLocation && destinationCoordinate) {
      const route = [
        {
          latitude: safeUserLocation.latitude,
          longitude: safeUserLocation.longitude,
          timestamp: Date.now(),
        },
        {
          latitude: destinationCoordinate.latitude,
          longitude: destinationCoordinate.longitude,
          timestamp: Date.now(),
        },
      ];

      const bbox = calculateBoundingBox(route);
      if (bbox) {
        newRegion = {
          latitude: bbox.center.latitude,
          longitude: bbox.center.longitude,
          latitudeDelta: bbox.span.latitudeDelta,
          longitudeDelta: bbox.span.longitudeDelta,
        };
      } else {
        // Fallback to destination-only if bbox calculation fails
        newRegion = {
          latitude: destinationCoordinate.latitude,
          longitude: destinationCoordinate.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };
      }
    } else {
      // Otherwise, just center on destination
      newRegion = {
        latitude: destinationCoordinate.latitude,
        longitude: destinationCoordinate.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      };
    }

    // FINAL GATE: Validate the new region itself is not near Null Island
    if (isNearNullIslandStrict({
      latitude: newRegion.latitude,
      longitude: newRegion.longitude,
    })) {
      if (__DEV__) {
        console.error(`🚫 CAROUSEL MAP [${mission.id}]: Calculated region near Null Island, keeping last region`);
      }
      return; // Keep last valid region - DO NOT UPDATE REF
    }

    // ✅ ALL VALIDATIONS PASSED - Update the persistent ref
    lastValidMapRegionRef.current = newRegion;

    if (__DEV__) {
      console.log(`✅ CAROUSEL MAP [${mission.id}]: Updated to new valid region`, {
        lat: newRegion.latitude.toFixed(6),
        lon: newRegion.longitude.toFixed(6),
        latDelta: newRegion.latitudeDelta.toFixed(6),
        lonDelta: newRegion.longitudeDelta.toFixed(6),
      });
    }
  }, [destinationCoordinate, safeUserLocation, isTransitioning, mission.id]);

  // ========================================================================
  // 🚨 FINAL SAFETY GATE - Step 4: Validate Persistent Region
  // ========================================================================

  /**
   * Since we're using a persistent ref that never resets to null or (0,0),
   * we only need to validate that the ref contains a safe coordinate.
   * This validation should ALWAYS pass after initialization, but we check
   * for defensive programming.
   *
   * NOTE: We still show a loading state if destination hasn't been validated yet,
   * but the map underneath remains stable at the last valid position.
   */
  const shouldRenderMap = useMemo(() => {
    const currentRegion = lastValidMapRegionRef.current;

    // Validate the persistent ref contains a safe coordinate
    if (isNearNullIslandStrict({
      latitude: currentRegion.latitude,
      longitude: currentRegion.longitude,
    })) {
      if (__DEV__) {
        console.error(`🚫 CAROUSEL MAP [${mission.id}]: Persistent region is near Null Island! This should never happen.`);
      }
      return false;
    }

    // If still waiting for first valid destination, show loading overlay
    // but map is still rendered underneath at default city
    if (!destinationCoordinate) {
      if (__DEV__) {
        console.log(`⏸️ CAROUSEL MAP [${mission.id}]: Waiting for valid destination (showing last valid region)...`);
      }
      // Return true to render map at last valid position, but we'll show loading overlay
    }

    return true;
  }, [destinationCoordinate, mission.id]);

  // ========================================================================
  // 📍 MARKER COORDINATE WITH ABSOLUTE SAFETY
  // ========================================================================

  /**
   * Markers are independent of map rendering. They only appear when their
   * coordinates are validated, but the map always renders at last valid position.
   */
  const destinationMarkerCoord = useMemo(() => {
    if (!destinationCoordinate) return null;

    // Use the absolute safe marker coordinate function
    return getAbsoluteSafeMarkerCoordinate(destinationCoordinate);
  }, [destinationCoordinate]);

  const userMarkerCoord = useMemo(() => {
    if (!safeUserLocation) return null;

    return getAbsoluteSafeMarkerCoordinate(safeUserLocation);
  }, [safeUserLocation]);

  // ========================================================================
  // 🎯 LOADING STATE - Show when waiting for first valid destination
  // ========================================================================

  const showLoadingOverlay = !destinationCoordinate;

  // ========================================================================
  // 🎨 RENDER - Always Show Map at Last Valid Position
  // ========================================================================

  // Defensive check - should never fail after initialization
  if (!shouldRenderMap) {
    return (
      <View style={[styles.container, { height }]}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={Colors.primary} />
        </View>
      </View>
    );
  }

  // Get the current region from the persistent ref
  const currentMapRegion = lastValidMapRegionRef.current;

  if (__DEV__) {
    console.log(`✅ CAROUSEL MAP [${mission.id}]: Rendering at persistent region`, {
      region: {
        lat: currentMapRegion.latitude.toFixed(6),
        lon: currentMapRegion.longitude.toFixed(6),
      },
      hasDestination: !!destinationMarkerCoord,
      hasUser: !!userMarkerCoord,
      showLoading: showLoadingOverlay,
      isFocused,
      isTransitioning,
    });
  }

  return (
    <View style={[styles.container, { height }]}>
      <MapView
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={currentMapRegion}
        region={currentMapRegion}
        customMapStyle={PREVIEW_MAP_STYLE}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        loadingEnabled={false}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass={false}
        showsScale={false}
        showsBuildings={false}
        showsTraffic={false}
        showsIndoors={false}
        showsIndoorLevelPicker={false}
        showsPointsOfInterest={false}
        minZoomLevel={10}
        maxZoomLevel={18}
        // CRITICAL: Prevent any camera changes during rendering
        cacheEnabled={Platform.OS === 'android'}
        moveOnMarkerPress={false}
      >
        {/* User Location Marker - Only render if coordinate is validated */}
        {userMarkerCoord && (
          <Marker
            coordinate={userMarkerCoord}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
          >
            <View style={styles.userMarker}>
              <View style={styles.userMarkerInner} />
            </View>
          </Marker>
        )}

        {/* Destination Marker - Only render if coordinate is validated */}
        {destinationMarkerCoord && (
          <Marker
            coordinate={destinationMarkerCoord}
            anchor={{ x: 0.5, y: 1 }}
            tracksViewChanges={false}
          >
            <View style={styles.destinationMarker}>
              <View style={styles.destinationMarkerInner}>
                <View style={styles.destinationMarkerDot} />
              </View>
              <View style={styles.destinationMarkerPin} />
            </View>
          </Marker>
        )}
      </MapView>

      {/* Loading overlay - shows when waiting for first valid destination */}
      {showLoadingOverlay && (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="small" color={Colors.primary} />
        </View>
      )}

      {/* Overlay to indicate map is interactive-disabled */}
      <View style={styles.overlay} pointerEvents="none" />
    </View>
  );
};

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#f5f5dc',
  },
  map: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5dc',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(245, 245, 220, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
  },
  // User location marker (blue dot)
  userMarker: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(66, 133, 244, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userMarkerInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#4285F4',
    borderWidth: 2,
    borderColor: '#fff',
  },
  // Destination marker (pin)
  destinationMarker: {
    alignItems: 'center',
  },
  destinationMarkerInner: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  destinationMarkerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#fff',
  },
  destinationMarkerPin: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: Colors.primary,
    marginTop: -3,
  },
});
