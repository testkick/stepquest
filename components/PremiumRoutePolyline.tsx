/**
 * ============================================================================
 * ✨ PREMIUM ROUTE POLYLINE
 * ============================================================================
 *
 * Multi-layer route rendering component that creates a premium glassmorphism
 * effect with glowing halos and depth. Renders 3 layers:
 * 1. Background shadow (widest, darkest)
 * 2. Glow/halo (glowing effect)
 * 3. Primary route (solid, vibrant)
 *
 * This creates a high-end, professional athletic navigation aesthetic.
 */

import React, { memo } from 'react';
import { Polyline } from '@/components/MapLib';
import { LatLng } from '@/utils/coordinateFirewall';
import { sanitizeCoordinateArray } from '@/utils/coordinateSanitySystem';
import { PremiumRouteStyle } from '@/utils/premiumRouteStyles';

// ============================================================================
// TYPES
// ============================================================================

interface PremiumRoutePolylineProps {
  coordinates: LatLng[];
  style: PremiumRouteStyle;
  keyPrefix: string;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const PremiumRoutePolyline = memo<PremiumRoutePolylineProps>(
  ({ coordinates, style, keyPrefix }) => {
    // ========================================================================
    // COORDINATE SANITIZATION - Prevent (0,0) and invalid coordinates
    // ========================================================================
    const sanitized = sanitizeCoordinateArray(coordinates, true);

    // Don't render if insufficient coordinates
    if (!sanitized || sanitized.length < 2) {
      if (__DEV__) {
        console.warn(
          `🚫 PremiumRoutePolyline [${keyPrefix}]: Insufficient valid coordinates (${sanitized?.length || 0})`
        );
      }
      return null;
    }

    // ========================================================================
    // MULTI-LAYER RENDERING - Background, Glow, Primary
    // ========================================================================

    return (
      <>
        {/* Layer 1: Background shadow (darkest, widest) */}
        <Polyline
          key={`${keyPrefix}-background`}
          coordinates={sanitized}
          strokeColor={style.background.strokeColor}
          strokeWidth={style.background.strokeWidth}
          lineCap={style.background.lineCap}
          lineJoin={style.background.lineJoin}
          lineDashPattern={style.background.lineDashPattern}
          zIndex={style.background.zIndex}
        />

        {/* Layer 2: Glow/halo (glowing effect) */}
        <Polyline
          key={`${keyPrefix}-glow`}
          coordinates={sanitized}
          strokeColor={style.glow.strokeColor}
          strokeWidth={style.glow.strokeWidth}
          lineCap={style.glow.lineCap}
          lineJoin={style.glow.lineJoin}
          lineDashPattern={style.glow.lineDashPattern}
          zIndex={style.glow.zIndex}
        />

        {/* Layer 3: Primary route (solid, vibrant) */}
        <Polyline
          key={`${keyPrefix}-primary`}
          coordinates={sanitized}
          strokeColor={style.primary.strokeColor}
          strokeWidth={style.primary.strokeWidth}
          lineCap={style.primary.lineCap}
          lineJoin={style.primary.lineJoin}
          lineDashPattern={style.primary.lineDashPattern}
          zIndex={style.primary.zIndex}
        />
      </>
    );
  },
  (prev, next) =>
    prev.coordinates.length === next.coordinates.length &&
    prev.coordinates[0]?.latitude === next.coordinates[0]?.latitude &&
    prev.coordinates[0]?.longitude === next.coordinates[0]?.longitude &&
    prev.coordinates[prev.coordinates.length - 1]?.latitude ===
      next.coordinates[next.coordinates.length - 1]?.latitude &&
    prev.coordinates[prev.coordinates.length - 1]?.longitude ===
      next.coordinates[next.coordinates.length - 1]?.longitude &&
    prev.style === next.style &&
    prev.keyPrefix === next.keyPrefix
);

PremiumRoutePolyline.displayName = 'PremiumRoutePolyline';
