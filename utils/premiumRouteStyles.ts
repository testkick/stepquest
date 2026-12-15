/**
 * ============================================================================
 * ✨ PREMIUM ROUTE STYLES – Gold Navigation Aesthetic
 * ============================================================================
 *
 * Sophisticated route visualization with a glowing gold active path and
 * muted grey completed path. All vibes now share the unified gold theme
 * for a premium, consistent navigation feel while retaining subtle vibe
 * accents for destination markers.
 *
 * FEATURES:
 * - Glowing gold active quest path
 * - Muted grey walked/completed path
 * - Multi-layer rendering for depth and glow effects
 * - Vibe-specific accents for markers only
 * - Professional line weights optimised for street-level view
 */

import { MissionVibe } from '@/types/mission';

// ============================================================================
// GOLD ROUTE PALETTE – Unified Navigation Theme
// ============================================================================

const GOLD_ROUTE = {
  primary: '#C8A84E', // Rich gold
  light: '#E8D48B', // Light gold shimmer
  dark: '#A68A3E', // Dark gold shadow
  glow: 'rgba(200, 168, 78, 0.55)', // Glowing gold halo
  background: 'rgba(200, 168, 78, 0.2)', // Soft gold shadow
  dash: '#E8D48B', // Dash overlay
};

const GREY_WALKED = {
  primary: '#B0ADA6', // Muted grey
  glow: 'rgba(176, 173, 166, 0.3)', // Subtle grey halo
  background: 'rgba(0, 0, 0, 0.15)', // Soft shadow
};

// ============================================================================
// COLOR PALETTES – Vibe-Specific Accents (for markers & destination UI)
// ============================================================================

interface VibeColorPalette {
  /** Primary route color - vibrant and high-contrast */
  primary: string;
  /** Secondary route color - for gradients */
  secondary: string;
  /** Glow/halo color - adds depth and premium feel */
  glow: string;
  /** Background layer color - creates depth */
  background: string;
  /** Active/walked route color */
  walked: string;
  /** Destination marker accent */
  markerAccent: string;
}

const VIBE_COLOR_PALETTES: Record<MissionVibe, VibeColorPalette> = {
  chill: {
    primary: '#C8A84E',
    secondary: '#E8D48B',
    glow: 'rgba(200, 168, 78, 0.55)',
    background: 'rgba(200, 168, 78, 0.2)',
    walked: '#B0ADA6',
    markerAccent: '#D1FAE5',
  },
  discovery: {
    primary: '#C8A84E',
    secondary: '#E8D48B',
    glow: 'rgba(200, 168, 78, 0.55)',
    background: 'rgba(200, 168, 78, 0.2)',
    walked: '#B0ADA6',
    markerAccent: '#FEF3C7',
  },
  workout: {
    primary: '#C8A84E',
    secondary: '#E8D48B',
    glow: 'rgba(200, 168, 78, 0.55)',
    background: 'rgba(200, 168, 78, 0.2)',
    walked: '#B0ADA6',
    markerAccent: '#FEE2E2',
  },
};

// ============================================================================
// STROKE CONFIGURATION – Optimised for Street-Level View
// ============================================================================

interface StrokeConfig {
  base: number;
  glow: number;
  background: number;
  walked: number;
}

const STROKE_WIDTHS: StrokeConfig = {
  base: 6, // Main route line (slightly thicker for street view)
  glow: 14, // Outer glow/halo
  background: 18, // Background shadow
  walked: 5, // Walked route
};

// ============================================================================
// ROUTE LAYER CONFIGURATION
// ============================================================================

export interface RouteLayerStyle {
  strokeColor: string;
  strokeWidth: number;
  lineCap: 'butt' | 'round' | 'square';
  lineJoin: 'miter' | 'round' | 'bevel';
  lineDashPattern?: number[];
  zIndex: number;
  opacity?: number;
}

export interface PremiumRouteStyle {
  background: RouteLayerStyle;
  glow: RouteLayerStyle;
  primary: RouteLayerStyle;
  animatedDash?: RouteLayerStyle;
}

// ============================================================================
// STYLE GENERATORS
// ============================================================================

/**
 * Get premium route styling – Glowing Gold active quest path
 */
export function getPremiumRouteStyle(_vibe: MissionVibe): PremiumRouteStyle {
  return {
    // Layer 1: Soft gold shadow (widest)
    background: {
      strokeColor: GOLD_ROUTE.background,
      strokeWidth: STROKE_WIDTHS.background,
      lineCap: 'round',
      lineJoin: 'round',
      zIndex: 100,
      opacity: 0.4,
    },

    // Layer 2: Gold glow halo
    glow: {
      strokeColor: GOLD_ROUTE.glow,
      strokeWidth: STROKE_WIDTHS.glow,
      lineCap: 'round',
      lineJoin: 'round',
      zIndex: 101,
      opacity: 0.65,
    },

    // Layer 3: Primary gold route (solid, vibrant)
    primary: {
      strokeColor: GOLD_ROUTE.primary,
      strokeWidth: STROKE_WIDTHS.base,
      lineCap: 'round',
      lineJoin: 'round',
      zIndex: 102,
      opacity: 1.0,
    },

    // Layer 4: Shimmer dash overlay
    animatedDash: {
      strokeColor: GOLD_ROUTE.dash,
      strokeWidth: STROKE_WIDTHS.base - 2,
      lineCap: 'round',
      lineJoin: 'round',
      lineDashPattern: [8, 12],
      zIndex: 103,
      opacity: 0.6,
    },
  };
}

/**
 * Get style for walked/completed route – Muted Grey
 */
export function getWalkedRouteStyle(_vibe: MissionVibe): PremiumRouteStyle {
  return {
    // Background shadow
    background: {
      strokeColor: GREY_WALKED.background,
      strokeWidth: STROKE_WIDTHS.walked + 4,
      lineCap: 'round',
      lineJoin: 'round',
      zIndex: 200,
      opacity: 0.4,
    },

    // Subtle grey glow
    glow: {
      strokeColor: GREY_WALKED.glow,
      strokeWidth: STROKE_WIDTHS.walked + 2,
      lineCap: 'round',
      lineJoin: 'round',
      zIndex: 201,
      opacity: 0.35,
    },

    // Primary walked route – muted grey
    primary: {
      strokeColor: GREY_WALKED.primary,
      strokeWidth: STROKE_WIDTHS.walked,
      lineCap: 'round',
      lineJoin: 'round',
      zIndex: 202,
      opacity: 0.85,
    },
  };
}

/**
 * Get style for preview routes (carousel selection) – Soft Gold
 */
export function getPreviewRouteStyle(_vibe: MissionVibe, isActive: boolean): PremiumRouteStyle {
  const opacity = isActive ? 1.0 : 0.5;

  return {
    background: {
      strokeColor: GOLD_ROUTE.background,
      strokeWidth: STROKE_WIDTHS.background,
      lineCap: 'round',
      lineJoin: 'round',
      zIndex: 50,
      opacity: opacity * 0.3,
    },

    glow: {
      strokeColor: GOLD_ROUTE.glow,
      strokeWidth: STROKE_WIDTHS.glow,
      lineCap: 'round',
      lineJoin: 'round',
      zIndex: 51,
      opacity: opacity * 0.5,
    },

    primary: {
      strokeColor: GOLD_ROUTE.primary,
      strokeWidth: STROKE_WIDTHS.base,
      lineCap: 'round',
      lineJoin: 'round',
      lineDashPattern: isActive ? undefined : [8, 8],
      zIndex: 52,
      opacity: opacity,
    },
  };
}

/**
 * Get color palette for a mission vibe
 */
export function getVibeColorPalette(vibe: MissionVibe): VibeColorPalette {
  return VIBE_COLOR_PALETTES[vibe];
}

/**
 * Get marker glow style for vibe – Gold unified
 */
export function getMarkerGlowStyle(_vibe: MissionVibe): {
  shadowColor: string;
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
} {
  return {
    shadowColor: GOLD_ROUTE.primary,
    shadowOpacity: 0.6,
    shadowRadius: 12,
    elevation: 8,
  };
}

// ============================================================================
// ANIMATION CONFIGURATIONS
// ============================================================================

export const ROUTE_ANIMATION_CONFIG = {
  fadeDuration: 300,
  colorTransitionDuration: 400,
  showDelay: 150,
  spring: {
    damping: 20,
    stiffness: 100,
  },
};

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

export function interpolateColor(
  color1: string,
  color2: string,
  progress: number
): string {
  const clamp = (val: number) => Math.max(0, Math.min(255, val));
  const r1 = parseInt(color1.slice(1, 3), 16);
  const g1 = parseInt(color1.slice(3, 5), 16);
  const b1 = parseInt(color1.slice(5, 7), 16);
  const r2 = parseInt(color2.slice(1, 3), 16);
  const g2 = parseInt(color2.slice(3, 5), 16);
  const b2 = parseInt(color2.slice(5, 7), 16);
  const r = Math.round(clamp(r1 + (r2 - r1) * progress));
  const g = Math.round(clamp(g1 + (g2 - g1) * progress));
  const b = Math.round(clamp(b1 + (b2 - b1) * progress));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function getAdaptiveStrokeWidth(
  baseWidth: number,
  zoomLevel: number
): number {
  const scaleFactor = Math.max(0.5, Math.min(2.0, zoomLevel / 15));
  return baseWidth * scaleFactor;
}
