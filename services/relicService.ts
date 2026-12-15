/**
 * ============================================================================
 * 🏺 RELIC SERVICE — Environmental Discovery System
 * ============================================================================
 *
 * Manages digital relics hidden at real-world GPS coordinates.
 * Relics are discovered when the user's GPS position is within
 * DISCOVERY_RADIUS_METERS of the relic's coordinate.
 *
 * Relic data is stored locally via AsyncStorage. Discovered relics
 * accumulate in the Reliquary section of the Field Journal.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

// ============================================================================
// TYPES
// ============================================================================

export type RelicCategory =
  | 'ancient_inscription'
  | 'cartographers_note'
  | 'field_sketch'
  | 'specimen'
  | 'cipher'
  | 'waystone';

/** Expanded relic class system */
export type RelicClass = 'standard' | 'cursed' | 'powered';

/** Special modifiers for Cursed and Powered relics */
export interface RelicModifiers {
  /** Cursed: step multiplier boost factor (e.g. 1.5 = 50% more XP) */
  stepMultiplier?: number;
  /** Cursed: reduces map visibility radius (0–1, where 1 = fully hidden) */
  mapVisibilityPenalty?: number;
  /** Powered: XP overcharge bonus added to every mission */
  overchargeBonus?: number;
}

export interface Relic {
  id: string;
  name: string;
  shortLore: string;
  fullLore: string;
  category: RelicCategory;
  coordinate: {
    latitude: number;
    longitude: number;
  };
  /** SVG path data or symbol key for the field sketch */
  sketchSymbol: string;
  /** Accent color for the relic card */
  accentColor: string;
  /** XP awarded on discovery */
  xpReward: number;
  /** Rarity: 1=common, 2=uncommon, 3=rare, 4=legendary */
  rarity: 1 | 2 | 3 | 4;
  /** Relic class: standard, cursed, or powered */
  relicClass?: RelicClass;
  /** Special modifiers for cursed/powered relics */
  modifiers?: RelicModifiers;
}

export interface DiscoveredRelic extends Relic {
  discoveredAt: string; // ISO timestamp
  discoveryLocation: {
    latitude: number;
    longitude: number;
  };
}

// ============================================================================
// CONSTANTS
// ============================================================================

export const DISCOVERY_RADIUS_METERS = 150; // Within 150m triggers discovery
const STORAGE_KEY = '@stepquest/discovered_relics';

// ============================================================================
// RARITY HELPERS
// ============================================================================

export const RARITY_LABELS: Record<number, string> = {
  1: 'COMMON',
  2: 'UNCOMMON',
  3: 'RARE',
  4: 'LEGENDARY',
};

export const RARITY_COLORS: Record<number, string> = {
  1: '#A69882',   // Parchment grey
  2: '#6B8E23',   // Mossy green
  3: '#4A90D9',   // Cerulean blue
  4: '#C8A84E',   // Gold
};

// ============================================================================
// GLOBAL RELIC REGISTRY
// ============================================================================
// These relics are distributed across popular urban areas worldwide.
// Coordinates placed at parks, historic squares, and notable landmarks.

export const GLOBAL_RELICS: Relic[] = [
  // ─── NORTH AMERICA ───────────────────────────────────────────────────────
  {
    id: 'relic_sf_mission_dolores',
    name: 'Cartographer\'s Compass Fragment',
    shortLore: 'A brass compass needle, still pointing true.',
    fullLore: 'Found near the oldest building in San Francisco. The brass needle has been magnetized by centuries of purpose, always pointing toward the journeys not yet taken. The cartographer who owned it was said to have mapped three dozen routes through these hills.',
    category: 'field_sketch',
    coordinate: { latitude: 37.7650, longitude: -122.4269 },
    sketchSymbol: 'compass',
    accentColor: '#C8A84E',
    xpReward: 120,
    rarity: 3,
  },
  {
    id: 'relic_sf_dolores_park',
    name: 'Worn Survey Stake',
    shortLore: 'A wooden stake carved with grid notations.',
    fullLore: 'Urban surveyors once marked the boundaries of this green expanse with hand-carved stakes. This one survived, its notations still legible: "Block 12, Parcel North, Elev. 112ft." Someone with careful eyes traced the same district on foot for decades.',
    category: 'waystone',
    coordinate: { latitude: 37.7596, longitude: -122.4269 },
    sketchSymbol: 'stake',
    accentColor: '#8B6914',
    xpReward: 75,
    rarity: 1,
  },
  {
    id: 'relic_nyc_central_park_bethesda',
    name: 'Angel\'s Lost Lore Tablet',
    shortLore: 'A stone tablet etched with a walker\'s creed.',
    fullLore: 'Carved beneath the gaze of the Bethesda Angel: "Whosoever walks with intention shall find the city reveals itself." Discovered by a solitary wanderer in 1887, buried near the fountain steps. The tablet reappears wherever committed explorers tread.',
    category: 'ancient_inscription',
    coordinate: { latitude: 40.7736, longitude: -73.9711 },
    sketchSymbol: 'tablet',
    accentColor: '#B8A97C',
    xpReward: 150,
    rarity: 3,
  },
  {
    id: 'relic_chicago_millennium_park',
    name: 'Reflected City Sketch',
    shortLore: 'A field sketch drawn in the reflection of a silver bean.',
    fullLore: 'An anonymous artist knelt on cold granite and sketched the city as it appeared in Cloud Gate\'s mirror surface — buildings inverted, the lake sky-beneath, people walking upside-down in a world of pure geometry. The sketch has never been claimed.',
    category: 'field_sketch',
    coordinate: { latitude: 41.8826, longitude: -87.6233 },
    sketchSymbol: 'sketch',
    accentColor: '#A0B8C0',
    xpReward: 90,
    rarity: 2,
  },
  // ─── EUROPE ──────────────────────────────────────────────────────────────
  {
    id: 'relic_london_hyde_park',
    name: 'Victorian Walker\'s Almanac Fragment',
    shortLore: 'Torn pages from an 1847 walker\'s almanac.',
    fullLore: 'The Rambler\'s Almanac of 1847 documented every footpath in Greater London. This fragment, page 44, describes the serpentine as "a silver ribbon threaded through the city\'s heart." The author walked 10,000 miles to compile it, most of them through this park.',
    category: 'cartographers_note',
    coordinate: { latitude: 51.5074, longitude: -0.1659 },
    sketchSymbol: 'manuscript',
    accentColor: '#8B2500',
    xpReward: 110,
    rarity: 2,
  },
  {
    id: 'relic_paris_tuileries',
    name: 'Flaneur\'s Stone',
    shortLore: 'A smooth stone carried in a wanderer\'s pocket for thirty years.',
    fullLore: 'The flaneur — the philosophical city-wanderer of 19th century Paris — carried this stone as a thinking-companion. Its smooth face is inscribed with a single sentence: "La ville se livre à ceux qui marchent." (The city gives itself to those who walk.)',
    category: 'specimen',
    coordinate: { latitude: 48.8638, longitude: 2.3337 },
    sketchSymbol: 'stone',
    accentColor: '#6B8E23',
    xpReward: 140,
    rarity: 3,
  },
  {
    id: 'relic_berlin_tiergarten',
    name: 'Weimar-Era Trail Marker',
    shortLore: 'A cast-iron route marker with faded directions.',
    fullLore: 'Cast in the Weimar Republic era, this marker once directed Sunday walkers through the great park. Three of its four arms point to places that no longer exist by those names. Only one direction remains: Vorwärts — Forward.',
    category: 'waystone',
    coordinate: { latitude: 52.5145, longitude: 13.3501 },
    sketchSymbol: 'signpost',
    accentColor: '#555555',
    xpReward: 85,
    rarity: 2,
  },
  {
    id: 'relic_rome_villa_borghese',
    name: 'Botanist\'s Field Specimen Jar',
    shortLore: 'A sealed glass jar of preserved leaves and soil.',
    fullLore: 'A 19th-century botanist catalogued every plant species in the Borghese gardens over twenty-three years of daily walks. This specimen jar — sealed with wax and labeled in meticulous Latin — contains the final pressed specimen: Hedera helix, common ivy, the last thing she collected before her eyesight faded.',
    category: 'specimen',
    coordinate: { latitude: 41.9140, longitude: 12.4920 },
    sketchSymbol: 'specimen_jar',
    accentColor: '#4A7C59',
    xpReward: 130,
    rarity: 3,
  },
  // ─── ASIA-PACIFIC ─────────────────────────────────────────────────────────
  {
    id: 'relic_tokyo_shinjuku_gyoen',
    name: 'Haiku Stone',
    shortLore: 'A flat stone engraved with a walk-haiku.',
    fullLore: 'A retired civil servant came to this garden every morning for forty years. On his last visit, he left this stone: 足音だけが / 残る道を歩く / 桜が散る (Only footsteps remain / Walking the empty path / Cherry blossoms fall). Found by a groundskeeper who placed it here.',
    category: 'ancient_inscription',
    coordinate: { latitude: 35.6852, longitude: 139.7100 },
    sketchSymbol: 'stone',
    accentColor: '#C0647A',
    xpReward: 160,
    rarity: 4,
  },
  {
    id: 'relic_sydney_botanical',
    name: 'First Fleet Surveyor\'s Pin',
    shortLore: 'A brass surveying pin from an 1790 land survey.',
    fullLore: 'When the first colonial surveyors mapped Sydney Cove, they drove brass pins into the earth to mark their triangulation points. This pin, recovered during garden excavations, was used to locate the meridian of what would become the city. The entire urban grid radiates from this point.',
    category: 'field_sketch',
    coordinate: { latitude: -33.8641, longitude: 151.2168 },
    sketchSymbol: 'compass',
    accentColor: '#B8860B',
    xpReward: 100,
    rarity: 2,
  },
  // ─── COMMON URBAN RELICS (many locations) ─────────────────────────────────
  {
    id: 'relic_common_park_01',
    name: 'Walker\'s Chalk Mark',
    shortLore: 'A faded chalk arrow pointing toward the horizon.',
    fullLore: 'Urban walkers leave marks for those who follow — chalk arrows, knotted grass, scratches on stones. This mark, somehow preserved, pointed the way for dozens of explorers before you. Now it has been found, and the trail continues through you.',
    category: 'cipher',
    coordinate: { latitude: 51.5074, longitude: -0.1278 }, // London center
    sketchSymbol: 'arrow',
    accentColor: '#A0A0A0',
    xpReward: 60,
    rarity: 1,
  },
  {
    id: 'relic_common_square_01',
    name: 'Expedition Logbook Fragment',
    shortLore: 'A water-stained page from an explorer\'s logbook.',
    fullLore: 'Day 847: "Took the eastern approach through the market square. The route I sought was hidden behind the obvious path, as all worthy routes are. Counted 23 separate smells, 7 overheard conversations about weather, and one extraordinary face that seemed to hold all the city\'s history in its expression."',
    category: 'cartographers_note',
    coordinate: { latitude: 40.7128, longitude: -74.0060 }, // NYC
    sketchSymbol: 'manuscript',
    accentColor: '#D4B896',
    xpReward: 70,
    rarity: 1,
  },

  // ─── CURSED RELICS ────────────────────────────────────────────────────────
  // Cursed relics boost step multiplier but shroud map visibility
  {
    id: 'relic_cursed_shadow_compass',
    name: 'The Blind Cartographer\'s Eye',
    shortLore: 'A compass that points toward shadow, not north.',
    fullLore: 'Stolen from a cartographer who mapped territories that "ought not be mapped." The needle does not seek magnetic north — it seeks the nearest patch of true darkness. Those who carry it walk faster, driven by an unnamed urgency, but the world around them grows hazy and indistinct.',
    category: 'cipher',
    coordinate: { latitude: 51.5007, longitude: -0.1246 }, // Westminster, London
    sketchSymbol: 'compass',
    accentColor: '#6B00B8',
    xpReward: 200,
    rarity: 4,
    relicClass: 'cursed',
    modifiers: {
      stepMultiplier: 1.5,
      mapVisibilityPenalty: 0.4,
    },
  },
  {
    id: 'relic_cursed_mist_anchor',
    name: 'The Mist Anchor',
    shortLore: 'A chain link that never rusts, from a ship that never returned.',
    fullLore: 'Cut from the anchor chain of the Aetheric Wanderer, a vessel that sailed into an uncharted fog bank in 1892 and emerged without its crew. The iron is cold to the touch in all weather. It accelerates the bearer\'s pace — but the mist follows.',
    category: 'specimen',
    coordinate: { latitude: 48.8534, longitude: 2.3488 }, // Paris center
    sketchSymbol: 'stake',
    accentColor: '#4A0066',
    xpReward: 175,
    rarity: 3,
    relicClass: 'cursed',
    modifiers: {
      stepMultiplier: 1.35,
      mapVisibilityPenalty: 0.25,
    },
  },

  // ─── POWERED RELICS ──────────────────────────────────────────────────────
  // Powered relics glow Aetheric Green and grant Overcharge bonuses
  {
    id: 'relic_powered_aetheric_core',
    name: 'Aetheric Core Fragment',
    shortLore: 'A shard of crystallized Aetheric energy, warm to the touch.',
    fullLore: 'The Aetheric Mists occasionally solidify at ley-line intersections, producing translucent green crystals of concentrated energy. This fragment was recovered from a convergence point beneath the city grid. It pulses with a rhythm that matches no known heartbeat — and yet it feels deeply familiar.',
    category: 'waystone',
    coordinate: { latitude: 35.6762, longitude: 139.6503 }, // Tokyo Shibuya
    sketchSymbol: 'stone',
    accentColor: '#2ECC71',
    xpReward: 250,
    rarity: 4,
    relicClass: 'powered',
    modifiers: {
      overchargeBonus: 75,
    },
  },
  {
    id: 'relic_powered_surveyor_lens',
    name: 'The Overcharged Surveyor\'s Lens',
    shortLore: 'A brass telescoping lens that crackles with green current.',
    fullLore: 'A Victorian surveyor\'s instrument, modified by persons unknown with wiring of indeterminate material. The lens focuses not just light but Aetheric resonance — objects observed through it appear as they truly are, stripped of concealment and glowing with their inherent energy. Every expedition taken with this lens achieves more than its mere steps suggest.',
    category: 'cartographers_note',
    coordinate: { latitude: 41.9028, longitude: 12.4964 }, // Rome center
    sketchSymbol: 'manuscript',
    accentColor: '#27AE60',
    xpReward: 220,
    rarity: 3,
    relicClass: 'powered',
    modifiers: {
      overchargeBonus: 50,
    },
  },
];

// ============================================================================
// DISTANCE CALCULATION
// ============================================================================

export function calculateDistanceMeters(
  lat1: number, lon1: number,
  lat2: number, lon2: number
): number {
  const R = 6371000; // Earth radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// ============================================================================
// STORAGE OPERATIONS
// ============================================================================

export async function getDiscoveredRelics(): Promise<DiscoveredRelic[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveDiscoveredRelic(relic: DiscoveredRelic): Promise<void> {
  try {
    const existing = await getDiscoveredRelics();
    const alreadyFound = existing.some((r) => r.id === relic.id);
    if (!alreadyFound) {
      const updated = [relic, ...existing];
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    }
  } catch (err) {
    console.warn('[RelicService] Failed to save discovered relic:', err);
  }
}

export async function isRelicDiscovered(relicId: string): Promise<boolean> {
  try {
    const discovered = await getDiscoveredRelics();
    return discovered.some((r) => r.id === relicId);
  } catch {
    return false;
  }
}

// ============================================================================
// DISCOVERY SCAN
// ============================================================================

/**
 * Scans the user's current position against all undiscovered relics.
 * Returns any newly-in-range relic that hasn't been discovered yet.
 */
export async function scanForNearbyRelics(
  userLat: number,
  userLon: number,
  alreadyDiscoveredIds: Set<string>
): Promise<Relic[]> {
  const nearby: Relic[] = [];

  for (const relic of GLOBAL_RELICS) {
    if (alreadyDiscoveredIds.has(relic.id)) continue;

    const distance = calculateDistanceMeters(
      userLat, userLon,
      relic.coordinate.latitude, relic.coordinate.longitude
    );

    if (distance <= DISCOVERY_RADIUS_METERS) {
      nearby.push(relic);
    }
  }

  return nearby;
}
