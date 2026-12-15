/**
 * Google Places Service
 * Searches for real-world POIs matching mission destination types.
 *
 * All Google calls go through the StepQuest API (Places API (New) on the
 * server, with caching + rate limits). The app never holds a Places key.
 * One request per tier replaces the old one-request-per-type loop.
 */

import { DestinationType } from '@/types/mission';
import { isValidCoordinate } from '@/utils/coordinateValidation';
import { apiPost } from '@/lib/api';

export interface POI {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  placeId: string;
  types?: string[];
  rating?: number;
  userRatingsTotal?: number;
  isOpenNow?: boolean;
  priceLevel?: number;
  vicinity?: string;
}

export interface POIResult {
  success: boolean;
  poi?: POI;
  error?: string;
}

export interface MultiPOIResult {
  success: boolean;
  pois: POI[];
  error?: string;
}


/**
 * Map mission destination types to Google Places API types
 * ENHANCED: Prioritizes interesting, distinctive venues
 */
const DESTINATION_TYPE_MAPPING: Record<DestinationType, string[]> = {
  bakery: ['bakery', 'cafe'],
  cafe: ['cafe', 'coffee_shop'],
  park: ['park'],
  landmark: ['tourist_attraction', 'cemetery', 'church'],
  restaurant: ['restaurant'],
  shop: ['book_store', 'florist', 'home_goods_store', 'store'],
  gallery: ['art_gallery', 'museum'],
  viewpoint: ['tourist_attraction', 'park'],
  mystery: ['tourist_attraction', 'art_gallery', 'museum'],
};

/**
 * Categories to EXCLUDE from discovery (generic/boring)
 */
const BORING_CATEGORIES = new Set([
  'grocery_store',
  'convenience_store',
  'gas_station',
  'pharmacy',
  'atm',
  'bank',
  'post_office',
  'supermarket',
  'department_store',
  'car_dealer',
  'car_rental',
  'car_wash',
  'parking',
  'storage',
]);

/**
 * SERVICE-AREA BUSINESS TYPES to EXCLUDE
 * These are typically home-based or service-area businesses without physical storefronts
 * CRITICAL: We want physical, walk-in commercial locations ONLY
 */
const SERVICE_AREA_BUSINESS_TYPES = new Set([
  // Home services & contractors
  'locksmith',
  'plumber',
  'electrician',
  'roofing_contractor',
  'painter',
  'general_contractor',
  'hvac',
  'handyman',

  // Moving & transportation services
  'moving_company',
  'storage',
  'truck_rental',

  // Professional services (often home-based)
  'real_estate_agency',
  'insurance_agency',
  'travel_agency',
  'accounting',
  'lawyer',
  'notary',

  // Automotive services (service-area)
  'car_repair',
  'auto_body_shop',
  'towing_service',

  // Health services (often home-based or mobile)
  'physiotherapist',
  'chiropractor',
  'massage_therapist',
  'dentist', // Often not interesting walking destinations
  'doctor',  // Healthcare facilities not interesting walking destinations
  'veterinary_care',

  // Financial/business services
  'atm',
  'finance',
  'insurance',

  // Other service-area
  'laundry',
  'dry_cleaning', // Service pickup/dropoff, not destination
  'funeral_home',
]);

/**
 * Interest multipliers for distinctive venue types
 * Higher values = more interesting destinations
 */
const INTEREST_MULTIPLIERS: Record<string, number> = {
  // Highly interesting (2.0+)
  book_store: 2.0,
  vintage_store: 2.0,
  antique_store: 2.0,
  art_gallery: 1.9,
  cemetery: 1.7,

  // Very interesting (1.8-1.9)
  coffee_shop: 1.8,
  bakery: 1.8,
  viewpoint: 1.8,

  // Interesting (1.5-1.7)
  florist: 1.6,
  home_goods_store: 1.5,
  park: 1.5,
  museum: 1.7,
  tourist_attraction: 1.5,

  // Default (1.0)
  restaurant: 1.0,
  cafe: 1.2,
  store: 0.8,
  shopping_mall: 0.6,
  point_of_interest: 1.0,
};

/**
 * Common chain name patterns to detect and deprioritize
 */
const CHAIN_PATTERNS = [
  // Coffee chains
  /starbucks/i,
  /dunkin/i,
  /peet'?s coffee/i,
  /caribou coffee/i,

  // Fast food
  /mcdonald'?s/i,
  /burger king/i,
  /wendy'?s/i,
  /taco bell/i,
  /subway/i,
  /chipotle/i,
  /panera/i,

  // Convenience/grocery
  /7-eleven/i,
  /circle k/i,
  /walgreens/i,
  /cvs/i,
  /walmart/i,
  /target/i,
  /safeway/i,
  /kroger/i,
  /whole foods/i,

  // Generic retail
  /best buy/i,
  /home depot/i,
  /lowe'?s/i,
];

/**
 * POI Quality Score Interface
 */
interface POIQualityScore {
  score: number; // 0-100
  isChain: boolean;
  isServiceArea: boolean;
  isLikelyResidential: boolean;
  distinctivenessRatio: number;
  categoryInterest: number;
  reasons: string[];
}

/**
 * Residential address indicators
 * These patterns suggest the business operates from a home
 */
const RESIDENTIAL_ADDRESS_PATTERNS = [
  /\b\d+\s+(apt|apartment|unit|suite|#)\s*\d+/i,  // "123 Suite 5", "456 Apt 2B"
  /\bunit\s*\d+/i,                                 // "Unit 12"
  /\bapt\s*\d+/i,                                   // "Apt 5"
  /\bsuite\s*\d+[a-z]/i,                           // "Suite 5B" (residential-style)
];

/**
 * Keywords that suggest a non-commercial address
 */
const RESIDENTIAL_KEYWORDS = new Set([
  'home',
  'residence',
  'residential',
  'house',
  'dwelling',
]);

/**
 * Calculate quality score for a POI to determine if it's "interesting"
 *
 * ENHANCED: Now filters home-based and service-area businesses
 *
 * Scoring factors:
 * - High rating with moderate reviews = distinctive local spot (BOOST)
 * - Chain detection = generic (PENALTY)
 * - Service-area business = home-based/no storefront (EXCLUDE)
 * - Residential address patterns = operates from home (EXCLUDE)
 * - Category interest multiplier = unique venue type (BOOST)
 * - Boring categories = filtered out (EXCLUDE)
 *
 * Example: 4.8★ bakery with 50 reviews > 4.2★ Starbucks with 2000 reviews
 */
function calculatePOIQualityScore(poi: POI): POIQualityScore {
  const reasons: string[] = [];
  let score = 50; // Start at baseline

  // Factor 1: Chain detection (MAJOR PENALTY)
  const isChain = CHAIN_PATTERNS.some(pattern => pattern.test(poi.name));
  if (isChain) {
    score -= 30;
    reasons.push('Chain detected');
  }

  // Factor 2: Boring category detection (EXCLUDE)
  const hasBoring = poi.types?.some(type => BORING_CATEGORIES.has(type));
  if (hasBoring) {
    score = 0; // Instant disqualification
    reasons.push('Boring category');
    return {
      score,
      isChain,
      isServiceArea: false,
      isLikelyResidential: false,
      distinctivenessRatio: 0,
      categoryInterest: 0,
      reasons,
    };
  }

  // Factor 3: SERVICE-AREA BUSINESS DETECTION (EXCLUDE)
  // These are typically home-based or mobile services without physical storefronts
  const isServiceArea = poi.types?.some(type => SERVICE_AREA_BUSINESS_TYPES.has(type));
  if (isServiceArea) {
    score = 0; // Instant disqualification
    reasons.push('Service-area business (no physical storefront)');
    return {
      score,
      isChain,
      isServiceArea: true,
      isLikelyResidential: false,
      distinctivenessRatio: 0,
      categoryInterest: 0,
      reasons,
    };
  }

  // Factor 4: RESIDENTIAL ADDRESS DETECTION (EXCLUDE)
  // Check if address contains patterns suggesting it's a home-based business
  const address = poi.address || poi.vicinity || '';
  const isLikelyResidential = RESIDENTIAL_ADDRESS_PATTERNS.some(pattern =>
    pattern.test(address)
  ) || Array.from(RESIDENTIAL_KEYWORDS).some(keyword =>
    address.toLowerCase().includes(keyword)
  );

  if (isLikelyResidential) {
    score -= 40; // Major penalty for likely residential
    reasons.push('Likely home-based (residential address patterns detected)');

    // If score drops to zero, exclude entirely
    if (score <= 10) {
      return {
        score: 0,
        isChain,
        isServiceArea: false,
        isLikelyResidential: true,
        distinctivenessRatio: 0,
        categoryInterest: 0,
        reasons,
      };
    }
  }

  // Factor 5: Distinctiveness ratio (rating vs review volume)
  // Sweet spot: 4.5-5.0 stars with 20-200 reviews = local gem
  // Avoid: High reviews (>1000) often = chains
  const rating = poi.rating || 0;
  const reviewCount = poi.userRatingsTotal || 0;

  if (reviewCount > 0) {
    // Calculate distinctiveness: rating / log10(reviews)
    // This favors high-rated places with moderate review counts
    const logReviews = Math.log10(Math.max(reviewCount, 1));
    const distinctivenessRatio = rating / Math.max(logReviews, 1);

    // Sweet spot: 4.5+ rating with 20-200 reviews
    if (rating >= 4.5 && reviewCount >= 20 && reviewCount <= 200) {
      score += 25;
      reasons.push('Local gem (high rating, moderate reviews)');
    } else if (rating >= 4.0 && reviewCount >= 10 && reviewCount <= 500) {
      score += 15;
      reasons.push('Quality spot');
    }

    // Penalty for suspiciously high review counts (likely chains)
    if (reviewCount > 1000) {
      score -= 15;
      reasons.push('Very high reviews (possibly chain)');
    }
  } else {
    score -= 10;
    reasons.push('No reviews');
  }

  // Factor 6: Category interest multiplier
  let categoryInterest = 1.0;
  if (poi.types && poi.types.length > 0) {
    // Find highest interest multiplier from POI's types
    const multipliers = poi.types
      .map(type => INTEREST_MULTIPLIERS[type] || 1.0)
      .filter(m => m > 1.0);

    if (multipliers.length > 0) {
      categoryInterest = Math.max(...multipliers);
      const boost = Math.round((categoryInterest - 1.0) * 20);
      score += boost;
      reasons.push(`Interesting category (${categoryInterest.toFixed(1)}x)`);
    }
  }

  // Factor 7: Open now bonus
  if (poi.isOpenNow) {
    score += 5;
    reasons.push('Open now');
  }

  // Calculate final distinctiveness ratio for reporting
  const finalDistinctiveness = reviewCount > 0
    ? rating / Math.log10(Math.max(reviewCount, 1))
    : 0;

  // Clamp score to 0-100
  score = Math.max(0, Math.min(100, score));

  return {
    score,
    isChain,
    isServiceArea: false, // Passed all service-area checks
    isLikelyResidential: isLikelyResidential && score > 10, // Only flag if not already excluded
    distinctivenessRatio: finalDistinctiveness,
    categoryInterest,
    reasons,
  };
}

/**
 * Check if a POI is "interesting" based on quality score
 * Threshold: 50+ = interesting, <50 = skip
 */
function isInterestingPOI(poi: POI): boolean {
  const qualityScore = calculatePOIQualityScore(poi);
  return qualityScore.score >= 50;
}

/**
 * Fetch candidate POIs from the API (one billable Google call per request,
 * fewer with the server cache).
 */
async function fetchCandidatePOIs(
  location: { latitude: number; longitude: number },
  types: string[],
  radius: number,
  maxResults: number = 20,
  rank: 'popularity' | 'distance' = 'popularity'
): Promise<POI[]> {
  const res = await apiPost<{ success: boolean; pois: POI[] }>('/v1/places/nearby', {
    latitude: location.latitude,
    longitude: location.longitude,
    radius,
    types,
    maxResults,
    rank,
  });
  // NULL ISLAND BLOCKADE: never let invalid coordinates into the system
  return (res.pois || []).filter(
    (p) => isValidCoordinate({ latitude: p.latitude, longitude: p.longitude }) &&
      !(Math.abs(p.latitude) < 0.00001 && Math.abs(p.longitude) < 0.00001)
  );
}

/**
 * Filter + rank candidates with the quality scoring system.
 */
function selectInterestingPOIs(candidates: POI[], minRating: number, maxResults: number): POI[] {
  const seen = new Set<string>();
  const scored = candidates
    .filter((poi) => {
      if (seen.has(poi.placeId)) return false;
      seen.add(poi.placeId);
      const hasRating = poi.rating !== undefined && poi.rating !== null;
      const meetsMinRating = (poi.rating || 0) >= minRating;
      const isOpen = poi.isOpenNow !== false;
      return hasRating && meetsMinRating && isOpen && isInterestingPOI(poi);
    })
    .map((poi) => ({ poi, score: calculatePOIQualityScore(poi).score }));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxResults).map((s) => s.poi);
}

/**
 * Search for high-quality POIs across a set of Google place types in ONE request.
 */
export async function findHighQualityPOIsForTypes(
  location: { latitude: number; longitude: number },
  types: string[],
  radius: number,
  minRating: number = 4.0,
  maxResults: number = 20
): Promise<MultiPOIResult> {
  try {
    const candidates = await fetchCandidatePOIs(location, types, radius, 20);
    const pois = selectInterestingPOIs(candidates, minRating, maxResults);
    if (__DEV__) { console.log(`Places [${types.join(',')}] @${radius}m: ${candidates.length} candidates -> ${pois.length} interesting`); }
    return {
      success: pois.length > 0,
      pois,
      error: pois.length === 0 ? 'No interesting POIs found nearby' : undefined,
    };
  } catch (error) {
    console.error('Error searching for interesting POIs:', error);
    return { success: false, pois: [], error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/**
 * Search for high-quality POIs matching a destination type
 * - Filters out chains and boring categories
 * - Prioritizes distinctive local spots (high rating + moderate reviews)
 */
export async function findHighQualityPOIs(
  location: { latitude: number; longitude: number },
  destinationType: DestinationType,
  radius: number = 2000,
  minRating: number = 4.0,
  maxResults: number = 5
): Promise<MultiPOIResult> {
  const types = DESTINATION_TYPE_MAPPING[destinationType] || ['tourist_attraction'];
  return findHighQualityPOIsForTypes(location, types, radius, minRating, maxResults);
}

/**
 * Find the nearest POI matching the destination type (single request, ranked by distance).
 */
export async function findNearestPOI(
  location: { latitude: number; longitude: number },
  destinationType: DestinationType,
  radius: number = 2000
): Promise<POIResult> {
  try {
    const types = DESTINATION_TYPE_MAPPING[destinationType] || ['tourist_attraction'];
    const pois = await fetchCandidatePOIs(location, types, radius, 5, 'distance');
    if (pois.length === 0) {
      return { success: false, error: 'No matching POI found nearby' };
    }
    return { success: true, poi: pois[0] };
  } catch (error) {
    console.error('Error searching for POI:', error);
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/**
 * Search for a POI in a specific direction from origin
 * This helps ensure the POI is roughly in the direction the user should walk
 */
export async function findPOIInDirection(
  origin: { latitude: number; longitude: number },
  bearing: number,
  distance: number,
  destinationType: DestinationType
): Promise<POIResult> {
  // Project a point in the target direction
  const R = 6371000; // Earth's radius in meters
  const angularDistance = distance / R;

  const lat1 = (origin.latitude * Math.PI) / 180;
  const lon1 = (origin.longitude * Math.PI) / 180;
  const bearingRad = (bearing * Math.PI) / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
      Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearingRad)
  );

  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angularDistance) * Math.cos(lat1),
      Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
    );

  const targetLocation = {
    latitude: (lat2 * 180) / Math.PI,
    longitude: (lon2 * 180) / Math.PI,
  };

  // Search for POI near the projected target location
  // Use a smaller radius since we're targeting a specific area
  return findNearestPOI(targetLocation, destinationType, 1000);
}

/**
 * ENHANCED: Execute 6-tier parallel searches with Dynamic Quest Rotation
 * Features:
 * - Larger POI pools (20-30 results per tier) with random shuffling
 * - Directional bias (bearing-based filtering)
 * - History-aware filtering (blacklist support)
 * - Daily theme weighting
 *
 * Tier Structure:
 * - Chill: 500m-1km (20-30 results, select 2)
 * - Discovery: 1.5km-3km (20-30 results, select 2)
 * - Workout: 4km-6km (20-30 results, select 2)
 */
export async function searchMultiTierPOIs(
  location: { latitude: number; longitude: number },
  minRating: number = 4.0,
  options?: {
    /** Preferred bearing direction (0-360) for directional bias */
    bearingBias?: number;
    /** Place IDs to exclude (history blacklist) */
    blacklistedPlaceIds?: string[];
    /** Daily theme category weights */
    categoryWeights?: Record<string, number>;
  }
): Promise<{
  success: boolean;
  tierResults: {
    chill: POI[];
    discovery: POI[];
    workout: POI[];
  };
  varietyScore: number;
  error?: string;
}> {
  if (__DEV__) {
    console.log('Dynamic quest rotation engine - starting search at:', location.latitude.toFixed(6), location.longitude.toFixed(6));
  }

  try {
    // ONE Places request per tier (3 total, was 14). Each request covers
    // all the tier's place types; the server caches and rate-limits.
    const searchPromises = [
      // Chill Tier (~1km): cafes, coffee, parks
      findHighQualityPOIsForTypes(location, ['cafe', 'coffee_shop', 'park'], 1000, minRating, 20),
      // Discovery Tier (~2.5km): restaurants, bakeries
      findHighQualityPOIsForTypes(location, ['restaurant', 'bakery', 'cafe'], 2500, minRating, 20),
      // Workout Tier (~6km): shops + landmarks
      findHighQualityPOIsForTypes(
        location,
        ['book_store', 'florist', 'home_goods_store', 'store', 'tourist_attraction', 'cemetery', 'church', 'art_gallery', 'museum'],
        6000,
        minRating,
        20
      ),
    ];

    const results = await Promise.all(searchPromises);

    // Collect ALL results by tier
    let chillPOIs = [...results[0].pois];
    let discoveryPOIs = [...results[1].pois];
    let workoutPOIs = [...results[2].pois];

    if (__DEV__) {
      console.log('Raw pool sizes:', { chill: chillPOIs.length, discovery: discoveryPOIs.length, workout: workoutPOIs.length });
    }

    // FILTER: Apply blacklist (history-aware filtering)
    if (options?.blacklistedPlaceIds && options.blacklistedPlaceIds.length > 0) {
      const blacklist = new Set(options.blacklistedPlaceIds);

      const chillBefore = chillPOIs.length;
      const discoveryBefore = discoveryPOIs.length;
      const workoutBefore = workoutPOIs.length;

      chillPOIs = chillPOIs.filter(poi => !blacklist.has(poi.placeId));
      discoveryPOIs = discoveryPOIs.filter(poi => !blacklist.has(poi.placeId));
      workoutPOIs = workoutPOIs.filter(poi => !blacklist.has(poi.placeId));

      const chillFiltered = chillBefore - chillPOIs.length;
      const discoveryFiltered = discoveryBefore - discoveryPOIs.length;
      const workoutFiltered = workoutBefore - workoutPOIs.length;

      if (__DEV__) {
        console.log('Blacklist filtering removed:', { chill: chillFiltered, discovery: discoveryFiltered, workout: workoutFiltered });
      }
    }

    // FILTER: Apply directional bias (bearing-based filtering)
    if (options?.bearingBias !== undefined) {
      chillPOIs = filterByBearing(location, chillPOIs, options.bearingBias, 120); // ±60° tolerance
      discoveryPOIs = filterByBearing(location, discoveryPOIs, options.bearingBias, 140); // ±70° tolerance
      workoutPOIs = filterByBearing(location, workoutPOIs, options.bearingBias, 160); // ±80° tolerance

      if (__DEV__) {
        console.log(`Directional filtering (${getCardinalName(options.bearingBias)}):`, { chill: chillPOIs.length, discovery: discoveryPOIs.length, workout: workoutPOIs.length });
      }
    }

    // SHUFFLE: Randomize order to ensure variety
    chillPOIs = shuffleArray(chillPOIs);
    discoveryPOIs = shuffleArray(discoveryPOIs);
    workoutPOIs = shuffleArray(workoutPOIs);

    // SORT: Apply rating boost (top-rated get priority, but not exclusive)
    chillPOIs = sortWithRandomness(chillPOIs);
    discoveryPOIs = sortWithRandomness(discoveryPOIs);
    workoutPOIs = sortWithRandomness(workoutPOIs);

    // SELECT: Pick 2 from each tier (from the larger shuffled pools)
    const selectedChill = chillPOIs.slice(0, 2);
    const selectedDiscovery = discoveryPOIs.slice(0, 2);
    const selectedWorkout = workoutPOIs.slice(0, 2);

    if (__DEV__) {
      console.log('Final selection:', { chill: selectedChill.length, discovery: selectedDiscovery.length, workout: selectedWorkout.length });
    }

    const totalPOIs = selectedChill.length + selectedDiscovery.length + selectedWorkout.length;

    // Calculate variety score (how many are new)
    const allSelectedIds = [
      ...selectedChill.map(p => p.placeId),
      ...selectedDiscovery.map(p => p.placeId),
      ...selectedWorkout.map(p => p.placeId),
    ];

    const blacklist = options?.blacklistedPlaceIds || [];
    const newPlaces = allSelectedIds.filter(id => !blacklist.includes(id));
    const varietyScore = Math.round((newPlaces.length / Math.max(allSelectedIds.length, 1)) * 100);

    if (__DEV__) { console.log(`Variety Score: ${varietyScore}% new discoveries`); }

    return {
      success: totalPOIs > 0,
      tierResults: {
        chill: selectedChill,
        discovery: selectedDiscovery,
        workout: selectedWorkout,
      },
      varietyScore,
      error: totalPOIs === 0 ? 'No high-quality POIs found in any tier' : undefined,
    };
  } catch (error) {
    console.error('Error in multi-tier POI search:', error);
    return {
      success: false,
      tierResults: {
        chill: [],
        discovery: [],
        workout: [],
      },
      varietyScore: 0,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Helper: Calculate bearing from origin to POI
 */
function calculateBearing(
  origin: { latitude: number; longitude: number },
  destination: { latitude: number; longitude: number }
): number {
  const lat1 = (origin.latitude * Math.PI) / 180;
  const lat2 = (destination.latitude * Math.PI) / 180;
  const dLon = ((destination.longitude - origin.longitude) * Math.PI) / 180;

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  const bearing = (Math.atan2(y, x) * 180) / Math.PI;
  return (bearing + 360) % 360; // Normalize to 0-360
}

/**
 * Helper: Filter POIs by bearing direction
 */
function filterByBearing(
  origin: { latitude: number; longitude: number },
  pois: POI[],
  targetBearing: number,
  tolerance: number
): POI[] {
  return pois.filter(poi => {
    const bearing = calculateBearing(origin, poi);
    const diff = Math.abs(bearing - targetBearing);
    const normalizedDiff = Math.min(diff, 360 - diff);
    return normalizedDiff <= tolerance / 2;
  });
}

/**
 * Helper: Shuffle array using Fisher-Yates algorithm
 */
function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * Helper: Sort with controlled randomness (rating boost but not deterministic)
 */
function sortWithRandomness(pois: POI[]): POI[] {
  return pois.sort((a, b) => {
    const ratingA = (a.rating || 0) + (Math.random() * 0.5 - 0.25); // Add ±0.25 noise
    const ratingB = (b.rating || 0) + (Math.random() * 0.5 - 0.25);
    return ratingB - ratingA;
  });
}

/**
 * Helper: Get cardinal direction name from bearing
 */
function getCardinalName(bearing: number): string {
  if (bearing >= 337.5 || bearing < 22.5) return 'North';
  if (bearing >= 22.5 && bearing < 67.5) return 'Northeast';
  if (bearing >= 67.5 && bearing < 112.5) return 'East';
  if (bearing >= 112.5 && bearing < 157.5) return 'Southeast';
  if (bearing >= 157.5 && bearing < 202.5) return 'South';
  if (bearing >= 202.5 && bearing < 247.5) return 'Southwest';
  if (bearing >= 247.5 && bearing < 292.5) return 'West';
  return 'Northwest';
}
