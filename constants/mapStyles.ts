/**
 * ============================================================================
 * MAP STYLES – Daylight & Afterdark Tactical Modes
 * ============================================================================
 *
 * Two premium map styles designed for Stepquest's operative aesthetic:
 *
 * DAYLIGHT MODE:
 *   Clean, high-visibility style optimized for bright outdoor conditions.
 *   Light canvas with subtle warm tones, crisp road hierarchy, and
 *   minimal chrome for distraction-free navigation.
 *
 * AFTERDARK MODE:
 *   High-intensity "Tactical Gold" theme for night-time operations.
 *   Near-black canvas with amber/gold street network, glowing roads,
 *   and visible building footprints for urban tactical detail.
 *
 * Both styles maintain the premium, elite operative feel.
 */

// ============================================================================
// AFTERDARK MAP STYLE – Tactical Gold (Night Operations)
// ============================================================================
export const afterdarkMapStyle = [
  // ── BASE CANVAS ──────────────────────────────────────────────────────────
  {
    elementType: 'geometry',
    stylers: [{ color: '#080816' }],
  },
  {
    elementType: 'labels.text.fill',
    stylers: [{ color: '#E0C050' }, { visibility: 'on' }],
  },
  {
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#000000' }, { weight: 6 }],
  },
  {
    elementType: 'labels.icon',
    stylers: [{ visibility: 'off' }],
  },

  // ── GLOBAL ROAD VISIBILITY ─────────────────────────────────────────────
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }, { color: '#181830' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ visibility: 'on' }, { color: '#4A3D20' }],
  },
  {
    featureType: 'road',
    elementType: 'labels',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#D4B050' }, { visibility: 'on' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#000000' }, { weight: 5 }],
  },

  // ── LOCAL ROADS ─────────────────────────────────────────────────────────
  {
    featureType: 'road.local',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'road.local',
    elementType: 'geometry.fill',
    stylers: [{ color: '#22223E' }, { weight: 3.5 }],
  },
  {
    featureType: 'road.local',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#9A8040' }, { weight: 2 }],
  },
  {
    featureType: 'road.local',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#D4B050' }, { visibility: 'on' }],
  },
  {
    featureType: 'road.local',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#000000' }, { weight: 4.5 }],
  },

  // ── ARTERIAL ROADS ──────────────────────────────────────────────────────
  {
    featureType: 'road.arterial',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry.fill',
    stylers: [{ color: '#2A2A52' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#D4B050' }, { weight: 3 }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#F0D060' }, { visibility: 'on' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#000000' }, { weight: 5.5 }],
  },

  // ── HIGHWAYS ────────────────────────────────────────────────────────────
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.fill',
    stylers: [{ color: '#E0C050' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#A07818' }, { weight: 2.5 }],
  },
  {
    featureType: 'road.highway',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#0A0A14' }, { visibility: 'on' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#E0C050' }, { weight: 5 }],
  },
  {
    featureType: 'road.highway.controlled_access',
    elementType: 'geometry.fill',
    stylers: [{ color: '#F0D060' }],
  },
  {
    featureType: 'road.highway.controlled_access',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#D4B050' }],
  },

  // ── WATER ───────────────────────────────────────────────────────────────
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#0A1A2A' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#3A6A8A' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#060E16' }, { weight: 4 }],
  },

  // ── PARKS & NATURE ──────────────────────────────────────────────────────
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#0E1A0E' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#1E3A1E' }, { visibility: 'on' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#4A8A4A' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#0A0F0A' }, { weight: 3 }],
  },

  // ── POI CATEGORIES – Hidden ─────────────────────────────────────────────
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.government', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.medical', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.school', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.sports_complex', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.attraction', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.place_of_worship', stylers: [{ visibility: 'off' }] },

  // ── BUILDINGS ───────────────────────────────────────────────────────────
  {
    featureType: 'landscape.man_made',
    elementType: 'geometry.fill',
    stylers: [{ color: '#0E0E22' }],
  },
  {
    featureType: 'landscape.man_made',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#2A2A50' }, { visibility: 'on' }],
  },

  // ── LANDSCAPE ───────────────────────────────────────────────────────────
  {
    featureType: 'landscape.natural',
    elementType: 'geometry',
    stylers: [{ color: '#0A0F0A' }],
  },
  {
    featureType: 'landscape.natural.terrain',
    elementType: 'geometry',
    stylers: [{ color: '#0C110C' }],
  },

  // ── TRANSIT ─────────────────────────────────────────────────────────────
  {
    featureType: 'transit',
    elementType: 'geometry',
    stylers: [{ color: '#14142A' }, { visibility: 'on' }],
  },
  {
    featureType: 'transit',
    elementType: 'labels',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'transit.line',
    elementType: 'geometry',
    stylers: [{ color: '#1E1E40' }, { visibility: 'on' }],
  },
  { featureType: 'transit.station', stylers: [{ visibility: 'off' }] },

  // ── ADMINISTRATIVE ──────────────────────────────────────────────────────
  {
    featureType: 'administrative',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#3A2E18' }, { weight: 1.5 }],
  },
  {
    featureType: 'administrative.country',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#5A4420' }, { weight: 2 }],
  },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#F0D860' }, { visibility: 'on' }],
  },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#000000' }, { weight: 7 }],
  },
  {
    featureType: 'administrative.neighborhood',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#D4B848' }, { visibility: 'on' }],
  },
  {
    featureType: 'administrative.neighborhood',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#000000' }, { weight: 5.5 }],
  },
];


// ============================================================================
// DAYLIGHT MAP STYLE – Clean Tactical Light (Day Operations)
// ============================================================================
// Warm, high-visibility parchment canvas with sharp road hierarchy.
// Designed for bright outdoor conditions with premium minimalist aesthetics.
// Maintains the operative feel through subtle military-grade precision.
// ============================================================================
export const daylightMapStyle = [
  // ── BASE CANVAS – Warm parchment field ──────────────────────────────────
  {
    elementType: 'geometry',
    stylers: [{ color: '#F5F0E8' }],
  },
  // Dark charcoal labels for maximum outdoor readability
  {
    elementType: 'labels.text.fill',
    stylers: [{ color: '#3A3A3A' }, { visibility: 'on' }],
  },
  {
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#FFFFFF' }, { weight: 3 }],
  },
  // Strip default POI icons – maintain clean operative interface
  {
    elementType: 'labels.icon',
    stylers: [{ visibility: 'off' }],
  },

  // ── GLOBAL ROAD VISIBILITY ─────────────────────────────────────────────
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }, { color: '#FFFFFF' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ visibility: 'on' }, { color: '#DDD8CC' }],
  },
  {
    featureType: 'road',
    elementType: 'labels',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#555555' }, { visibility: 'on' }],
  },
  {
    featureType: 'road',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#FFFFFF' }, { weight: 4 }],
  },

  // ── LOCAL ROADS – Clean white with subtle warm edges ────────────────────
  {
    featureType: 'road.local',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'road.local',
    elementType: 'geometry.fill',
    stylers: [{ color: '#FFFFFF' }, { weight: 2.5 }],
  },
  {
    featureType: 'road.local',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#E0D8C8' }, { weight: 1.5 }],
  },
  {
    featureType: 'road.local',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#666666' }, { visibility: 'on' }],
  },
  {
    featureType: 'road.local',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#FFFFFF' }, { weight: 3 }],
  },

  // ── ARTERIAL ROADS – Warm off-white with darker borders ─────────────────
  {
    featureType: 'road.arterial',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry.fill',
    stylers: [{ color: '#F8F4EC' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#C8BFA8' }, { weight: 2 }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#444444' }, { visibility: 'on' }],
  },
  {
    featureType: 'road.arterial',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#FFFFFF' }, { weight: 4 }],
  },

  // ── HIGHWAYS – Distinguished with warm gold accent ──────────────────────
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ visibility: 'on' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.fill',
    stylers: [{ color: '#EDE4CC' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#C8B888' }, { weight: 2 }],
  },
  {
    featureType: 'road.highway',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#3A3A3A' }, { visibility: 'on' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#FFFFFF' }, { weight: 4 }],
  },
  {
    featureType: 'road.highway.controlled_access',
    elementType: 'geometry.fill',
    stylers: [{ color: '#E5D8B8' }],
  },
  {
    featureType: 'road.highway.controlled_access',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#C0A878' }],
  },

  // ── WATER – Soft blue for natural contrast ──────────────────────────────
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#C8DDE8' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#6B8DA0' }],
  },
  {
    featureType: 'water',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#FFFFFF' }, { weight: 3 }],
  },

  // ── PARKS & NATURE – Muted green for clear boundaries ───────────────────
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#D8E8D0' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#B8D0A8' }, { visibility: 'on' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#5A7A50' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#FFFFFF' }, { weight: 3 }],
  },

  // ── POI CATEGORIES – Hidden for clean operative interface ───────────────
  { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.government', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.medical', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.school', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.sports_complex', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.attraction', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.place_of_worship', stylers: [{ visibility: 'off' }] },

  // ── BUILDINGS – Subtle footprints for spatial awareness ─────────────────
  {
    featureType: 'landscape.man_made',
    elementType: 'geometry.fill',
    stylers: [{ color: '#EBE6DC' }],
  },
  {
    featureType: 'landscape.man_made',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#D8D0C0' }, { visibility: 'on' }],
  },

  // ── LANDSCAPE – Warm natural tones ──────────────────────────────────────
  {
    featureType: 'landscape.natural',
    elementType: 'geometry',
    stylers: [{ color: '#EDE8DC' }],
  },
  {
    featureType: 'landscape.natural.terrain',
    elementType: 'geometry',
    stylers: [{ color: '#E5E0D4' }],
  },

  // ── TRANSIT – Subtle for context ────────────────────────────────────────
  {
    featureType: 'transit',
    elementType: 'geometry',
    stylers: [{ color: '#E0DCD0' }, { visibility: 'on' }],
  },
  {
    featureType: 'transit',
    elementType: 'labels',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'transit.line',
    elementType: 'geometry',
    stylers: [{ color: '#D8D0C0' }, { visibility: 'on' }],
  },
  { featureType: 'transit.station', stylers: [{ visibility: 'off' }] },

  // ── ADMINISTRATIVE – Clean subtle borders ───────────────────────────────
  {
    featureType: 'administrative',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#C8C0B0' }, { weight: 1 }],
  },
  {
    featureType: 'administrative.country',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#A8A090' }, { weight: 1.5 }],
  },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#333333' }, { visibility: 'on' }],
  },
  {
    featureType: 'administrative.locality',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#FFFFFF' }, { weight: 5 }],
  },
  {
    featureType: 'administrative.neighborhood',
    elementType: 'labels.text.fill',
    stylers: [{ color: '#555555' }, { visibility: 'on' }],
  },
  {
    featureType: 'administrative.neighborhood',
    elementType: 'labels.text.stroke',
    stylers: [{ color: '#FFFFFF' }, { weight: 4 }],
  },
];
