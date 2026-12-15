/**
 * ============================================================================
 * 🎯 MAP ANCHOR OVERLAY - Zero-Empty-Frame Geometry Guarantee
 * ============================================================================
 *
 * This component provides a PERMANENT invisible geometry overlay that is
 * NEVER removed from the map, preventing the rendering engine from ever
 * defaulting to (0,0) coordinates during route transitions.
 *
 * PURPOSE:
 * - Ensures map always has valid geometry to render
 * - Prevents "Null Island" jumps during route swaps
 * - Invisible to users but critical for engine stability
 * - Acts as a geometric anchor that persists across all state changes
 *
 * IMPLEMENTATION:
 * - Single-point polyline at user's location or fallback coordinate
 * - Rendered with zero width and transparent color (invisible)
 * - Updated only when user location changes significantly
 * - NEVER removed or hidden, even during route transitions
 *
 * ARCHITECTURE:
 * This is the FOUNDATION layer that sits beneath all visible overlays.
 * It provides the "base coordinate system" that the map engine needs
 * to maintain stable rendering during dynamic overlay updates.
 */

import React, { useMemo, useRef } from 'react';
import { Polyline } from '@/components/MapLib';
import { isValidCoordinate } from '@/utils/coordinateValidation';

interface MapAnchorOverlayProps {
  /**
   * Current user location to anchor the map
   * If null, uses last valid location or default fallback
   */
  userLocation: {
    latitude: number;
    longitude: number;
  } | null;
  /**
   * Fallback coordinate if user location is invalid
   * Defaults to Vancouver city center
   */
  fallbackCoordinate?: {
    latitude: number;
    longitude: number;
  };
}

/**
 * Default fallback coordinate (Vancouver, BC)
 * This is used as the ultimate fallback if no valid location is available
 */
const DEFAULT_ANCHOR = {
  latitude: 49.2827,
  longitude: -123.1207,
};

/**
 * Map Anchor Overlay Component
 *
 * Renders an invisible permanent polyline that ensures the map
 * always has valid geometry, preventing Null Island jumps.
 *
 * Usage: Add as the first child of MapView to provide permanent anchoring.
 */
export const MapAnchorOverlay: React.FC<MapAnchorOverlayProps> = ({
  userLocation,
  fallbackCoordinate = DEFAULT_ANCHOR,
}) => {
  // ========================================================================
  // 🏙️ PERSISTENT ANCHOR COORDINATE - Never Null
  // ========================================================================
  /**
   * This ref stores the LAST VALID anchor coordinate and NEVER resets.
   * It provides a stable coordinate system that persists across all transitions.
   */
  const anchorCoordinateRef = useRef<{
    latitude: number;
    longitude: number;
  }>(fallbackCoordinate);

  // ========================================================================
  // 🚨 VALIDATE AND UPDATE ANCHOR - Only on Significant Changes
  // ========================================================================
  const anchorGeometry = useMemo(() => {
    // Validate user location
    if (userLocation && isValidCoordinate(userLocation)) {
      // Check if this is a significant change (> 10 meters)
      const SIGNIFICANT_DELTA = 0.0001; // ~11 meters
      const deltaLat = Math.abs(userLocation.latitude - anchorCoordinateRef.current.latitude);
      const deltaLon = Math.abs(userLocation.longitude - anchorCoordinateRef.current.longitude);

      if (deltaLat > SIGNIFICANT_DELTA || deltaLon > SIGNIFICANT_DELTA) {
        // Update anchor to new valid location
        anchorCoordinateRef.current = {
          latitude: userLocation.latitude,
          longitude: userLocation.longitude,
        };

        if (__DEV__) {
          console.log('⚓ ANCHOR: Updated to new location', {
            lat: userLocation.latitude.toFixed(6),
            lon: userLocation.longitude.toFixed(6),
          });
        }
      }
    }
    // If user location is invalid, anchor stays at last valid position

    // ========================================================================
    // 📍 ANCHOR GEOMETRY - Invisible Single-Point Polyline
    // ========================================================================
    const anchor = anchorCoordinateRef.current;

    // Create a polyline with 2 identical points
    // (Map engines require at least 2 points for a polyline)
    return [anchor, anchor];
  }, [userLocation]);

  // ========================================================================
  // 🎨 RENDER - Permanent Invisible Overlay
  // ========================================================================
  /**
   * CRITICAL: This component ALWAYS renders, never conditionally hidden
   * It uses zero width and transparent color to be invisible to users
   */
  return (
    <Polyline
      coordinates={anchorGeometry}
      strokeColor="transparent"
      strokeWidth={0}
      zIndex={0} // Lowest z-index, beneath all other overlays
      // Ensure this is rendered but invisible
      lineCap="round"
      lineJoin="round"
    />
  );
};

/**
 * Display name for React DevTools
 */
MapAnchorOverlay.displayName = 'MapAnchorOverlay';
