/**
 * Dynamic Viewport Framing Utility
 *
 * Calculates the optimal map camera center based on the 'visible window'
 * of the screen — the vertical gap between top header/status bar and
 * bottom UI elements (quest carousel, tracking HUD, etc.).
 *
 * This ensures quest routes and destinations are perfectly centered in
 * the visible area, never hidden behind overlapping UI elements.
 */

import { Dimensions } from 'react-native';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

// ============================================================================
// TYPES
// ============================================================================

export interface UILayout {
  /** Height of the top header/status bar area in pixels */
  topInset: number;
  /** Height of the bottom UI panel in pixels (carousel, HUD, etc.) */
  bottomInset: number;
}

export interface ViewportWindow {
  /** Top edge of visible window (pixels from screen top) */
  top: number;
  /** Bottom edge of visible window (pixels from screen top) */
  bottom: number;
  /** Height of the visible window in pixels */
  height: number;
  /** Center Y of the visible window (pixels from screen top) */
  centerY: number;
  /** Ratio of visible area to total screen height */
  visibleRatio: number;
  /** Offset from screen center to visible center (pixels, positive = shifted up) */
  centerOffset: number;
  /** The ratio version of center offset for map calculations */
  centerOffsetRatio: number;
}

// ============================================================================
// PRESET LAYOUTS — UI configurations for different app states
// ============================================================================

/**
 * RELEASE POLISH: Tuned UI presets based on real-device testing.
 * Increased insets slightly to prevent quest markers and routes from
 * being clipped by top/bottom tactical overlays. Every quest element
 * should be perfectly framed in the 'safe zone' of the screen.
 */
export const UIPresets = {
  /** Idle map view with header only */
  idle: {
    topInset: 110, // Status bar + tactical command panel
    bottomInset: 0,
  },
  /** Quest carousel is showing (selection mode) */
  carousel: {
    topInset: 110,
    bottomInset: SCREEN_HEIGHT * 0.60, // Carousel covers ~60% from bottom — increased to push route higher
  },
  /** Active mission with tracking HUD */
  activeMission: {
    topInset: 120, // Nav HUD + status bar
    bottomInset: SCREEN_HEIGHT * 0.32, // Active panel + safe area — increased for breathing room
  },
  /** Discovery card shown at destination */
  discoveryCard: {
    topInset: 110,
    bottomInset: SCREEN_HEIGHT * 0.48, // Discovery card ~48% — slight increase
  },
  /** Navigation HUD during walking */
  navigationHUD: {
    topInset: 150, // Status bar + nav HUD card — increased to account for larger HUD
    bottomInset: SCREEN_HEIGHT * 0.28, // Bottom tracking bar
  },
} as const;

// ============================================================================
// CORE FUNCTIONS
// ============================================================================

/**
 * Calculate the visible viewport window based on UI layout
 *
 * @param layout - The current UI layout (top and bottom insets in pixels)
 * @returns ViewportWindow with all calculated measurements
 */
export function calculateViewportWindow(layout: UILayout): ViewportWindow {
  const screenHeight = Dimensions.get('window').height;

  const top = Math.max(layout.topInset, 0);
  const bottom = Math.max(screenHeight - layout.bottomInset, top + 50); // Min 50px visible
  const height = bottom - top;
  const centerY = top + height / 2;

  const screenCenterY = screenHeight / 2;
  const centerOffset = screenCenterY - centerY; // Positive = visible center is above screen center
  const centerOffsetRatio = centerOffset / screenHeight;
  const visibleRatio = height / screenHeight;

  return {
    top,
    bottom,
    height,
    centerY,
    visibleRatio,
    centerOffset,
    centerOffsetRatio,
  };
}

/**
 * Calculate the latitude/longitude offset needed to center content
 * in the visible viewport window.
 *
 * The map's coordinate center needs to be shifted so that the content
 * appears in the visible gap between UI elements.
 *
 * @param latitudeDelta - The current map's latitude delta (zoom level)
 * @param layout - The current UI layout
 * @returns The latitude offset to apply to the map center
 */
export function calculateLatitudeOffset(
  latitudeDelta: number,
  layout: UILayout,
): number {
  const viewport = calculateViewportWindow(layout);
  // Positive centerOffsetRatio means visible center is above screen center
  // So we need to shift map center UP (increase latitude) by this ratio of delta
  return latitudeDelta * viewport.centerOffsetRatio;
}

/**
 * Get the bottom ratio for calculateRegionForRoute based on the current UI state
 *
 * @param uiState - The current app UI state
 * @returns bottomRatio and topRatio for calculateRegionForRoute
 */
export function getViewportRatios(uiState: keyof typeof UIPresets): {
  bottomRatio: number;
  topRatio: number;
} {
  const preset = UIPresets[uiState];
  const screenHeight = Dimensions.get('window').height;

  return {
    bottomRatio: preset.bottomInset / screenHeight,
    topRatio: preset.topInset / screenHeight,
  };
}

/**
 * Calculate a smooth transition between two viewport states
 * Useful for animating between carousel open/close
 *
 * @param from - Starting UI layout
 * @param to - Target UI layout
 * @param progress - Animation progress (0 to 1)
 * @returns Interpolated UILayout
 */
export function interpolateLayout(
  from: UILayout,
  to: UILayout,
  progress: number,
): UILayout {
  const t = Math.max(0, Math.min(1, progress));
  return {
    topInset: from.topInset + (to.topInset - from.topInset) * t,
    bottomInset: from.bottomInset + (to.bottomInset - from.bottomInset) * t,
  };
}

export default {
  calculateViewportWindow,
  calculateLatitudeOffset,
  getViewportRatios,
  interpolateLayout,
  UIPresets,
};
