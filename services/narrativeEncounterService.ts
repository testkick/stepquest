/**
 * ============================================================================
 * ◈ NARRATIVE ENCOUNTER SERVICE — Phase 5: Atmospheric Event Engine
 * ============================================================================
 *
 * Generates location-based narrative encounters that trigger when the operative
 * enters distinct regional zones or covers significant walking distance.
 *
 * Encounter triggers:
 *  1. Regional Shift — entering a new geospatial "sector" (grid-based)
 *  2. Distance Threshold — accumulating 500m+ since last encounter
 *  3. Temporal Windows — dawn/dusk/midnight atmospheric events
 *
 * Design aesthetic: Deep Void Black + Mercury Silver + Brass instrumentation
 * Tone: Steampunk-occult, field operative reconnaissance, vacuum tube mysticism
 *
 * Uses @fastshot/ai (Newell AI) for dynamic narrative generation with
 * handcrafted fallbacks for offline/rate-limited scenarios.
 */

import { generateText } from '@fastshot/ai';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ============================================================================
// TYPES
// ============================================================================

export type EncounterType =
  | 'regional_shift'    // Entering a new grid sector
  | 'distance_threshold' // Walked 500m+ since last encounter
  | 'temporal_event'    // Dawn/dusk/midnight atmospheric event
  | 'anomaly';          // Random low-frequency mystical event

export type EncounterRarity = 'common' | 'uncommon' | 'rare' | 'legendary';

export interface NarrativeEncounter {
  id: string;
  type: EncounterType;
  rarity: EncounterRarity;
  title: string;
  narrative: string;
  /** Short atmospheric tag line */
  tagline: string;
  /** Icon name (Ionicons) */
  icon: string;
  /** Timestamp of encounter */
  timestamp: number;
  /** Location where encountered */
  location: { latitude: number; longitude: number };
  /** Grid sector ID (for regional tracking) */
  sectorId?: string;
}

export interface EncounterState {
  /** Last encounter timestamp */
  lastEncounterTime: number;
  /** Accumulated distance since last encounter (meters) */
  distanceSinceLastEncounter: number;
  /** Previous location for distance calculation */
  previousLocation: { latitude: number; longitude: number } | null;
  /** Set of visited sector IDs */
  visitedSectors: Set<string>;
  /** Total encounters triggered this session */
  sessionEncounterCount: number;
}

// ============================================================================
// CONSTANTS
// ============================================================================

/** Grid sector size in degrees (~500m at mid-latitudes) */
const SECTOR_SIZE_DEG = 0.005;

/** Minimum distance (meters) to trigger a distance encounter */
const DISTANCE_THRESHOLD_M = 500;

/** Minimum cooldown between encounters (ms) — 3 minutes */
const ENCOUNTER_COOLDOWN_MS = 3 * 60 * 1000;

/** Maximum encounters per session */
const MAX_SESSION_ENCOUNTERS = 12;

/** Maximum encounters to persist in history */
const MAX_STORED_ENCOUNTERS = 50;

/** AsyncStorage key for encounter history */
const ENCOUNTER_HISTORY_KEY = '@narrative_encounters_history';

/** AsyncStorage key for visited sectors */
const VISITED_SECTORS_KEY = '@narrative_visited_sectors';

// ============================================================================
// STATE (module-level singleton)
// ============================================================================

let encounterState: EncounterState = {
  lastEncounterTime: 0,
  distanceSinceLastEncounter: 0,
  previousLocation: null,
  visitedSectors: new Set(),
  sessionEncounterCount: 0,
};

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Calculate distance between two coordinates using Haversine formula (meters)
 */
function haversineDistance(
  lat1: number, lon1: number,
  lat2: number, lon2: number
): number {
  const R = 6371000; // Earth radius in meters
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Convert coordinate to grid sector ID
 */
function getSectorId(lat: number, lon: number): string {
  const sectorLat = Math.floor(lat / SECTOR_SIZE_DEG);
  const sectorLon = Math.floor(lon / SECTOR_SIZE_DEG);
  return `S${sectorLat}_${sectorLon}`;
}

/**
 * Get current temporal window for atmospheric events
 */
function getTemporalWindow(): 'dawn' | 'morning' | 'midday' | 'afternoon' | 'dusk' | 'night' | 'midnight' {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 7) return 'dawn';
  if (hour >= 7 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 14) return 'midday';
  if (hour >= 14 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 20) return 'dusk';
  if (hour >= 20 || hour < 1) return 'night';
  return 'midnight';
}

/**
 * Generate a unique encounter ID
 */
function generateEncounterId(): string {
  return `enc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Determine encounter rarity based on type and randomness
 */
function determineRarity(type: EncounterType): EncounterRarity {
  const roll = Math.random();
  if (type === 'anomaly') {
    if (roll < 0.3) return 'legendary';
    if (roll < 0.6) return 'rare';
    return 'uncommon';
  }
  if (type === 'temporal_event') {
    if (roll < 0.15) return 'rare';
    if (roll < 0.45) return 'uncommon';
    return 'common';
  }
  // regional_shift & distance_threshold
  if (roll < 0.08) return 'rare';
  if (roll < 0.30) return 'uncommon';
  return 'common';
}

/**
 * Get icon for encounter type/rarity combination
 */
function getEncounterIcon(type: EncounterType, rarity: EncounterRarity): string {
  const icons: Record<EncounterType, Record<EncounterRarity, string>> = {
    regional_shift: {
      common: 'compass-outline',
      uncommon: 'navigate-outline',
      rare: 'planet-outline',
      legendary: 'globe-outline',
    },
    distance_threshold: {
      common: 'footsteps-outline',
      uncommon: 'trail-sign-outline',
      rare: 'map-outline',
      legendary: 'telescope-outline',
    },
    temporal_event: {
      common: 'moon-outline',
      uncommon: 'cloudy-night-outline',
      rare: 'thunderstorm-outline',
      legendary: 'sparkles-outline',
    },
    anomaly: {
      common: 'radio-outline',
      uncommon: 'pulse-outline',
      rare: 'eye-outline',
      legendary: 'skull-outline',
    },
  };
  return icons[type]?.[rarity] ?? 'radio-outline';
}

// ============================================================================
// AI NARRATIVE GENERATION
// ============================================================================

/**
 * Build the AI prompt for encounter narrative generation
 */
function buildEncounterPrompt(
  type: EncounterType,
  rarity: EncounterRarity,
  temporalWindow: string,
  sectorId: string,
): string {
  const rarityTone = {
    common: 'subtle and atmospheric — a brief flicker of the uncanny',
    uncommon: 'intriguing and unsettling — the brass instruments quiver with recognition',
    rare: 'profound and mystical — the vacuum tubes pulse with ancient resonance',
    legendary: 'overwhelming and transcendent — reality itself bends around the operative',
  }[rarity];

  const typeContext = {
    regional_shift: `The operative has crossed into a new territorial sector (${sectorId}). The field device registers a shift in the local aetheric frequency.`,
    distance_threshold: 'The operative has covered significant ground. The accumulated kinetic signatures have triggered a resonance cascade in the monitoring equipment.',
    temporal_event: `The temporal window is ${temporalWindow}. The chronometric instruments detect a thinning of the veil between the mundane and the occult.`,
    anomaly: 'An unexplained reading has manifested on the field device. No known catalogued phenomenon matches this signature.',
  }[type];

  return `You are the field journal narrator for a steampunk-occult urban reconnaissance device. The device aesthetic is Deep Void Black chassis with Mercury Silver instrument panels and tarnished brass fittings. Vacuum tubes glow with spectral green light. The operative carries this device through a world where Victorian engineering intersects with unknowable cosmic forces.

Context: ${typeContext}

Tone: ${rarityTone}

Write a SINGLE atmospheric encounter event (2-3 sentences, under 60 words). Use imagery of:
- Vacuum tubes flickering or humming
- Brass instruments ticking or resonating
- Mercury silver surfaces reflecting impossible things
- Aetheric frequencies shifting
- The void between stars pressing close
- Clockwork mechanisms responding to unseen forces

Write in second person ("You notice..." / "The device..."). No emoji. No exclamation marks. Keep it terse, evocative, and darkly beautiful.

Also provide a SHORT title (3-5 words, all caps) and a tagline (under 10 words).

Format your response EXACTLY as:
TITLE: [title here]
TAGLINE: [tagline here]
NARRATIVE: [narrative here]`;
}

/**
 * Parse AI response into structured encounter data
 */
function parseAIResponse(response: string): { title: string; tagline: string; narrative: string } | null {
  try {
    const titleMatch = response.match(/TITLE:\s*(.+?)(?:\n|$)/i);
    const taglineMatch = response.match(/TAGLINE:\s*(.+?)(?:\n|$)/i);
    const narrativeMatch = response.match(/NARRATIVE:\s*(.+?)$/is);

    if (titleMatch && taglineMatch && narrativeMatch) {
      return {
        title: titleMatch[1].trim().toUpperCase(),
        tagline: taglineMatch[1].trim(),
        narrative: narrativeMatch[1].trim(),
      };
    }

    // Fallback: if format doesn't match, use the whole response as narrative
    if (response.length > 10) {
      return {
        title: 'AETHERIC DISTURBANCE',
        tagline: 'The instruments detect something',
        narrative: response.trim().slice(0, 200),
      };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Generate narrative content using Newell AI
 */
async function generateEncounterNarrative(
  type: EncounterType,
  rarity: EncounterRarity,
  sectorId: string,
): Promise<{ title: string; tagline: string; narrative: string }> {
  const temporalWindow = getTemporalWindow();

  try {
    const prompt = buildEncounterPrompt(type, rarity, temporalWindow, sectorId);

    const result = await generateText({
      prompt,
      maxTokens: 150,
      temperature: 0.92,
    });

    if (result && typeof result === 'string') {
      const parsed = parseAIResponse(result);
      if (parsed) return parsed;
    }
  } catch (error) {
    if (__DEV__) {
      console.warn('◈ [NarrativeEncounter] AI generation failed, using fallback:', error);
    }
  }

  // Fallback to handcrafted narratives
  return getFallbackNarrative(type, rarity, temporalWindow);
}

// ============================================================================
// FALLBACK NARRATIVES
// ============================================================================

const FALLBACK_NARRATIVES: Record<EncounterType, Array<{ title: string; tagline: string; narrative: string }>> = {
  regional_shift: [
    {
      title: 'SECTOR TRANSITION LOGGED',
      tagline: 'The local frequency has shifted',
      narrative: 'The brass dial ticks three degrees counter-clockwise as you cross an invisible boundary. The vacuum tubes dim momentarily, then stabilize at a new wavelength. This sector carries a different weight in the aether.',
    },
    {
      title: 'CARTOGRAPHIC ANOMALY',
      tagline: 'Uncharted territory registered',
      narrative: 'You step into terrain the device has not previously catalogued. Mercury silver readouts flicker with fresh coordinates. The void behind the glass seems to lean forward with curiosity.',
    },
    {
      title: 'FREQUENCY REALIGNMENT',
      tagline: 'The instruments recalibrate',
      narrative: 'A faint click-click-click emanates from the brass housing as internal gears adjust to the new locale. The spectral green glow strengthens. You have entered a region the device finds… noteworthy.',
    },
    {
      title: 'TERRITORIAL SIGIL CROSSED',
      tagline: 'Ancient ward boundary detected',
      narrative: 'The device\'s magnetometer swings wildly for a half-breath, then settles. Somewhere beneath the pavement, an old boundary still holds power. The mercury surface shows faint script that fades before you can read it.',
    },
  ],
  distance_threshold: [
    {
      title: 'KINETIC RESONANCE PEAK',
      tagline: 'Movement energy accumulates',
      narrative: 'Your accumulated footfall has reached a harmonic threshold. The vacuum tubes pulse in synchrony with your stride. The device drinks your kinetic offerings and hums with quiet satisfaction.',
    },
    {
      title: 'WALKING MEDITATION COMPLETE',
      tagline: 'The path reveals its purpose',
      narrative: 'The brass pedometer clicks over to a new register. In the mercury reflection, your path traces a sigil you did not intend. The device suggests this was always the route you were meant to walk.',
    },
    {
      title: 'STRIDE HARMONIC ACHIEVED',
      tagline: 'Your rhythm aligns with the earth',
      narrative: 'Five hundred meters of consistent motion have aligned your biorhythm with the local ley frequency. The device\'s inner workings spin freely now, lubricated by your devotion to the walk.',
    },
    {
      title: 'PILGRIM\'S BENCHMARK',
      tagline: 'Distance transforms the operative',
      narrative: 'The odometer needle crosses another invisible line. With each threshold passed, the device reveals slightly more of its true capabilities. You suspect it has been measuring more than distance.',
    },
  ],
  temporal_event: [
    {
      title: 'VEIL THINNING DETECTED',
      tagline: 'The hour between hours arrives',
      narrative: 'At this precise moment, the barrier between the observable and the occult grows gossamer-thin. Your device\'s vacuum tubes flare with colors that have no name. The brass casing grows warm to the touch.',
    },
    {
      title: 'CHRONOMETRIC SLIP',
      tagline: 'Time moves strangely here',
      narrative: 'The device\'s clock disagrees with your shadow by three seconds. In that gap, something watches from the mercury\'s depths. It passes. The instruments return to nominal, but you noticed.',
    },
    {
      title: 'SPECTRAL HOUR TRANSIT',
      tagline: 'The twilight frequency activates',
      narrative: 'Between one breath and the next, the world acquires an additional dimension visible only through the device\'s viewfinder. The brass frame vibrates at a frequency your bones recognize but your mind cannot name.',
    },
    {
      title: 'ATMOSPHERIC PRESSURE SHIFT',
      tagline: 'The void draws closer',
      narrative: 'An imperceptible change in the air. The mercury column rises without cause. Deep within the device, a gear that has never turned before completes one slow revolution.',
    },
  ],
  anomaly: [
    {
      title: 'UNCLASSIFIED READING',
      tagline: 'No known phenomenon matches',
      narrative: 'Every indicator on the device contradicts its neighbor. The vacuum tubes display a color spectrum that shouldn\'t exist in this dimension. You stand very still while the anomaly passes through you like a cold tide.',
    },
    {
      title: 'VOID ECHO INTERCEPTED',
      tagline: 'Something answers from the dark',
      narrative: 'The device emits three tones in descending pitch — a sequence you never programmed. From somewhere impossibly far away, three answering tones rise. The mercury surface shows a face that is not yours.',
    },
    {
      title: 'BRASS RESONANCE CASCADE',
      tagline: 'The machine speaks unbidden',
      narrative: 'Without input, the device\'s internal clockwork accelerates to a velocity that should be mechanically impossible. For seven seconds, every brass surface in a ten-meter radius hums the same note. Then silence.',
    },
    {
      title: 'SPECTRAL IMPRINT LOGGED',
      tagline: 'A presence was here before you',
      narrative: 'The mercury viewfinder reveals a thermal ghost — the heat signature of someone who walked this exact path hours ago. Or perhaps centuries. The device cannot determine which, and this troubles it.',
    },
  ],
};

function getFallbackNarrative(
  type: EncounterType,
  _rarity: EncounterRarity,
  _temporalWindow: string,
): { title: string; tagline: string; narrative: string } {
  const pool = FALLBACK_NARRATIVES[type];
  return pool[Math.floor(Math.random() * pool.length)];
}

// ============================================================================
// ENCOUNTER TRIGGER LOGIC
// ============================================================================

/**
 * Check if an encounter should be triggered based on current conditions.
 * Returns the encounter type to trigger, or null if no encounter.
 */
export function checkEncounterTrigger(
  latitude: number,
  longitude: number,
): EncounterType | null {
  const now = Date.now();

  // Cooldown check
  if (now - encounterState.lastEncounterTime < ENCOUNTER_COOLDOWN_MS) {
    return null;
  }

  // Session limit check
  if (encounterState.sessionEncounterCount >= MAX_SESSION_ENCOUNTERS) {
    return null;
  }

  // Calculate sector
  const currentSector = getSectorId(latitude, longitude);

  // ── TRIGGER 1: Regional Shift ────────────────────────────────────────────
  if (!encounterState.visitedSectors.has(currentSector)) {
    encounterState.visitedSectors.add(currentSector);
    // Only trigger if we've moved from a previous sector (not first scan)
    if (encounterState.previousLocation !== null) {
      encounterState.previousLocation = { latitude, longitude };
      return 'regional_shift';
    }
  }

  // ── TRIGGER 2: Distance Threshold ────────────────────────────────────────
  if (encounterState.previousLocation) {
    const dist = haversineDistance(
      encounterState.previousLocation.latitude,
      encounterState.previousLocation.longitude,
      latitude,
      longitude,
    );
    encounterState.distanceSinceLastEncounter += dist;

    if (encounterState.distanceSinceLastEncounter >= DISTANCE_THRESHOLD_M) {
      encounterState.distanceSinceLastEncounter = 0;
      encounterState.previousLocation = { latitude, longitude };
      return 'distance_threshold';
    }
  }

  // Update previous location for next check
  encounterState.previousLocation = { latitude, longitude };

  // ── TRIGGER 3: Temporal Events (low probability per check) ───────────────
  const temporalWindow = getTemporalWindow();
  const isLiminalHour = temporalWindow === 'dawn' || temporalWindow === 'dusk' || temporalWindow === 'midnight';
  if (isLiminalHour && Math.random() < 0.02) { // 2% chance during liminal hours
    return 'temporal_event';
  }

  // ── TRIGGER 4: Anomaly (very low frequency) ──────────────────────────────
  if (Math.random() < 0.005) { // 0.5% chance per check
    return 'anomaly';
  }

  return null;
}

/**
 * Generate a full narrative encounter.
 * Call this when checkEncounterTrigger returns a non-null type.
 */
export async function generateEncounter(
  type: EncounterType,
  latitude: number,
  longitude: number,
): Promise<NarrativeEncounter> {
  const rarity = determineRarity(type);
  const sectorId = getSectorId(latitude, longitude);

  // Generate narrative via AI (with fallback)
  const { title, tagline, narrative } = await generateEncounterNarrative(type, rarity, sectorId);

  const encounter: NarrativeEncounter = {
    id: generateEncounterId(),
    type,
    rarity,
    title,
    tagline,
    narrative,
    icon: getEncounterIcon(type, rarity),
    timestamp: Date.now(),
    location: { latitude, longitude },
    sectorId,
  };

  // Update state
  encounterState.lastEncounterTime = Date.now();
  encounterState.sessionEncounterCount += 1;

  // Persist to history
  await saveEncounterToHistory(encounter);

  return encounter;
}

// ============================================================================
// PERSISTENCE
// ============================================================================

/**
 * Save encounter to AsyncStorage history
 */
async function saveEncounterToHistory(encounter: NarrativeEncounter): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(ENCOUNTER_HISTORY_KEY);
    const history: NarrativeEncounter[] = raw ? JSON.parse(raw) : [];
    history.unshift(encounter);
    // Trim to max size
    const trimmed = history.slice(0, MAX_STORED_ENCOUNTERS);
    await AsyncStorage.setItem(ENCOUNTER_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // Non-critical
  }
}

/**
 * Get encounter history from storage
 */
export async function getEncounterHistory(): Promise<NarrativeEncounter[]> {
  try {
    const raw = await AsyncStorage.getItem(ENCOUNTER_HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Initialize visited sectors from storage (call on app start)
 */
export async function initializeEncounterState(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(VISITED_SECTORS_KEY);
    if (raw) {
      const sectors: string[] = JSON.parse(raw);
      encounterState.visitedSectors = new Set(sectors);
    }
  } catch {
    // Non-critical — start fresh
  }
}

/**
 * Persist visited sectors to storage (call periodically)
 */
export async function persistVisitedSectors(): Promise<void> {
  try {
    const sectors = Array.from(encounterState.visitedSectors);
    await AsyncStorage.setItem(VISITED_SECTORS_KEY, JSON.stringify(sectors));
  } catch {
    // Non-critical
  }
}

/**
 * Reset session encounter state (call on new session/app foreground)
 */
export function resetEncounterSession(): void {
  encounterState.sessionEncounterCount = 0;
  encounterState.distanceSinceLastEncounter = 0;
  encounterState.lastEncounterTime = 0;
  encounterState.previousLocation = null;
}

// ============================================================================
// RARITY DISPLAY HELPERS
// ============================================================================

export const RARITY_CONFIG: Record<EncounterRarity, {
  label: string;
  color: string;
  glowColor: string;
  borderColor: string;
}> = {
  common: {
    label: 'COMMON',
    color: '#B8B8C0',     // Mercury Silver
    glowColor: 'rgba(184, 184, 192, 0.2)',
    borderColor: 'rgba(184, 184, 192, 0.4)',
  },
  uncommon: {
    label: 'UNCOMMON',
    color: '#C8A84E',     // Brass Gold
    glowColor: 'rgba(200, 168, 78, 0.25)',
    borderColor: 'rgba(200, 168, 78, 0.5)',
  },
  rare: {
    label: 'RARE',
    color: '#00FF88',     // Aetheric Green
    glowColor: 'rgba(0, 255, 136, 0.2)',
    borderColor: 'rgba(0, 255, 136, 0.4)',
  },
  legendary: {
    label: 'LEGENDARY',
    color: '#E040FB',     // Void Purple
    glowColor: 'rgba(224, 64, 251, 0.25)',
    borderColor: 'rgba(224, 64, 251, 0.5)',
  },
};
