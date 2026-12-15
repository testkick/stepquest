/**
 * ============================================================================
 * 🎯 PREVIEW ROUTE OVERLAY – Tactical Gold Preview Path
 * ============================================================================
 *
 * Multi-layer route rendering for the quest preview during carousel browsing.
 * Renders a "tactical briefing" style route with:
 *   1. Soft outer glow (widest, subtle gold halo)
 *   2. Inner glow ring (medium width, semi-transparent gold)
 *   3. Dashed primary line (gold, tactical dash pattern)
 *   4. Shimmer highlight (lighter gold, offset dash for depth)
 *
 * The preview route is visually SUBORDINATE to the active mission route:
 *   - Lower opacity than active routes
 *   - Dashed pattern vs solid active lines
 *   - Narrower line weights
 *   - Subtle glow vs intense glow
 *
 * Integrates with the coordinate firewall and sanitization systems
 * to prevent (0,0) / Null Island rendering.
 */

import React, { memo, useMemo } from 'react';
import { Polyline } from '@/components/MapLib';
import { sanitizeCoordinateArray } from '@/utils/coordinateSanitySystem';
import { Colors } from '@/constants/theme';

// ============================================================================
// TYPES
// ============================================================================

interface PreviewRouteOverlayProps {
  /** The route coordinates to render */
  coordinates: { latitude: number; longitude: number }[];
  /** Whether this preview is currently active/focused */
  isActive: boolean;
  /** Whether to animate the fade-in (reserved for future use) */
  animateIn?: boolean;
  /** Unique key prefix for polyline identity */
  keyPrefix?: string;
  /**
   * Simplified mode: renders only the primary dashed line (1 Polyline instead of 4).
   * Use for background/transitioning routes to minimize native memory during the
   * brief overlap window. The background route only exists for ~80ms so full
   * 4-layer rendering is wasteful.
   */
  simplified?: boolean;
}

// ============================================================================
// PREVIEW ROUTE STYLE CONFIGURATION
// ============================================================================

const PREVIEW_STYLES = {
  // Layer 1: Outer soft glow (widest, most transparent)
  outerGlow: {
    strokeColor: 'rgba(200, 168, 78, 0.12)',
    strokeWidth: 16,
    zIndex: 40,
  },
  // Layer 2: Inner glow ring
  innerGlow: {
    strokeColor: 'rgba(200, 168, 78, 0.25)',
    strokeWidth: 10,
    zIndex: 41,
  },
  // Layer 3: Primary dashed route (most visible)
  primary: {
    strokeColor: Colors.gold,
    strokeWidth: 4,
    lineDashPattern: [12, 8] as number[],
    zIndex: 42,
  },
  // Layer 4: Bright shimmer dash overlay
  shimmer: {
    strokeColor: Colors.goldLight,
    strokeWidth: 2.5,
    lineDashPattern: [6, 14] as number[],
    zIndex: 43,
  },
};

// ============================================================================
// COMPONENT
// ============================================================================

export const PreviewRouteOverlay = memo<PreviewRouteOverlayProps>(
  ({ coordinates, isActive, keyPrefix = 'preview-route', simplified = false }) => {
    // ========================================================================
    // COORDINATE SANITIZATION
    // ========================================================================
    // MEMORY FIX (v11.1): Pass coordinates directly to sanitize instead of
    // creating an intermediate .map() copy. The input coordinates are already
    // { latitude, longitude } objects — the redundant mapping was allocating
    // a fresh array of N objects on every coordinates change, causing
    // unnecessary GC pressure during rapid carousel swiping.
    const sanitized = useMemo(
      () => sanitizeCoordinateArray(coordinates, true),
      [coordinates]
    );

    // Don't render if insufficient coordinates or not active
    if (!sanitized || sanitized.length < 2 || !isActive) {
      return null;
    }

    // ========================================================================
    // SIMPLIFIED RENDERING (for background/transitioning buffers)
    // ========================================================================
    // Background routes exist for only ~80ms during transitions.
    // Rendering 4 polylines for such a short window wastes native memory.
    // Simplified mode renders a single low-opacity dashed line that provides
    // visual continuity without the full glow stack overhead.
    if (simplified) {
      return (
        <Polyline
          key={`${keyPrefix}-simplified`}
          coordinates={sanitized}
          strokeColor="rgba(200, 168, 78, 0.35)"
          strokeWidth={PREVIEW_STYLES.primary.strokeWidth}
          lineDashPattern={PREVIEW_STYLES.primary.lineDashPattern}
          lineCap="round"
          lineJoin="round"
          zIndex={PREVIEW_STYLES.primary.zIndex - 5} // Behind active route layers
        />
      );
    }

    // ========================================================================
    // FULL MULTI-LAYER RENDERING (for active/foreground routes)
    // ========================================================================
    return (
      <>
        {/* Layer 1: Outer soft glow halo */}
        <Polyline
          key={`${keyPrefix}-outer-glow`}
          coordinates={sanitized}
          strokeColor={PREVIEW_STYLES.outerGlow.strokeColor}
          strokeWidth={PREVIEW_STYLES.outerGlow.strokeWidth}
          lineCap="round"
          lineJoin="round"
          zIndex={PREVIEW_STYLES.outerGlow.zIndex}
        />

        {/* Layer 2: Inner glow ring */}
        <Polyline
          key={`${keyPrefix}-inner-glow`}
          coordinates={sanitized}
          strokeColor={PREVIEW_STYLES.innerGlow.strokeColor}
          strokeWidth={PREVIEW_STYLES.innerGlow.strokeWidth}
          lineCap="round"
          lineJoin="round"
          zIndex={PREVIEW_STYLES.innerGlow.zIndex}
        />

        {/* Layer 3: Primary dashed tactical route */}
        <Polyline
          key={`${keyPrefix}-primary`}
          coordinates={sanitized}
          strokeColor={PREVIEW_STYLES.primary.strokeColor}
          strokeWidth={PREVIEW_STYLES.primary.strokeWidth}
          lineDashPattern={PREVIEW_STYLES.primary.lineDashPattern}
          lineCap="round"
          lineJoin="round"
          zIndex={PREVIEW_STYLES.primary.zIndex}
        />

        {/* Layer 4: Shimmer highlight dash overlay */}
        <Polyline
          key={`${keyPrefix}-shimmer`}
          coordinates={sanitized}
          strokeColor={PREVIEW_STYLES.shimmer.strokeColor}
          strokeWidth={PREVIEW_STYLES.shimmer.strokeWidth}
          lineDashPattern={PREVIEW_STYLES.shimmer.lineDashPattern}
          lineCap="round"
          lineJoin="round"
          zIndex={PREVIEW_STYLES.shimmer.zIndex}
        />
      </>
    );
  },
  (prev, next) => {
    // Custom comparison for performance
    if (prev.isActive !== next.isActive) return false;
    if (prev.simplified !== next.simplified) return false;
    if (prev.coordinates.length !== next.coordinates.length) return false;
    if (prev.keyPrefix !== next.keyPrefix) return false;

    // Check first and last coordinates
    const pFirst = prev.coordinates[0];
    const pLast = prev.coordinates[prev.coordinates.length - 1];
    const nFirst = next.coordinates[0];
    const nLast = next.coordinates[next.coordinates.length - 1];

    if (!pFirst || !pLast || !nFirst || !nLast) return false;

    return (
      pFirst.latitude === nFirst.latitude &&
      pFirst.longitude === nFirst.longitude &&
      pLast.latitude === nLast.latitude &&
      pLast.longitude === nLast.longitude
    );
  }
);

PreviewRouteOverlay.displayName = 'PreviewRouteOverlay';
