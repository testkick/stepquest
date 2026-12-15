/**
 * ============================================================================
 * 🗺️ TACTICAL MINI-MAP – High-Tech Route Preview for Mission Cards
 * ============================================================================
 *
 * SVG-based tactical path preview embedded within carousel mission cards.
 * Renders a stylized route from the user's current location to the mission
 * objective with glowing gold lines on a high-contrast dark background.
 *
 * PERFORMANCE FIXES (v3 – Carousel Stability Overhaul):
 * – LIGHTWEIGHT MODE for unfocused cards: renders only background + route +
 *   essential markers (~12 SVG elements vs ~60+ in full mode)
 * – Full chrome (grid, ticks, compass, coordinates) only for focused card
 * – Scan lines REMOVED: saved ~32 SVG elements per instance
 * – Grid reduced to 4×4 (was 6×6): saves even more SVG elements
 * – onLayout measures ONCE only: prevents re-renders during FlatList scroll
 * – Stable onLayout callback (no svgWidth dependency): prevents ref recreation
 * – Path simplification capped at 25 points (was 40) for faster SVG parsing
 * – Route path layers reduced from 4 to 2 in lightweight mode
 */

import React, { useMemo, useRef, useState, useCallback } from 'react';
import { View, StyleSheet, Text, LayoutChangeEvent } from 'react-native';
import Svg, {
  Path,
  Circle,
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Line,
  Rect,
  Polygon,
  Text as SvgText,
} from 'react-native-svg';
import { Colors } from '@/constants/theme';
import { LatLng } from '@/utils/coordinateFirewall';

// ============================================================================
// TYPES
// ============================================================================

interface TacticalMiniMapProps {
  /** User's current location */
  userLocation: LatLng | null | undefined;
  /** Mission destination coordinate */
  destinationCoordinate: {
    latitude: number;
    longitude: number;
  } | null | undefined;
  /** Optional street path coordinates for detailed route */
  streetPath?: { latitude: number; longitude: number }[] | null;
  /** Estimated distance string (e.g., "1.2 km") */
  distanceLabel?: string;
  /** Height of the mini-map preview */
  height?: number;
  /** Whether this card is the active/focused card */
  isFocused?: boolean;
  /** Mission vibe for accent color hints */
  vibeColor?: string;
}

// ============================================================================
// CONSTANTS
// ============================================================================

const PADDING = 20;
const MARKER_RADIUS = 5;
const DEST_MARKER_SIZE = 7;
/** Primary grid divisions for focused mode */
const GRID_LINES_FOCUSED = 6;
/** Lighter grid for unfocused mode */
const GRID_LINES_LIGHT = 3;
/** Accent grid lines at thirds */
const GRID_ACCENT_STEP = 2;
const MIN_PATH_POINTS = 2;
const DEFAULT_SVG_WIDTH = 300;
/** Max path points – reduced from 40 for faster SVG parsing during scroll */
const MAX_PATH_POINTS_FOCUSED = 35;
const MAX_PATH_POINTS_LIGHT = 20;

// Tactical color palette – Operative Gold on Near-Black
// Boosted visibility: clearer grid, stronger glow, premium radar aesthetic
const TACTICAL = {
  bg: '#07070E',
  bgGradientTop: '#0A0A16',
  bgGradientBottom: '#050508',
  // Grids – boosted for clear tactical grid visibility
  gridFine: 'rgba(200, 168, 78, 0.13)',
  gridMid: 'rgba(200, 168, 78, 0.22)',
  gridAccent: 'rgba(200, 168, 78, 0.35)',
  // Route layers – stronger glow for premium radar look
  pathOuterGlow: 'rgba(200, 168, 78, 0.25)',
  pathMidGlow: 'rgba(200, 168, 78, 0.55)',
  pathCore: Colors.gold,
  pathLight: Colors.goldLight,
  // Markers
  userDot: Colors.gold,
  userPulse: 'rgba(200, 168, 78, 0.20)',
  userGlow: 'rgba(200, 168, 78, 0.50)',
  destCore: Colors.gold,
  destGlow: 'rgba(200, 168, 78, 0.55)',
  destRing: 'rgba(200, 168, 78, 0.22)',
  // UI chrome
  labelBg: 'rgba(200, 168, 78, 0.15)',
  labelText: Colors.goldLight,
  labelBorder: 'rgba(200, 168, 78, 0.35)',
  border: 'rgba(200, 168, 78, 0.30)',
  borderHighlight: 'rgba(200, 168, 78, 0.65)',
  tickMark: 'rgba(200, 168, 78, 0.40)',
  compassText: 'rgba(200, 168, 78, 0.75)',
  coordText: 'rgba(200, 168, 78, 0.50)',
};

// ============================================================================
// INSTANCE ID COUNTER – Guarantees unique SVG element IDs per component
// ============================================================================
let _instanceCounter = 0;

// ============================================================================
// UTILITIES
// ============================================================================

function isValidCoord(coord: { latitude: number; longitude: number } | null | undefined): boolean {
  if (!coord) return false;
  const { latitude, longitude } = coord;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  if (Math.abs(latitude) < 0.0001 && Math.abs(longitude) < 0.0001) return false;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return false;
  return true;
}

function projectToViewport(
  coords: { latitude: number; longitude: number }[],
  width: number,
  height: number,
  padding: number
): { x: number; y: number }[] {
  if (coords.length === 0) return [];

  const lats = coords.map(c => c.latitude);
  const lngs = coords.map(c => c.longitude);

  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);

  const latRange = maxLat - minLat || 0.001;
  const lngRange = maxLng - minLng || 0.001;

  const viewW = Math.max(width - padding * 2, 1);
  const viewH = Math.max(height - padding * 2, 1);
  const scale = Math.min(viewW / lngRange, viewH / latRange) * 0.85;

  const centerX = width / 2;
  const centerY = height / 2;
  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;

  return coords.map(c => ({
    x: centerX + (c.longitude - centerLng) * scale,
    y: centerY - (c.latitude - centerLat) * scale,
  }));
}

function simplifyPath(
  points: { x: number; y: number }[],
  maxPoints: number = 35
): { x: number; y: number }[] {
  if (points.length <= maxPoints) return points;
  const step = Math.max(1, Math.floor(points.length / maxPoints));
  const simplified: { x: number; y: number }[] = [points[0]!];
  for (let i = step; i < points.length - 1; i += step) {
    const pt = points[i];
    if (pt) simplified.push(pt);
  }
  const last = points[points.length - 1];
  if (last) simplified.push(last);
  return simplified;
}

function generateSmoothPath(points: { x: number; y: number }[]): string | null {
  if (points.length < 2) return null;
  for (const pt of points) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return null;
  }

  const first = points[0]!;
  const last = points[points.length - 1]!;

  if (points.length === 2) {
    return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)} L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  }

  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;

  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const next = points[i + 1]!;
    const cpX = curr.x;
    const cpY = curr.y;
    const endX = (curr.x + next.x) / 2;
    const endY = (curr.y + next.y) / 2;

    if (i === 1) {
      d += ` L ${((prev.x + curr.x) / 2).toFixed(1)} ${((prev.y + curr.y) / 2).toFixed(1)}`;
    }
    d += ` Q ${cpX.toFixed(1)} ${cpY.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`;
  }

  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

/** Format a coordinate value to tactical readout format */
function fmtCoord(val: number | undefined): string {
  if (val === undefined || !Number.isFinite(val)) return '---';
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const min = ((abs - deg) * 60).toFixed(2);
  return `${deg}°${min}'`;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const TacticalMiniMap: React.FC<TacticalMiniMapProps> = React.memo(({
  userLocation,
  destinationCoordinate,
  streetPath,
  distanceLabel,
  height = 140,
  isFocused = false,
  vibeColor,
}) => {
  // -----------------------------------------------------------------------
  // UNIQUE INSTANCE ID
  // -----------------------------------------------------------------------
  const instanceIdRef = useRef<string | null>(null);
  if (instanceIdRef.current === null) {
    _instanceCounter += 1;
    instanceIdRef.current = `tmm${_instanceCounter}`;
  }
  const id = instanceIdRef.current;
  const bgGradId = `bgGrad_${id}`;
  const destGradId = `destGrad_${id}`;
  const userGradId = `userGrad_${id}`;

  // -----------------------------------------------------------------------
  // LAYOUT MEASUREMENT – SINGLE SHOT ONLY
  // -----------------------------------------------------------------------
  const [svgWidth, setSvgWidth] = useState(DEFAULT_SVG_WIDTH);
  const hasLayoutRef = useRef(false);
  const lastMeasuredWidthRef = useRef(DEFAULT_SVG_WIDTH);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    if (width <= 0) return;
    const rounded = Math.floor(width);
    if (!hasLayoutRef.current) {
      hasLayoutRef.current = true;
      lastMeasuredWidthRef.current = rounded;
      setSvgWidth(rounded);
    }
  }, []);

  const SVG_WIDTH = svgWidth;
  const SVG_HEIGHT = height;

  // -----------------------------------------------------------------------
  // GRID LINES – Adaptive: full grid when focused, minimal when not
  // -----------------------------------------------------------------------
  const gridLines = useMemo(() => {
    const gridCount = isFocused ? GRID_LINES_FOCUSED : GRID_LINES_LIGHT;
    const horizontal: { y: number; key: string; isAccent: boolean }[] = [];
    const vertical: { x: number; key: string; isAccent: boolean }[] = [];
    for (let i = 0; i < gridCount; i++) {
      const isAccent = isFocused && (i % GRID_ACCENT_STEP === (GRID_ACCENT_STEP - 1));
      horizontal.push({
        y: (SVG_HEIGHT / (gridCount + 1)) * (i + 1),
        key: `h${i}`,
        isAccent,
      });
      vertical.push({
        x: (SVG_WIDTH / (gridCount + 1)) * (i + 1),
        key: `v${i}`,
        isAccent,
      });
    }
    return { horizontal, vertical };
  }, [SVG_WIDTH, SVG_HEIGHT, isFocused]);

  // -----------------------------------------------------------------------
  // BORDER TICK MARKS – Only rendered when focused for performance
  // -----------------------------------------------------------------------
  const tickMarks = useMemo(() => {
    if (!isFocused) return [];
    const ticks: { x1: number; y1: number; x2: number; y2: number; key: string }[] = [];
    const TICK_SPACING = 20;
    const TICK_LEN = 3;

    for (let x = TICK_SPACING; x < SVG_WIDTH - TICK_LEN; x += TICK_SPACING) {
      ticks.push({ x1: x, y1: 0, x2: x, y2: TICK_LEN, key: `tt${x}` });
      ticks.push({ x1: x, y1: SVG_HEIGHT, x2: x, y2: SVG_HEIGHT - TICK_LEN, key: `tb${x}` });
    }
    for (let y = TICK_SPACING; y < SVG_HEIGHT - TICK_LEN; y += TICK_SPACING) {
      ticks.push({ x1: 0, y1: y, x2: TICK_LEN, y2: y, key: `tl${y}` });
      ticks.push({ x1: SVG_WIDTH, y1: y, x2: SVG_WIDTH - TICK_LEN, y2: y, key: `tr${y}` });
    }
    return ticks;
  }, [SVG_WIDTH, SVG_HEIGHT, isFocused]);

  // -----------------------------------------------------------------------
  // ROUTE DATA – Adaptive simplification based on focus state
  // -----------------------------------------------------------------------
  const routeData = useMemo(() => {
    const hasDestination = isValidCoord(destinationCoordinate);
    if (!hasDestination) return null;

    const hasUserLocation = isValidCoord(userLocation);

    let originCoord: { latitude: number; longitude: number };
    let isSyntheticOrigin = false;

    if (hasUserLocation && userLocation) {
      originCoord = { latitude: userLocation.latitude, longitude: userLocation.longitude };
    } else {
      originCoord = {
        latitude: destinationCoordinate!.latitude + 0.005,
        longitude: destinationCoordinate!.longitude - 0.005,
      };
      isSyntheticOrigin = true;
    }

    let coords: { latitude: number; longitude: number }[];

    if (!isSyntheticOrigin && streetPath && streetPath.length >= MIN_PATH_POINTS) {
      const validPath = streetPath.filter(c => isValidCoord(c));
      if (validPath.length >= MIN_PATH_POINTS) {
        coords = validPath;
      } else {
        coords = [originCoord, destinationCoordinate!];
      }
    } else {
      coords = [originCoord, destinationCoordinate!];
    }

    const projected = projectToViewport(coords, SVG_WIDTH, SVG_HEIGHT, PADDING);
    if (projected.length < 2) return null;

    const maxPts = isFocused ? MAX_PATH_POINTS_FOCUSED : MAX_PATH_POINTS_LIGHT;
    const simplified = simplifyPath(projected, maxPts);
    const pathD = generateSmoothPath(simplified);
    if (!pathD) return null;

    const userPoint = projected[0]!;
    const destPoint = projected[projected.length - 1]!;

    if (
      !Number.isFinite(userPoint.x) || !Number.isFinite(userPoint.y) ||
      !Number.isFinite(destPoint.x) || !Number.isFinite(destPoint.y)
    ) {
      return null;
    }

    return { pathD, userPoint, destPoint, isSyntheticOrigin };
  }, [userLocation, destinationCoordinate, streetPath, SVG_WIDTH, SVG_HEIGHT, isFocused]);

  // -----------------------------------------------------------------------
  // COORDINATE READOUT (for corner text) – only when focused
  // -----------------------------------------------------------------------
  const coordReadout = useMemo(() => {
    if (!isFocused) return null;
    const coord = destinationCoordinate ?? userLocation;
    if (!isValidCoord(coord)) return null;
    return {
      lat: fmtCoord(coord!.latitude),
      lng: fmtCoord(coord!.longitude),
      latDir: (coord!.latitude >= 0 ? 'N' : 'S'),
      lngDir: (coord!.longitude >= 0 ? 'E' : 'W'),
    };
  }, [destinationCoordinate, userLocation, isFocused]);

  // -----------------------------------------------------------------------
  // SHARED SVG CHROME – Adaptive: full chrome when focused, minimal when not
  // -----------------------------------------------------------------------
  const renderChrome = () => (
    <>
      {/* Primary grid */}
      {gridLines.horizontal.map(({ y, key, isAccent }) => (
        <Line
          key={key}
          x1="0"
          y1={y}
          x2={SVG_WIDTH}
          y2={y}
          stroke={isAccent ? TACTICAL.gridMid : TACTICAL.gridFine}
          strokeWidth={isAccent ? 0.8 : 0.5}
        />
      ))}
      {gridLines.vertical.map(({ x, key, isAccent }) => (
        <Line
          key={key}
          x1={x}
          y1="0"
          x2={x}
          y2={SVG_HEIGHT}
          stroke={isAccent ? TACTICAL.gridMid : TACTICAL.gridFine}
          strokeWidth={isAccent ? 0.8 : 0.5}
        />
      ))}

      {/* Accent center crosshair – only when focused */}
      {isFocused && (
        <>
          <Line
            x1={SVG_WIDTH / 2 - 16}
            y1={SVG_HEIGHT / 2}
            x2={SVG_WIDTH / 2 + 16}
            y2={SVG_HEIGHT / 2}
            stroke={TACTICAL.gridAccent}
            strokeWidth={0.6}
            strokeDasharray="3,3"
          />
          <Line
            x1={SVG_WIDTH / 2}
            y1={SVG_HEIGHT / 2 - 16}
            x2={SVG_WIDTH / 2}
            y2={SVG_HEIGHT / 2 + 16}
            stroke={TACTICAL.gridAccent}
            strokeWidth={0.6}
            strokeDasharray="3,3"
          />
        </>
      )}

      {/* Border tick marks – only when focused */}
      {tickMarks.map(t => (
        <Line
          key={t.key}
          x1={t.x1}
          y1={t.y1}
          x2={t.x2}
          y2={t.y2}
          stroke={TACTICAL.tickMark}
          strokeWidth={0.8}
        />
      ))}

      {/* Compass N indicator – only when focused */}
      {isFocused && (
        <SvgText
          x={SVG_WIDTH - 10}
          y={14}
          fontSize="7"
          fontWeight="900"
          fill={TACTICAL.compassText}
          textAnchor="end"
          letterSpacing={1}
        >
          N↑
        </SvgText>
      )}

      {/* Coordinate readout – only when focused */}
      {coordReadout && (
        <>
          <SvgText
            x={SVG_WIDTH - 6}
            y={SVG_HEIGHT - 14}
            fontSize="5.5"
            fontWeight="700"
            fill={TACTICAL.coordText}
            textAnchor="end"
            letterSpacing={0.5}
          >
            {coordReadout.lat}{coordReadout.latDir}
          </SvgText>
          <SvgText
            x={SVG_WIDTH - 6}
            y={SVG_HEIGHT - 6}
            fontSize="5.5"
            fontWeight="700"
            fill={TACTICAL.coordText}
            textAnchor="end"
            letterSpacing={0.5}
          >
            {coordReadout.lng}{coordReadout.lngDir}
          </SvgText>
        </>
      )}
    </>
  );

  // -----------------------------------------------------------------------
  // NO DATA STATE
  // -----------------------------------------------------------------------
  if (!routeData) {
    return (
      <View
        style={[styles.container, { height }, isFocused && styles.containerFocused]}
        onLayout={onLayout}
      >
        <Svg
          width={SVG_WIDTH}
          height={SVG_HEIGHT}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        >
          <Defs>
            <SvgLinearGradient id={bgGradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={TACTICAL.bgGradientTop} stopOpacity="1" />
              <Stop offset="1" stopColor={TACTICAL.bgGradientBottom} stopOpacity="1" />
            </SvgLinearGradient>
          </Defs>

          <Rect x="0" y="0" width={SVG_WIDTH} height={SVG_HEIGHT} fill={`url(#${bgGradId})`} />
          {renderChrome()}

          {/* Pulsing acquisition reticle */}
          <Circle
            cx={SVG_WIDTH / 2}
            cy={SVG_HEIGHT / 2}
            r={14}
            fill="none"
            stroke={TACTICAL.gridAccent}
            strokeWidth={0.8}
            strokeDasharray="4,4"
          />
          <Circle
            cx={SVG_WIDTH / 2}
            cy={SVG_HEIGHT / 2}
            r={6}
            fill="none"
            stroke={TACTICAL.gridMid}
            strokeWidth={0.8}
          />
          <Circle
            cx={SVG_WIDTH / 2}
            cy={SVG_HEIGHT / 2}
            r={1.5}
            fill={TACTICAL.gridAccent}
          />
        </Svg>

        <View style={styles.noDataLabel}>
          <Text style={styles.noDataText}>ACQUIRING TARGET</Text>
        </View>

        {/* Corner brackets – only when focused */}
        {isFocused && (
          <>
            <View style={[styles.cornerBracket, styles.cornerTopLeft]} />
            <View style={[styles.cornerBracket, styles.cornerTopRight]} />
            <View style={[styles.cornerBracket, styles.cornerBottomLeft]} />
            <View style={[styles.cornerBracket, styles.cornerBottomRight]} />
          </>
        )}
      </View>
    );
  }

  const { pathD, userPoint, destPoint } = routeData;
  const routeLabel = routeData.isSyntheticOrigin ? 'TARGET ACQUIRED' : 'ROUTE PREVIEW';

  // -----------------------------------------------------------------------
  // FULL TACTICAL ROUTE PREVIEW
  // Focused: 4 path layers + full markers + full chrome (~60 SVG elements)
  // Unfocused: 2 path layers + minimal markers + light chrome (~15 SVG elements)
  // -----------------------------------------------------------------------
  return (
    <View
      style={[styles.container, { height }, isFocused && styles.containerFocused]}
      onLayout={onLayout}
    >
      <Svg
        width={SVG_WIDTH}
        height={SVG_HEIGHT}
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
      >
        <Defs>
          <SvgLinearGradient id={bgGradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={TACTICAL.bgGradientTop} stopOpacity="1" />
            <Stop offset="1" stopColor={TACTICAL.bgGradientBottom} stopOpacity="1" />
          </SvgLinearGradient>
          {isFocused && (
            <>
              <SvgLinearGradient id={destGradId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={Colors.goldLight} stopOpacity="1" />
                <Stop offset="1" stopColor={Colors.gold} stopOpacity="1" />
              </SvgLinearGradient>
              <SvgLinearGradient id={userGradId} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={Colors.goldLight} stopOpacity="1" />
                <Stop offset="1" stopColor={Colors.gold} stopOpacity="1" />
              </SvgLinearGradient>
            </>
          )}
        </Defs>

        {/* Background */}
        <Rect x="0" y="0" width={SVG_WIDTH} height={SVG_HEIGHT} fill={`url(#${bgGradId})`} />

        {/* Grid + chrome */}
        {renderChrome()}

        {/* ── ROUTE PATH ────────────────────────────────────────────── */}

        {/* Outer glow – always rendered */}
        <Path
          d={pathD}
          stroke={TACTICAL.pathOuterGlow}
          strokeWidth={isFocused ? 18 : 12}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.65}
        />

        {/* Mid glow – only when focused for performance */}
        {isFocused && (
          <Path
            d={pathD}
            stroke={TACTICAL.pathMidGlow}
            strokeWidth={7}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.75}
          />
        )}

        {/* Core dashed gold route – always rendered */}
        <Path
          d={pathD}
          stroke={TACTICAL.pathCore}
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="10,5"
          opacity={1}
        />

        {/* Highlight shimmer – only when focused */}
        {isFocused && (
          <Path
            d={pathD}
            stroke={TACTICAL.pathLight}
            strokeWidth={1.2}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="6,14"
            opacity={0.80}
          />
        )}

        {/* ── USER ORIGIN MARKER ──────────────────────────────────────── */}

        {/* Outer pulse ring – only when focused */}
        {isFocused && (
          <Circle
            cx={userPoint.x}
            cy={userPoint.y}
            r={MARKER_RADIUS + 7}
            fill={TACTICAL.userPulse}
            opacity={0.5}
          />
        )}
        {/* Mid ring – only when focused */}
        {isFocused && (
          <Circle
            cx={userPoint.x}
            cy={userPoint.y}
            r={MARKER_RADIUS + 3}
            fill="none"
            stroke={TACTICAL.userGlow}
            strokeWidth={0.8}
            opacity={0.8}
          />
        )}
        {/* Core dot – always rendered */}
        <Circle
          cx={userPoint.x}
          cy={userPoint.y}
          r={MARKER_RADIUS}
          fill={isFocused ? `url(#${userGradId})` : TACTICAL.userDot}
          opacity={1}
        />
        {/* Center pin */}
        <Circle
          cx={userPoint.x}
          cy={userPoint.y}
          r={1.5}
          fill={TACTICAL.bg}
          opacity={1}
        />

        {/* ── DESTINATION MARKER ─────────────────────────────────────── */}

        {/* Outer range ring – only when focused */}
        {isFocused && (
          <Circle
            cx={destPoint.x}
            cy={destPoint.y}
            r={DEST_MARKER_SIZE + 9}
            fill={TACTICAL.destRing}
            opacity={0.5}
          />
        )}
        {/* Mid range ring – only when focused */}
        {isFocused && (
          <Circle
            cx={destPoint.x}
            cy={destPoint.y}
            r={DEST_MARKER_SIZE + 5}
            fill="none"
            stroke={TACTICAL.destGlow}
            strokeWidth={0.8}
            strokeDasharray="3,3"
            opacity={0.8}
          />
        )}
        {/* Inner glow fill – only when focused */}
        {isFocused && (
          <Circle
            cx={destPoint.x}
            cy={destPoint.y}
            r={DEST_MARKER_SIZE + 2}
            fill={TACTICAL.destGlow}
            opacity={0.25}
          />
        )}

        {/* Diamond shape – always rendered */}
        <Polygon
          points={[
            `${destPoint.x.toFixed(1)},${(destPoint.y - DEST_MARKER_SIZE).toFixed(1)}`,
            `${(destPoint.x + DEST_MARKER_SIZE).toFixed(1)},${destPoint.y.toFixed(1)}`,
            `${destPoint.x.toFixed(1)},${(destPoint.y + DEST_MARKER_SIZE).toFixed(1)}`,
            `${(destPoint.x - DEST_MARKER_SIZE).toFixed(1)},${destPoint.y.toFixed(1)}`,
          ].join(' ')}
          fill={isFocused ? `url(#${destGradId})` : TACTICAL.destCore}
          stroke={Colors.goldLight}
          strokeWidth={1}
          opacity={1}
        />
        {/* Diamond center dot */}
        <Circle
          cx={destPoint.x}
          cy={destPoint.y}
          r={1.5}
          fill={TACTICAL.bg}
          opacity={1}
        />

        {/* Crosshair lines – only when focused */}
        {isFocused && (
          <>
            <Line
              x1={destPoint.x - DEST_MARKER_SIZE - 4}
              y1={destPoint.y}
              x2={destPoint.x - DEST_MARKER_SIZE - 10}
              y2={destPoint.y}
              stroke={TACTICAL.destGlow}
              strokeWidth={0.8}
              opacity={0.7}
            />
            <Line
              x1={destPoint.x + DEST_MARKER_SIZE + 4}
              y1={destPoint.y}
              x2={destPoint.x + DEST_MARKER_SIZE + 10}
              y2={destPoint.y}
              stroke={TACTICAL.destGlow}
              strokeWidth={0.8}
              opacity={0.7}
            />
            <Line
              x1={destPoint.x}
              y1={destPoint.y - DEST_MARKER_SIZE - 4}
              x2={destPoint.x}
              y2={destPoint.y - DEST_MARKER_SIZE - 10}
              stroke={TACTICAL.destGlow}
              strokeWidth={0.8}
              opacity={0.7}
            />
            <Line
              x1={destPoint.x}
              y1={destPoint.y + DEST_MARKER_SIZE + 4}
              x2={destPoint.x}
              y2={destPoint.y + DEST_MARKER_SIZE + 10}
              stroke={TACTICAL.destGlow}
              strokeWidth={0.8}
              opacity={0.7}
            />
          </>
        )}
      </Svg>

      {/* Distance label */}
      {distanceLabel ? (
        <View style={styles.distanceLabel}>
          <Text style={styles.distanceLabelText}>{distanceLabel}</Text>
        </View>
      ) : null}

      {/* Route/target label */}
      <View style={styles.routeLabel}>
        <Text style={styles.routeLabelText}>{routeLabel}</Text>
      </View>

      {/* Corner brackets – only when focused */}
      {isFocused && (
        <>
          <View style={[styles.cornerBracket, styles.cornerTopLeft]} pointerEvents="none" />
          <View style={[styles.cornerBracket, styles.cornerTopRight]} pointerEvents="none" />
          <View style={[styles.cornerBracket, styles.cornerBottomLeft]} pointerEvents="none" />
          <View style={[styles.cornerBracket, styles.cornerBottomRight]} pointerEvents="none" />
        </>
      )}
    </View>
  );
}, (prevProps, nextProps) => {
  if (prevProps.isFocused !== nextProps.isFocused) return false;
  if (prevProps.distanceLabel !== nextProps.distanceLabel) return false;
  if (prevProps.height !== nextProps.height) return false;
  if (prevProps.vibeColor !== nextProps.vibeColor) return false;

  const pu = prevProps.userLocation;
  const nu = nextProps.userLocation;
  if (pu == null && nu == null) { /* equal */ }
  else if (pu == null || nu == null) return false;
  else if (pu.latitude !== nu.latitude || pu.longitude !== nu.longitude) return false;

  const pd = prevProps.destinationCoordinate;
  const nd = nextProps.destinationCoordinate;
  if (pd == null && nd == null) { /* equal */ }
  else if (pd == null || nd == null) return false;
  else if (pd.latitude !== nd.latitude || pd.longitude !== nd.longitude) return false;

  const prevLen = prevProps.streetPath?.length ?? 0;
  const nextLen = nextProps.streetPath?.length ?? 0;
  if (prevLen !== nextLen) return false;

  return true;
});

TacticalMiniMap.displayName = 'TacticalMiniMap';

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: TACTICAL.bg,
    borderWidth: 1,
    borderColor: TACTICAL.border,
    // Subtle gold glow on container
    shadowColor: '#C8A84E',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  containerFocused: {
    borderColor: TACTICAL.borderHighlight,
    borderWidth: 1.5,
    shadowColor: '#C8A84E',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  noDataLabel: {
    position: 'absolute',
    bottom: 8,
    left: '50%',
    transform: [{ translateX: -58 }],
    backgroundColor: 'rgba(200, 168, 78, 0.10)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.30)',
  },
  noDataText: {
    color: 'rgba(200, 168, 78, 0.70)',
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  distanceLabel: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: 'rgba(200, 168, 78, 0.18)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.40)',
  },
  distanceLabelText: {
    color: Colors.goldLight,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  routeLabel: {
    position: 'absolute',
    top: 7,
    left: 8,
    backgroundColor: 'rgba(200, 168, 78, 0.12)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.25)',
  },
  routeLabelText: {
    color: 'rgba(200, 168, 78, 0.75)',
    fontSize: 6.5,
    fontWeight: '900',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  cornerBracket: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderColor: 'rgba(200, 168, 78, 0.65)',
  },
  cornerTopLeft: {
    top: 5,
    left: 5,
    borderTopWidth: 2,
    borderLeftWidth: 2,
  },
  cornerTopRight: {
    top: 5,
    right: 5,
    borderTopWidth: 2,
    borderRightWidth: 2,
  },
  cornerBottomLeft: {
    bottom: 5,
    left: 5,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
  },
  cornerBottomRight: {
    bottom: 5,
    right: 5,
    borderBottomWidth: 2,
    borderRightWidth: 2,
  },
});
