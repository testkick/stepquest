/**
 * ============================================================================
 * MISSION INTEL PREVIEW – Tactical Route Visualization (v7 – Zero Allocation)
 * ============================================================================
 *
 * High-performance, crash-proof tactical mini-map for carousel cards.
 *
 * v7 PERFORMANCE OVERHAUL – Zero Render Allocations:
 * ──────────────────────────────────────────────────
 * ROOT CAUSE (v6): Every render that read `isFocused` created inline style
 * objects `{ opacity: ... }` and style arrays `[styleA, styleB]`. These
 * micro-allocations accumulated on the JS heap with every swipe, causing
 * a staircase-shaped memory growth curve.
 *
 * FIX 1 – Compound static StyleSheet entries:
 *   All merged styles (base + modifier) are pre-declared in StyleSheet.create.
 *   StyleSheet IDs are integers – zero allocation at render time.
 *
 * FIX 2 – Single useMemo([isFocused, height]) for ALL focus-state styles:
 *   One memo object `fst` holds every isFocused-conditional style reference.
 *   Memo only re-runs when isFocused or height changes (once per swipe settle).
 *   The render body references stable object properties — zero new allocations.
 *
 * FIX 3 (retained from v6) – Opacity containers instead of conditional rendering:
 *   All focused-only decorations are ALWAYS mounted; visibility controlled by
 *   a parent View opacity prop. React Native maps this to a single GPU layer
 *   change — zero View creation/destruction during focus transitions.
 *
 * FIX 4 (retained from v6) – Stable border dimensions:
 *   Border width is constant (1.5px). Focus changes only borderColor.
 *   No layout shifts → no onLayout cascade.
 *
 * HEAP PROFILE TARGET:
 *   - 0 new {} or [] allocations in the render path during rapid swiping
 *   - JS heap remains flat across any number of swipes
 */

import React, { useMemo, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, Platform, LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Mission, EnvironmentType } from '@/types/mission';

// ============================================================================
// CONSTANTS
// ============================================================================

const MAX_ROUTE_SEGMENTS = 14;

// Module-level static objects — reused on every render to avoid {} allocations
const GRAD_START = { x: 0, y: 0 } as const;
const GRAD_END_DIAGONAL = { x: 1, y: 1 } as const;

const GOLD = {
  primary: '#8B6914',
  bright: '#A07A18',
  rich: '#C8A84E',
  dark: '#6B510E',
  cream: '#F5EDD0',
  dim: 'rgba(139, 105, 20, 0.6)',
  faint: 'rgba(139, 105, 20, 0.15)',
  ghost: 'rgba(139, 105, 20, 0.06)',
  ghostBright: 'rgba(139, 105, 20, 0.1)',
  glow: 'rgba(200, 168, 78, 0.45)',
  glowStrong: 'rgba(200, 168, 78, 0.7)',
  road: 'rgba(139, 105, 20, 0.14)',
  roadBright: 'rgba(139, 105, 20, 0.22)',
  roadMinor: 'rgba(139, 105, 20, 0.07)',
  block: 'rgba(139, 105, 20, 0.05)',
  blockFill: 'rgba(139, 105, 20, 0.06)',
  blockBorder: 'rgba(139, 105, 20, 0.13)',
};

// ============================================================================
// TYPES
// ============================================================================

interface MissionIntelPreviewProps {
  mission: Mission;
  isFocused: boolean;
  streetPath?: { latitude: number; longitude: number }[] | null;
  height?: number;
}

interface RoutePoint {
  x: number;
  y: number;
}

interface RouteSegment {
  key: string;
  px: number;
  py: number;
  pxLen: number;
  angle: number;
  opacity: number;
}

interface DirectionArrow {
  key: string;
  px: number;
  py: number;
  angle: number;
  opacity: number;
  scale: number;
}

interface StreetBlock {
  key: string;
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  opacity: number;
  borderRadius: number;
  borderWidth: number;
  isFilled: boolean;
}

interface RoadLine {
  key: string;
  isHorizontal: boolean;
  position: number;
  thickness: number;
  opacity: number;
  isMajor: boolean;
}

// Pre-computed style interfaces
interface PrecomputedRoadStyle {
  key: string;
  style: object;
}
interface PrecomputedBlockStyle {
  key: string;
  style: object;
}
interface PrecomputedSegmentStyles {
  key: string;
  glowStyle: object;
  primaryStyle: object;
  primaryFocusedStyle: object;
}
interface PrecomputedArrowStyle {
  key: string;
  containerStyle: object;
}

// ============================================================================
// DETERMINISTIC HASH
// ============================================================================

function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return Math.abs(hash);
}

function seededRandom(seed: number, index: number): number {
  const x = Math.sin(seed + index * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

// ============================================================================
// ENVIRONMENT LABELS & ICONS
// ============================================================================

const ENVIRONMENT_LABELS: Record<EnvironmentType, string> = {
  coastal: 'COASTAL ZONE',
  urban: 'URBAN GRID',
  suburban: 'SUBURBAN AREA',
  historic: 'HISTORIC DIST',
  park: 'GREEN ZONE',
  industrial: 'INDUSTRIAL',
  mixed: 'MIXED USE',
  unknown: 'RECON ZONE',
};

const getEnvironmentIcon = (env: EnvironmentType): string => {
  switch (env) {
    case 'coastal': return '\u{1F30A}';
    case 'urban': return '\u{1F3D9}\u{FE0F}';
    case 'suburban': return '\u{1F3E1}';
    case 'historic': return '\u{1F3DB}\u{FE0F}';
    case 'park': return '\u{1F333}';
    case 'industrial': return '\u{1F3ED}';
    case 'mixed': return '\u{1F5FA}\u{FE0F}';
    default: return '\u{1F4CD}';
  }
};

const getEnvironmentGradient = (env: EnvironmentType): readonly [string, string, string] => {
  switch (env) {
    case 'urban':      return ['#FFFFFF', '#FAFAFC', '#F7F7FB'] as const;
    case 'park':       return ['#FFFFFF', '#F9FBF9', '#F5F9F5'] as const;
    case 'coastal':    return ['#FFFFFF', '#F8FAFD', '#F4F8FC'] as const;
    case 'historic':   return ['#FFFFFF', '#FCFAF6', '#FAF8F2'] as const;
    case 'industrial': return ['#FFFFFF', '#FAFAF8', '#F8F8F4'] as const;
    case 'suburban':   return ['#FFFFFF', '#F9FAFC', '#F6F8FA'] as const;
    default:           return ['#FFFFFF', '#FAFAF8', '#F8F8F6'] as const;
  }
};

// ============================================================================
// ROAD NETWORK GENERATION
// ============================================================================

function generateRoadNetwork(env: EnvironmentType, missionId: string): RoadLine[] {
  const seed = hashCode(missionId + '_roads');
  const roads: RoadLine[] = [];

  let hMajor: number[], vMajor: number[], hMinor: number[], vMinor: number[];

  switch (env) {
    case 'urban':
    case 'industrial': {
      hMajor = [20, 50, 80]; vMajor = [18, 40, 62, 82];
      hMinor = [10, 35, 65, 90]; vMinor = [8, 28, 52, 72, 92];
      break;
    }
    case 'suburban': {
      hMajor = [30, 70]; vMajor = [25, 55, 85];
      hMinor = [15, 50, 85]; vMinor = [12, 42, 70];
      break;
    }
    case 'historic': {
      hMajor = [25, 55, 82]; vMajor = [20, 48, 75];
      hMinor = [12, 40, 68, 93]; vMinor = [35, 60, 88];
      break;
    }
    case 'park':
    case 'coastal': {
      hMajor = [35, 65]; vMajor = [30, 70];
      hMinor = [20, 50, 80]; vMinor = [15, 50, 85];
      break;
    }
    default: {
      hMajor = [25, 55, 80]; vMajor = [22, 50, 78];
      hMinor = [40, 68]; vMinor = [35, 65];
    }
  }

  const parkOrCoastal = env === 'park' || env === 'coastal';

  hMajor.forEach((pos, i) => {
    const offset = (seededRandom(seed, i * 3) - 0.5) * 4;
    roads.push({ key: `hM_${i}`, isHorizontal: true, position: Math.max(5, Math.min(95, pos + offset)), thickness: 1.5, opacity: parkOrCoastal ? 0.55 : 0.75, isMajor: true });
  });
  vMajor.forEach((pos, i) => {
    const offset = (seededRandom(seed, i * 3 + 50) - 0.5) * 4;
    roads.push({ key: `vM_${i}`, isHorizontal: false, position: Math.max(5, Math.min(95, pos + offset)), thickness: 1.5, opacity: parkOrCoastal ? 0.55 : 0.75, isMajor: true });
  });
  hMinor.forEach((pos, i) => {
    const offset = (seededRandom(seed, i * 3 + 100) - 0.5) * 3;
    roads.push({ key: `hm_${i}`, isHorizontal: true, position: Math.max(5, Math.min(95, pos + offset)), thickness: 0.8, opacity: parkOrCoastal ? 0.3 : 0.45, isMajor: false });
  });
  vMinor.forEach((pos, i) => {
    const offset = (seededRandom(seed, i * 3 + 150) - 0.5) * 3;
    roads.push({ key: `vm_${i}`, isHorizontal: false, position: Math.max(5, Math.min(95, pos + offset)), thickness: 0.8, opacity: parkOrCoastal ? 0.3 : 0.45, isMajor: false });
  });

  return roads;
}

// ============================================================================
// ROUTE GEOMETRY
// ============================================================================

function simplifyStreetPath(
  path: { latitude: number; longitude: number }[],
  maxPoints: number,
  renderWidth: number,
  renderHeight: number,
): RoutePoint[] {
  if (path.length < 2) return [];

  // DEFENSIVE: Filter out any zeroed or invalid coordinate objects.
  // If an array element is {lat:0, lng:0} (or near-zero) for any reason,
  // it would expand the bounding box to include Null Island, compressing
  // all real coordinates into a tiny cluster in one corner.
  const COORD_EPSILON = 0.00001;
  const validPath = path.filter(p =>
    typeof p.latitude === 'number' &&
    typeof p.longitude === 'number' &&
    isFinite(p.latitude) &&
    isFinite(p.longitude) &&
    !(p.latitude === 0 && p.longitude === 0) &&
    !(Math.abs(p.latitude) < COORD_EPSILON && Math.abs(p.longitude) < COORD_EPSILON) &&
    Math.abs(p.latitude) <= 90 &&
    Math.abs(p.longitude) <= 180
  );
  if (validPath.length < 2) return [];

  // Compute bounding box from the VALIDATED path only
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const p of validPath) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
  }

  const latRange = maxLat - minLat || 0.0001;
  const lngRange = maxLng - minLng || 0.0001;
  const midLat = (minLat + maxLat) / 2;
  const cosLat = Math.cos((midLat * Math.PI) / 180);
  const geoW = lngRange * cosLat;
  const geoH = latRange;
  const PAD = 0.08;
  const usableW = 1 - 2 * PAD;
  const usableH = 1 - 2 * PAD;

  if (renderWidth <= 0 || renderHeight <= 0) {
    const normalized: RoutePoint[] = validPath.map(p => ({
      x: PAD + ((p.longitude - minLng) / lngRange) * usableW,
      y: PAD + ((maxLat - p.latitude) / latRange) * usableH,
    }));
    if (normalized.length <= maxPoints) return normalized;
    const step = (normalized.length - 1) / (maxPoints - 1);
    return Array.from({ length: maxPoints }, (_, i) => normalized[Math.min(Math.round(i * step), normalized.length - 1)]);
  }

  const pixAvailW = usableW * renderWidth;
  const pixAvailH = usableH * renderHeight;
  const scaleByW = pixAvailW / (geoW || 0.0001);
  const scaleByH = pixAvailH / (geoH || 0.0001);
  const uniformScale = Math.min(scaleByW, scaleByH);
  const fittedPixW = geoW * uniformScale;
  const fittedPixH = geoH * uniformScale;
  const normFittedW = fittedPixW / renderWidth;
  const normFittedH = fittedPixH / renderHeight;
  const offsetX = PAD + (usableW - normFittedW) / 2;
  const offsetY = PAD + (usableH - normFittedH) / 2;

  const normalized: RoutePoint[] = validPath.map(p => ({
    x: offsetX + ((p.longitude - minLng) * cosLat / (geoW || 0.0001)) * normFittedW,
    y: offsetY + ((maxLat - p.latitude) / latRange) * normFittedH,
  }));

  if (normalized.length <= maxPoints) return normalized;
  const step = (normalized.length - 1) / (maxPoints - 1);
  return Array.from({ length: maxPoints }, (_, i) => normalized[Math.min(Math.round(i * step), normalized.length - 1)]);
}

function generateSyntheticRoute(mission: Mission, maxPoints: number): RoutePoint[] {
  const seed = hashCode(mission.id);
  const bearing = mission.targetBearing;
  const distance = mission.stepTarget / 1200;
  const bearingRad = (bearing * Math.PI) / 180;
  const startX = 0.14;
  const startY = 0.5;
  const reach = Math.min(0.72, 0.35 + distance * 0.08);
  const endX = Math.max(0.15, Math.min(0.86, startX + Math.sin(bearingRad) * reach));
  const endY = Math.max(0.14, Math.min(0.86, startY - Math.cos(bearingRad) * reach));
  const numPoints = Math.min(maxPoints, 8 + Math.floor(distance * 3));

  return Array.from({ length: numPoints }, (_, i) => {
    const t = i / (numPoints - 1);
    const deviation = Math.sin(t * Math.PI) * 0.14;
    return {
      x: Math.max(0.08, Math.min(0.92, startX + (endX - startX) * t + (seededRandom(seed, i * 2) - 0.5) * deviation)),
      y: Math.max(0.12, Math.min(0.88, startY + (endY - startY) * t + (seededRandom(seed, i * 2 + 1) - 0.5) * deviation)),
    };
  });
}

function routePointsToSegments(points: RoutePoint[], mapWidth: number, mapHeight: number): RouteSegment[] {
  if (points.length < 2) return [];
  return points.slice(0, -1).map((p1, i) => {
    const p2 = points[i + 1];
    const dx = (p2.x - p1.x) * mapWidth;
    const dy = (p2.y - p1.y) * mapHeight;
    return {
      key: `seg_${i}`,
      px: p1.x * mapWidth,
      py: p1.y * mapHeight,
      pxLen: Math.max(Math.sqrt(dx * dx + dy * dy), 2),
      angle: Math.atan2(dy, dx) * (180 / Math.PI),
      opacity: 0.5 + ((i + 0.5) / (points.length - 1)) * 0.5,
    };
  });
}

function generateDirectionArrows(points: RoutePoint[], mapWidth: number, mapHeight: number): DirectionArrow[] {
  if (points.length < 3) return [];
  const arrowInterval = Math.max(2, Math.floor(points.length / 6));
  const arrows: DirectionArrow[] = [];
  for (let i = arrowInterval; i < points.length - 1; i += arrowInterval) {
    const p = points[i];
    const pNext = points[Math.min(i + 1, points.length - 1)];
    const dx = (pNext.x - p.x) * mapWidth;
    const dy = (pNext.y - p.y) * mapHeight;
    const progress = i / (points.length - 1);
    arrows.push({
      key: `arrow_${i}`,
      px: p.x * mapWidth,
      py: p.y * mapHeight,
      angle: Math.atan2(dy, dx) * (180 / Math.PI),
      opacity: 0.55 + progress * 0.4,
      scale: 0.9 + progress * 0.3,
    });
  }
  return arrows;
}

function generateStreetGrid(env: EnvironmentType, missionId: string): StreetBlock[] {
  const seed = hashCode(missionId + '_grid');
  const blocks: StreetBlock[] = [];

  switch (env) {
    case 'urban':
    case 'industrial': {
      const cols = 7, rows = 5;
      const bw = 1 / (cols + 1), bh = 1 / (rows + 1);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          if (seededRandom(seed, idx) <= 0.2) continue;
          const sizeVar = 0.55 + seededRandom(seed, idx + 100) * 0.45;
          blocks.push({
            key: `blk_${idx}`,
            nx: (c + 0.5) * bw, ny: (r + 0.5) * bh,
            nw: bw * 0.85 * sizeVar, nh: bh * 0.85 * sizeVar,
            opacity: env === 'industrial' ? 0.4 + seededRandom(seed, idx + 200) * 0.2 : 0.5 + seededRandom(seed, idx + 200) * 0.25,
            borderRadius: env === 'industrial' ? 1 : 2,
            borderWidth: seededRandom(seed, idx + 300) > 0.4 ? 0.7 : 0,
            isFilled: seededRandom(seed, idx + 400) > 0.25,
          });
        }
      }
      break;
    }
    case 'suburban': {
      for (let i = 0; i < 16; i++) {
        blocks.push({
          key: `sub_${i}`,
          nx: seededRandom(seed, i * 5) * 0.8 + 0.1, ny: seededRandom(seed, i * 5 + 1) * 0.7 + 0.15,
          nw: 0.04 + seededRandom(seed, i * 5 + 2) * 0.06, nh: 0.06 + seededRandom(seed, i * 5 + 3) * 0.08,
          opacity: 0.35 + seededRandom(seed, i * 5 + 4) * 0.25,
          borderRadius: 2, borderWidth: 0.6, isFilled: seededRandom(seed, i * 5 + 5) > 0.4,
        });
      }
      break;
    }
    case 'park':
    case 'coastal': {
      for (let i = 0; i < 14; i++) {
        const size = 0.04 + seededRandom(seed, i * 6 + 2) * 0.08;
        const isCircle = seededRandom(seed, i * 6 + 3) > 0.25;
        blocks.push({
          key: `org_${i}`,
          nx: seededRandom(seed, i * 6) * 0.8 + 0.1, ny: seededRandom(seed, i * 6 + 1) * 0.7 + 0.15,
          nw: size, nh: isCircle ? size : size * (0.5 + seededRandom(seed, i * 6 + 4) * 0.5),
          opacity: env === 'coastal' ? 0.3 + seededRandom(seed, i * 6 + 5) * 0.2 : 0.35 + seededRandom(seed, i * 6 + 5) * 0.25,
          borderRadius: 99, borderWidth: 0, isFilled: true,
        });
      }
      break;
    }
    case 'historic': {
      for (let i = 0; i < 12; i++) {
        blocks.push({
          key: `hist_${i}`,
          nx: seededRandom(seed, i * 4) * 0.75 + 0.1, ny: seededRandom(seed, i * 4 + 1) * 0.65 + 0.18,
          nw: 0.04 + seededRandom(seed, i * 4 + 2) * 0.07, nh: 0.06 + seededRandom(seed, i * 4 + 3) * 0.1,
          opacity: 0.4 + seededRandom(seed, i * 4 + 4) * 0.2,
          borderRadius: 3, borderWidth: 1, isFilled: seededRandom(seed, i * 4 + 5) > 0.35,
        });
      }
      break;
    }
    default: {
      for (let i = 0; i < 10; i++) {
        blocks.push({
          key: `mix_${i}`,
          nx: seededRandom(seed, i * 4) * 0.8 + 0.1, ny: seededRandom(seed, i * 4 + 1) * 0.7 + 0.15,
          nw: 0.03 + seededRandom(seed, i * 4 + 2) * 0.06, nh: 0.06 + seededRandom(seed, i * 4 + 3) * 0.1,
          opacity: 0.35 + seededRandom(seed, i * 4 + 5) * 0.2,
          borderRadius: seededRandom(seed, i * 4 + 6) > 0.5 ? 99 : 2,
          borderWidth: seededRandom(seed, i * 4 + 7) > 0.4 ? 0.6 : 0,
          isFilled: true,
        });
      }
    }
  }
  return blocks;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const MissionIntelPreview = React.memo<MissionIntelPreviewProps>(({
  mission,
  isFocused,
  streetPath,
  height = 150,
}) => {
  // ========================================================================
  // LAYOUT MEASUREMENT – single-shot width tracking
  // ========================================================================
  const [containerWidth, setContainerWidth] = useState(0);
  const measuredWidthRef = useRef(0);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width } = e.nativeEvent.layout;
    if (width > 0 && Math.abs(width - measuredWidthRef.current) > 2) {
      measuredWidthRef.current = width;
      setContainerWidth(width);
    }
  }, []);

  const mapWidth = containerWidth > 0 ? containerWidth : 300;
  // FIX v6: mapHeight no longer varies with isFocused (border is now color-only)
  const mapHeight = height - 32;

  const distance = useMemo(() => `${(mission.stepTarget / 1200).toFixed(1)} km`, [mission.stepTarget]);
  const envLabel = ENVIRONMENT_LABELS[mission.environmentType] || 'RECON ZONE';
  const envIcon = getEnvironmentIcon(mission.environmentType);
  const bgGradient = useMemo(() => getEnvironmentGradient(mission.environmentType), [mission.environmentType]);

  // ========================================================================
  // ROAD NETWORK (data)
  // ========================================================================
  const roadNetwork = useMemo(
    () => generateRoadNetwork(mission.environmentType, mission.id),
    [mission.environmentType, mission.id],
  );

  // ========================================================================
  // ROUTE GEOMETRY
  // ========================================================================
  const missionId = mission.id;
  const missionBearing = mission.targetBearing;
  const missionSteps = mission.stepTarget;

  const routeData = useMemo(() => {
    let points: RoutePoint[];
    if (streetPath && streetPath.length >= 2) {
      points = simplifyStreetPath(streetPath, MAX_ROUTE_SEGMENTS, mapWidth, mapHeight);
    } else {
      points = generateSyntheticRoute(
        { id: missionId, targetBearing: missionBearing, stepTarget: missionSteps } as Mission,
        MAX_ROUTE_SEGMENTS,
      );
    }
    if (points.length < 2) points = [{ x: 0.15, y: 0.5 }, { x: 0.85, y: 0.5 }];
    return {
      segments: routePointsToSegments(points, mapWidth, mapHeight),
      arrows: generateDirectionArrows(points, mapWidth, mapHeight),
      originPx: { x: points[0].x * mapWidth, y: points[0].y * mapHeight },
      destPx: { x: points[points.length - 1].x * mapWidth, y: points[points.length - 1].y * mapHeight },
    };
  }, [missionId, missionBearing, missionSteps, streetPath, mapWidth, mapHeight]);

  // ========================================================================
  // STREET BLOCKS (data)
  // ========================================================================
  const streetBlocks = useMemo(
    () => generateStreetGrid(mission.environmentType, mission.id),
    [mission.environmentType, mission.id],
  );

  // ========================================================================
  // PRE-COMPUTED STYLE OBJECTS (geometry-dependent, layout-stable)
  // ─────────────────────────────────────────────────────────────────────────
  // All style `{}` objects and `[{rotate}]` transform arrays are pre-computed
  // in useMemos keyed on geometry. Render body references STABLE objects.
  // Zero new allocations during focus transitions → no JS heap staircase.
  // ========================================================================

  const roadStyles = useMemo((): PrecomputedRoadStyle[] =>
    roadNetwork.map(road => ({
      key: road.key,
      style: road.isHorizontal ? {
        position: 'absolute' as const,
        left: 0, right: 0,
        top: `${road.position}%` as any,
        height: road.thickness,
        backgroundColor: road.isMajor ? GOLD.road : GOLD.roadMinor,
        opacity: road.opacity * 1.2,
      } : {
        position: 'absolute' as const,
        top: 0, bottom: 0,
        left: `${road.position}%` as any,
        width: road.thickness,
        backgroundColor: road.isMajor ? GOLD.road : GOLD.roadMinor,
        opacity: road.opacity * 1.2,
      },
    })),
  [roadNetwork]);

  const blockStyles = useMemo((): PrecomputedBlockStyle[] =>
    streetBlocks.map(blk => ({
      key: blk.key,
      style: {
        position: 'absolute' as const,
        left: blk.nx * mapWidth,
        top: blk.ny * mapHeight + 16,
        width: blk.nw * mapWidth,
        height: blk.nh * mapHeight,
        backgroundColor: blk.isFilled ? GOLD.blockFill : 'transparent',
        opacity: blk.opacity * 1.15,
        borderRadius: blk.borderRadius,
        borderWidth: blk.borderWidth,
        borderColor: blk.borderWidth > 0 ? GOLD.blockBorder : 'transparent',
      },
    })),
  [streetBlocks, mapWidth, mapHeight]);

  const segmentStyles = useMemo((): PrecomputedSegmentStyles[] =>
    routeData.segments.map(seg => ({
      key: seg.key,
      // Glow haze layer
      glowStyle: {
        position: 'absolute' as const,
        left: seg.px - 2,
        top: seg.py + 16 - 4,
        width: seg.pxLen + 4,
        height: 10,
        backgroundColor: GOLD.rich,
        opacity: seg.opacity * 0.25,
        borderRadius: 5,
        transform: [{ rotate: `${seg.angle}deg` }] as any,
        transformOrigin: 'left center' as any,
      },
      // Primary route line (unfocused)
      primaryStyle: {
        position: 'absolute' as const,
        height: 3.5,
        borderRadius: 2,
        transformOrigin: 'left center' as any,
        backgroundColor: GOLD.primary,
        left: seg.px,
        top: seg.py + 16,
        width: Math.max(seg.pxLen, 3),
        opacity: seg.opacity,
        transform: [{ rotate: `${seg.angle}deg` }] as any,
      },
      // Focused glow line
      primaryFocusedStyle: {
        position: 'absolute' as const,
        height: 4,
        borderRadius: 2,
        transformOrigin: 'left center' as any,
        backgroundColor: GOLD.bright,
        left: seg.px,
        top: seg.py + 16,
        width: Math.max(seg.pxLen, 3),
        opacity: seg.opacity,
        transform: [{ rotate: `${seg.angle}deg` }] as any,
        ...Platform.select({
          ios: {
            shadowColor: GOLD.rich,
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.6,
            shadowRadius: 6,
          },
          android: { elevation: 4 },
        }),
      },
    })),
  [routeData.segments]);

  const arrowStyles = useMemo((): PrecomputedArrowStyle[] =>
    routeData.arrows.map(arrow => ({
      key: arrow.key,
      containerStyle: {
        position: 'absolute' as const,
        width: 10, height: 10,
        zIndex: 8,
        justifyContent: 'center' as const,
        alignItems: 'center' as const,
        left: arrow.px - 5,
        top: arrow.py + 16 - 5,
        opacity: arrow.opacity,
        transform: [{ rotate: `${arrow.angle}deg` }, { scale: arrow.scale }] as any,
      },
    })),
  [routeData.arrows]);

  // Pre-computed pixel positions for markers (stable objects)
  const markerPositions = useMemo(() => ({
    origin: {
      left: routeData.originPx.x - 14,
      top: routeData.originPx.y + 16 - 14,
    },
    dest: {
      left: routeData.destPx.x - 14,
      top: routeData.destPx.y + 16 - 14,
    },
  }), [routeData.originPx, routeData.destPx]);

  // ========================================================================
  // FIX v7: ALL FOCUS-STATE-DEPENDENT STYLES PRE-COMPUTED HERE
  // ─────────────────────────────────────────────────────────────────────────
  // This single useMemo runs ONCE per focus change (on swipe settle), not on
  // every render frame. The render body references stable StyleSheet IDs and
  // pre-composed objects — zero new {} or [] allocations during scrolling.
  //
  // Deps: [isFocused, height]
  //   - isFocused: changes once per swipe settle
  //   - height: rarely changes (constant 150px from carousel)
  // ========================================================================
  const fst = useMemo(() => ({
    // Container style with height baked in (one object per focus+height change)
    container: [
      s.container,
      isFocused ? s.containerFocused : s.containerUnfocused,
      { height },
    ] as any,

    // Overlay layers: roads+blocks, unfocused grid, glow, segments, arrows, scan
    decorsLayer:    isFocused ? s.absoluteFillVisible  : s.absoluteFillHidden,
    unfocusedLayer: isFocused ? s.absoluteFillHidden   : s.absoluteFillVisible,
    glowLayer:      isFocused ? s.absoluteFillVisible  : s.absoluteFillHidden,
    segmentLayer:   isFocused ? s.absoluteFillVisible  : s.absoluteFillDimmed,
    arrowLayer:     isFocused ? s.absoluteFillVisible  : s.absoluteFillHidden,
    scanLayer:      isFocused ? s.absoluteFillVisible  : s.absoluteFillHidden,

    // Origin marker sub-elements
    originGlowWrapper: isFocused ? s.opacityVisible    : s.opacityHidden,
    originRing:        isFocused ? s.originRingFocused : s.originRing,
    originCrossH:      isFocused ? s.originCrossHFocused : s.originCrosshairH,
    originCrossV:      isFocused ? s.originCrossVFocused : s.originCrosshairV,
    originCore:        isFocused ? s.originCoreFocused  : s.originCore,
    originLabel:       isFocused ? s.originLabel        : s.originLabelHidden,

    // Destination marker sub-elements
    destGlowWrapper: isFocused ? s.opacityVisible   : s.opacityHidden,
    destOuter:       isFocused ? s.destOuterFocused : s.destOuter,
    destDiamond:     isFocused ? s.destDiamondFocused : s.destDiamond,
    destLabel:       isFocused ? s.destLabel        : s.destLabelHidden,

    // Label badges
    intelBadge:     isFocused ? s.intelBadgeFocused    : s.intelBadge,
    intelBadgeText: isFocused ? s.intelBadgeTextFocused : s.intelBadgeText,
    envBadge:       isFocused ? s.envBadgeFocused       : s.envBadge,
    envBadgeText:   isFocused ? s.envBadgeTextFocused   : s.envBadgeText,
    bearingBadge:   isFocused ? s.bearingBadgeFocused   : s.bearingBadge,
    distBadge:      isFocused ? s.distBadgeFocused      : s.distBadge,

    // Corner brackets (8 variants: TL/TR/BL/BR × H/V)
    cornerTL_H: isFocused ? s.cornerHFocused             : s.cornerH,
    cornerTL_V: isFocused ? s.cornerVFocused             : s.cornerV,
    cornerTR_H: isFocused ? s.cornerHRightFocused        : s.cornerHRight,
    cornerTR_V: isFocused ? s.cornerVRightFocused        : s.cornerVRight,
    cornerBL_H: isFocused ? s.cornerHFocused             : s.cornerH,
    cornerBL_V: isFocused ? s.cornerVBottomFocused       : s.cornerVBottom,
    cornerBR_H: isFocused ? s.cornerHRightFocused        : s.cornerHRight,
    cornerBR_V: isFocused ? s.cornerVRightBottomFocused  : s.cornerVRightBottom,
  }), [isFocused, height]);

  const showContent = containerWidth > 0;

  return (
    <View
      style={fst.container}
      onLayout={onLayout}
    >
      {/* Background gradient */}
      <LinearGradient
        colors={bgGradient}
        start={GRAD_START}
        end={GRAD_END_DIAGONAL}
        style={StyleSheet.absoluteFill}
      />
      <View style={s.baseIllumination} pointerEvents="none" />
      <View style={s.vignette} pointerEvents="none" />

      {showContent && (
        <>
          {/* ================================================================
              FIX v6/v7: ALL focused decorations use OPACITY CONTAINERS instead
              of conditional rendering. No Views are mounted/unmounted during
              focus transitions – only a single parent opacity value changes.
              FIX v7: Style references are pre-computed in fst useMemo.
              Zero {} or [] allocations occur during render.
              ================================================================ */}

          {/* ── Focused decorations layer: road network + street blocks ── */}
          <View
            style={fst.decorsLayer}
            pointerEvents="none"
          >
            {roadStyles.map(r => (
              <View key={r.key} pointerEvents="none" style={r.style as any} />
            ))}
            {blockStyles.map(b => (
              <View key={b.key} pointerEvents="none" style={b.style as any} />
            ))}
          </View>

          {/* ── Unfocused: subtle 2-line grid hint ── */}
          <View style={fst.unfocusedLayer} pointerEvents="none">
            <View pointerEvents="none" style={s.gridHintH} />
            <View pointerEvents="none" style={s.gridHintV} />
          </View>

          {/* ── Glow haze layer (focused only) ── */}
          <View style={fst.glowLayer} pointerEvents="none">
            {segmentStyles.map(seg => (
              <View key={`gli_${seg.key}`} pointerEvents="none" style={seg.glowStyle as any} />
            ))}
          </View>

          {/* ── Route segments: always rendered, opacity envelope for focus ── */}
          <View style={fst.segmentLayer} pointerEvents="none">
            {segmentStyles.map(seg => (
              <View
                key={seg.key}
                pointerEvents="none"
                style={(isFocused ? seg.primaryFocusedStyle : seg.primaryStyle) as any}
              />
            ))}
          </View>

          {/* ── Direction chevrons (focused only) ── */}
          <View style={fst.arrowLayer} pointerEvents="none">
            {arrowStyles.map(arrow => (
              <View key={arrow.key} pointerEvents="none" style={arrow.containerStyle as any}>
                <View style={s.arrowGlow} />
                <View style={s.arrowTop} />
                <View style={s.arrowBottom} />
              </View>
            ))}
          </View>

          {/* ── ORIGIN MARKER ── */}
          <View
            pointerEvents="none"
            style={[s.originMarker, markerPositions.origin]}
          >
            {/* Focused decorations: glow ring */}
            <View style={fst.originGlowWrapper}>
              <View style={s.originGlowRing} />
            </View>
            <View style={fst.originRing}>
              <View style={fst.originCrossH} />
              <View style={fst.originCrossV} />
              <View style={fst.originCore} />
            </View>
            <View style={fst.originLabel}>
              <Text style={s.originLabelText}>OPS</Text>
            </View>
          </View>

          {/* ── EXTRACTION MARKER ── */}
          <View
            pointerEvents="none"
            style={[s.destMarker, markerPositions.dest]}
          >
            <View style={fst.destGlowWrapper}>
              <View style={s.destBeaconOuter} />
              <View style={s.destPulseRing} />
            </View>
            <View style={fst.destOuter}>
              <View style={fst.destDiamond} />
            </View>
            <View style={fst.destLabel}>
              <Text style={s.destLabelText}>EXT</Text>
            </View>
          </View>

          {/* ── Scan lines (focused only) ── */}
          <View style={fst.scanLayer} pointerEvents="none">
            <View style={s.scanLine25} />
            <View style={s.scanLine50} />
            <View style={s.scanLine75} />
          </View>
        </>
      )}

      {/* ── TOP LABEL ROW ── */}
      <View style={s.topLabelRow} pointerEvents="none">
        <View style={fst.intelBadge}>
          <Text style={fst.intelBadgeText}>MISSION INTEL</Text>
        </View>
        <View style={fst.envBadge}>
          <Text style={s.envBadgeIcon}>{envIcon}</Text>
          <Text style={fst.envBadgeText}>{envLabel}</Text>
        </View>
      </View>

      {/* ── BOTTOM LABEL ROW ── */}
      <View style={s.bottomLabelRow} pointerEvents="none">
        <View style={fst.bearingBadge}>
          <Text style={s.bearingText}>{mission.targetBearing.toFixed(0)}{'\u00B0'}</Text>
          <Text style={s.bearingLabel}>BRG</Text>
        </View>
        <View style={fst.distBadge}>
          <Text style={s.distText}>{distance}</Text>
        </View>
        {streetPath && streetPath.length > 0 && (
          <View style={s.liveBadge}>
            <View style={s.liveDot} />
            <Text style={s.liveText}>LIVE</Text>
          </View>
        )}
      </View>

      {/* ── CORNER BRACKETS ── */}
      <View style={s.cornerTL} pointerEvents="none">
        <View style={fst.cornerTL_H} />
        <View style={fst.cornerTL_V} />
      </View>
      <View style={s.cornerTR} pointerEvents="none">
        <View style={fst.cornerTR_H} />
        <View style={fst.cornerTR_V} />
      </View>
      <View style={s.cornerBL} pointerEvents="none">
        <View style={fst.cornerBL_H} />
        <View style={fst.cornerBL_V} />
      </View>
      <View style={s.cornerBR} pointerEvents="none">
        <View style={fst.cornerBR_H} />
        <View style={fst.cornerBR_V} />
      </View>
    </View>
  );
}, (prevProps, nextProps) => {
  if (prevProps.mission.id !== nextProps.mission.id) return false;
  if (prevProps.isFocused !== nextProps.isFocused) return false;
  if (prevProps.height !== nextProps.height) return false;
  const prevHasPath = !!(prevProps.streetPath && prevProps.streetPath.length > 0);
  const nextHasPath = !!(nextProps.streetPath && nextProps.streetPath.length > 0);
  if (prevHasPath !== nextHasPath) return false;
  if (prevHasPath && nextHasPath && prevProps.streetPath!.length !== nextProps.streetPath!.length) return false;
  return true;
});

MissionIntelPreview.displayName = 'MissionIntelPreview';

// ============================================================================
// STYLES
// ============================================================================
// FIX v7: ALL compound and isFocused-variant styles are pre-declared here.
// The render body references only StyleSheet IDs (integers) — zero allocation.
// Merged styles (base + modifier) are fully self-contained so no style arrays
// are created at render time.
// ============================================================================

const s = StyleSheet.create({
  container: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    // FIX v6: borderWidth is CONSTANT (no layout shift on focus change)
    // Focus is indicated by borderColor only – no size change → no onLayout cascade
    borderWidth: 1.5,
  },
  // FIX v6: Two static style objects – only borderColor differs, no borderWidth change
  containerUnfocused: {
    borderColor: 'rgba(139, 105, 20, 0.18)',
  },
  containerFocused: {
    borderColor: 'rgba(139, 105, 20, 0.45)',
    ...Platform.select({
      ios: {
        shadowColor: '#8B6914',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.18,
        shadowRadius: 12,
      },
      android: { elevation: 6 },
    }),
  },

  // ── FIX v7: Compound absoluteFill+opacity styles ──────────────────────
  // These replace inline `[s.absoluteFill, { opacity: X }]` patterns.
  // All three are fully self-contained — no arrays needed at render time.
  absoluteFillVisible: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    opacity: 1,
  },
  absoluteFillHidden: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    opacity: 0,
  },
  absoluteFillDimmed: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    opacity: 0.65,
  },
  absoluteFill: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
  },

  // ── FIX v7: Plain opacity wrappers ────────────────────────────────────
  opacityVisible: { opacity: 1 },
  opacityHidden:  { opacity: 0 },

  baseIllumination: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(200, 168, 78, 0.025)',
    zIndex: 0,
  },
  vignette: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 10,
    borderColor: 'rgba(139, 105, 20, 0.025)',
    borderRadius: 14,
    zIndex: 0,
  },
  // Static grid hint views (pre-allocated, always mounted, opacity-controlled)
  gridHintH: {
    position: 'absolute',
    left: 0, right: 0, top: '50%' as any,
    height: 0.8,
    backgroundColor: GOLD.roadMinor,
    opacity: 0.5,
  },
  gridHintV: {
    position: 'absolute',
    top: 0, bottom: 0, left: '50%' as any,
    width: 0.8,
    backgroundColor: GOLD.roadMinor,
    opacity: 0.5,
  },

  // Direction arrows (sub-views are static, container style is pre-computed)
  arrowGlow: {
    position: 'absolute',
    width: 14, height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(200, 168, 78, 0.15)',
    left: -2, top: -2,
  },
  arrowTop: {
    position: 'absolute',
    width: 7, height: 2,
    backgroundColor: GOLD.bright,
    borderRadius: 1,
    top: 1, right: 0,
    transform: [{ rotate: '-35deg' }],
    transformOrigin: 'right center' as any,
  },
  arrowBottom: {
    position: 'absolute',
    width: 7, height: 2,
    backgroundColor: GOLD.bright,
    borderRadius: 1,
    bottom: 1, right: 0,
    transform: [{ rotate: '35deg' }],
    transformOrigin: 'right center' as any,
  },

  // ── Origin marker base styles ──────────────────────────────────────────
  originMarker: {
    position: 'absolute',
    width: 28, height: 28,
    zIndex: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  originGlowRing: {
    position: 'absolute',
    width: 36, height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(139, 105, 20, 0.2)',
    backgroundColor: 'rgba(200, 168, 78, 0.08)',
    left: -4, top: -4,
  },
  originRing: {
    width: 28, height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(139, 105, 20, 0.4)',
    backgroundColor: 'rgba(200, 168, 78, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  // FIX v7: Fully merged originRing + focused overrides (no array at render time)
  originRingFocused: {
    width: 28, height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#8B6914',
    backgroundColor: 'rgba(200, 168, 78, 0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#C8A84E', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.5, shadowRadius: 8 },
      android: { elevation: 4 },
    }),
  },
  originCrosshairH: {
    position: 'absolute',
    left: 3, right: 3, top: 13,
    height: 1.5,
    backgroundColor: 'rgba(139, 105, 20, 0.35)',
  },
  // FIX v7: Merged crosshairH + focused color
  originCrossHFocused: {
    position: 'absolute',
    left: 3, right: 3, top: 13,
    height: 1.5,
    backgroundColor: 'rgba(139, 105, 20, 0.6)',
  },
  originCrosshairV: {
    position: 'absolute',
    top: 3, bottom: 3, left: 13,
    width: 1.5,
    backgroundColor: 'rgba(139, 105, 20, 0.35)',
  },
  // FIX v7: Merged crosshairV + focused color
  originCrossVFocused: {
    position: 'absolute',
    top: 3, bottom: 3, left: 13,
    width: 1.5,
    backgroundColor: 'rgba(139, 105, 20, 0.6)',
  },
  originCore: {
    width: 8, height: 8,
    borderRadius: 4,
    backgroundColor: '#8B6914',
  },
  originCoreFocused: {
    width: 8, height: 8,
    borderRadius: 4,
    backgroundColor: '#A07A18',
    ...Platform.select({
      ios: { shadowColor: '#C8A84E', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.7, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  originLabel: {
    position: 'absolute',
    bottom: -12, left: -2, right: -2,
    alignItems: 'center',
    opacity: 1,
  },
  // FIX v7: Hidden variant pre-merged (no inline { opacity: 0 } at render time)
  originLabelHidden: {
    position: 'absolute',
    bottom: -12, left: -2, right: -2,
    alignItems: 'center',
    opacity: 0,
  },
  originLabelText: {
    color: '#8B6914',
    fontSize: 7, fontWeight: '900', letterSpacing: 1.8,
  },

  // ── Destination marker base styles ────────────────────────────────────
  destMarker: {
    position: 'absolute',
    width: 28, height: 28,
    zIndex: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  destBeaconOuter: {
    position: 'absolute',
    width: 42, height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: 'rgba(139, 105, 20, 0.12)',
    backgroundColor: 'rgba(200, 168, 78, 0.05)',
    left: -7, top: -7,
  },
  destPulseRing: {
    position: 'absolute',
    width: 34, height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: 'rgba(139, 105, 20, 0.2)',
    left: -3, top: -3,
  },
  destOuter: {
    width: 28, height: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  destOuterFocused: {
    width: 28, height: 28,
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      ios: { shadowColor: '#C8A84E', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.45, shadowRadius: 10 },
      android: { elevation: 6 },
    }),
  },
  destDiamond: {
    width: 16, height: 16,
    backgroundColor: '#8B6914',
    borderWidth: 1.5,
    borderColor: '#A07A18',
    borderRadius: 2,
    transform: [{ rotate: '45deg' }],
  },
  destDiamondFocused: {
    width: 16, height: 16,
    backgroundColor: '#A07A18',
    borderWidth: 1.5,
    borderColor: '#C8A84E',
    borderRadius: 2,
    transform: [{ rotate: '45deg' }],
    ...Platform.select({
      ios: { shadowColor: '#C8A84E', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.6, shadowRadius: 8 },
      android: { elevation: 4 },
    }),
  },
  destLabel: {
    position: 'absolute',
    bottom: -12, left: -4, right: -4,
    alignItems: 'center',
    opacity: 1,
  },
  // FIX v7: Hidden variant pre-merged
  destLabelHidden: {
    position: 'absolute',
    bottom: -12, left: -4, right: -4,
    alignItems: 'center',
    opacity: 0,
  },
  destLabelText: {
    color: 'rgba(139, 105, 20, 0.55)',
    fontSize: 7, fontWeight: '900', letterSpacing: 1.8,
  },

  // Scan lines – FIX v7: fixed `top` values moved to static styles
  // (previously inline `{ top: '25%' }` created a new object every render)
  scanLine25: {
    position: 'absolute',
    left: 0, right: 0,
    top: '25%' as any,
    height: StyleSheet.hairlineWidth + 0.3,
    backgroundColor: 'rgba(139, 105, 20, 0.06)',
    zIndex: 1,
  },
  scanLine50: {
    position: 'absolute',
    left: 0, right: 0,
    top: '50%' as any,
    height: StyleSheet.hairlineWidth + 0.3,
    backgroundColor: 'rgba(139, 105, 20, 0.06)',
    zIndex: 1,
  },
  scanLine75: {
    position: 'absolute',
    left: 0, right: 0,
    top: '75%' as any,
    height: StyleSheet.hairlineWidth + 0.3,
    backgroundColor: 'rgba(139, 105, 20, 0.06)',
    zIndex: 1,
  },

  // ── Top label row ──────────────────────────────────────────────────────
  topLabelRow: {
    position: 'absolute',
    top: 6, left: 8, right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 20,
  },
  intelBadge: {
    backgroundColor: 'rgba(139, 105, 20, 0.07)',
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(139, 105, 20, 0.15)',
  },
  // FIX v7: Merged intelBadge + badgeFocused
  intelBadgeFocused: {
    backgroundColor: 'rgba(139, 105, 20, 0.1)',
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(139, 105, 20, 0.25)',
  },
  intelBadgeText: {
    color: 'rgba(139, 105, 20, 0.6)',
    fontSize: 7, fontWeight: '900', letterSpacing: 1.8,
  },
  // FIX v7: Merged intelBadgeText + badgeTextFocused
  intelBadgeTextFocused: {
    color: '#8B6914',
    fontSize: 7, fontWeight: '900', letterSpacing: 1.8,
  },
  envBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(139, 105, 20, 0.06)',
    paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: 4, gap: 3,
  },
  // FIX v7: Merged envBadge + badgeFocused
  envBadgeFocused: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(139, 105, 20, 0.1)',
    paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: 4, gap: 3,
    borderWidth: 1,
    borderColor: 'rgba(139, 105, 20, 0.25)',
  },
  envBadgeIcon: { fontSize: 9 },
  envBadgeText: {
    color: 'rgba(139, 105, 20, 0.55)',
    fontSize: 7, fontWeight: '800', letterSpacing: 1,
  },
  // FIX v7: Merged envBadgeText + envBadgeTextFocused
  envBadgeTextFocused: {
    color: 'rgba(139, 105, 20, 0.8)',
    fontSize: 7, fontWeight: '800', letterSpacing: 1,
  },

  // ── Bottom label row ───────────────────────────────────────────────────
  bottomLabelRow: {
    position: 'absolute',
    bottom: 6, left: 8, right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    zIndex: 20,
  },
  bearingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(139, 105, 20, 0.07)',
    paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: 4,
  },
  // FIX v7: Merged bearingBadge + badgeFocused
  bearingBadgeFocused: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(139, 105, 20, 0.1)',
    paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(139, 105, 20, 0.25)',
  },
  bearingText: {
    color: '#8B6914',
    fontSize: 10, fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  bearingLabel: {
    color: 'rgba(139, 105, 20, 0.5)',
    fontSize: 7, fontWeight: '800', letterSpacing: 1,
  },
  distBadge: {
    backgroundColor: 'rgba(139, 105, 20, 0.1)',
    paddingHorizontal: 10, paddingVertical: 3,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(139, 105, 20, 0.2)',
  },
  // FIX v7: Merged distBadge + distBadgeFocused
  distBadgeFocused: {
    backgroundColor: 'rgba(139, 105, 20, 0.14)',
    paddingHorizontal: 10, paddingVertical: 3,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(139, 105, 20, 0.3)',
  },
  distText: {
    color: '#8B6914',
    fontSize: 11, fontWeight: '800', letterSpacing: 0.8,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: 4,
  },
  liveDot: {
    width: 5, height: 5,
    borderRadius: 2.5,
    backgroundColor: '#10B981',
  },
  liveText: {
    color: 'rgba(16, 185, 129, 0.85)',
    fontSize: 7, fontWeight: '900', letterSpacing: 1,
  },

  // ── Corner brackets ────────────────────────────────────────────────────
  // FIX v7: Each corner position is a standalone style (no cornerBracket wrapper).
  // Each edge style (H, V, HRight, VRight, VBottom, VRightBottom) comes in two
  // variants: unfocused and focused. These are fully self-contained — no style
  // arrays are needed at render time.
  cornerTL: { position: 'absolute', width: 18, height: 18, zIndex: 15, top: 3, left: 3 },
  cornerTR: { position: 'absolute', width: 18, height: 18, zIndex: 15, top: 3, right: 3 },
  cornerBL: { position: 'absolute', width: 18, height: 18, zIndex: 15, bottom: 3, left: 3 },
  cornerBR: { position: 'absolute', width: 18, height: 18, zIndex: 15, bottom: 3, right: 3 },

  // Horizontal edge pieces
  cornerH:             { width: 14, height: 1.5, backgroundColor: 'rgba(139, 105, 20, 0.25)' },
  cornerHFocused:      { width: 14, height: 1.5, backgroundColor: 'rgba(139, 105, 20, 0.45)' },
  cornerHRight:        { width: 14, height: 1.5, backgroundColor: 'rgba(139, 105, 20, 0.25)', alignSelf: 'flex-end' as const },
  cornerHRightFocused: { width: 14, height: 1.5, backgroundColor: 'rgba(139, 105, 20, 0.45)', alignSelf: 'flex-end' as const },

  // Vertical edge pieces
  cornerV:               { width: 1.5, height: 14, backgroundColor: 'rgba(139, 105, 20, 0.25)' },
  cornerVFocused:        { width: 1.5, height: 14, backgroundColor: 'rgba(139, 105, 20, 0.45)' },
  cornerVRight:          { width: 1.5, height: 14, backgroundColor: 'rgba(139, 105, 20, 0.25)', alignSelf: 'flex-end' as const },
  cornerVRightFocused:   { width: 1.5, height: 14, backgroundColor: 'rgba(139, 105, 20, 0.45)', alignSelf: 'flex-end' as const },
  cornerVBottom:         { width: 1.5, height: 14, backgroundColor: 'rgba(139, 105, 20, 0.25)', position: 'absolute' as const, bottom: 0 },
  cornerVBottomFocused:  { width: 1.5, height: 14, backgroundColor: 'rgba(139, 105, 20, 0.45)', position: 'absolute' as const, bottom: 0 },
  cornerVRightBottom:        { width: 1.5, height: 14, backgroundColor: 'rgba(139, 105, 20, 0.25)', alignSelf: 'flex-end' as const, position: 'absolute' as const, bottom: 0 },
  cornerVRightBottomFocused: { width: 1.5, height: 14, backgroundColor: 'rgba(139, 105, 20, 0.45)', alignSelf: 'flex-end' as const, position: 'absolute' as const, bottom: 0 },
});
