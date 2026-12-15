/**
 * ============================================================================
 * 🌦️ WEATHER SERVICE — Open-Meteo Integration
 * ============================================================================
 *
 * Fetches real-time weather data from the free Open-Meteo API
 * (no API key required). Returns a simplified WeatherCondition
 * that drives the map overlay aesthetic.
 *
 * Conditions mapped to Field Journal effects:
 *  - 'clear'     → No overlay
 *  - 'mist'      → Ink-wash mist overlay (fog/drizzle)
 *  - 'rain'      → Charcoal rain lines
 *  - 'dust'      → Sepia dust particles
 *  - 'overcast'  → Subtle grey wash
 *  - 'snow'      → Fine white speckle overlay
 */

// ============================================================================
// TYPES
// ============================================================================

export type WeatherCondition = 'clear' | 'mist' | 'rain' | 'dust' | 'overcast' | 'snow';

export interface WeatherState {
  condition: WeatherCondition;
  description: string;
  /** WMO weather code from Open-Meteo */
  wmoCode: number;
  /** Temperature in Celsius */
  temperature: number;
  /** Wind speed in km/h */
  windSpeed: number;
  fetchedAt: number; // timestamp
}

// ============================================================================
// CONSTANTS
// ============================================================================

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';

// ============================================================================
// WMO CODE → CONDITION MAPPING
// ============================================================================
// Open-Meteo uses WMO weather interpretation codes:
// https://open-meteo.com/en/docs#weathervariables

function wmoToCondition(code: number): WeatherCondition {
  // 0: Clear sky
  if (code === 0) return 'clear';

  // 1-2: Mainly clear, partly cloudy
  if (code === 1 || code === 2) return 'clear';

  // 3: Overcast
  if (code === 3) return 'overcast';

  // 45, 48: Fog, depositing rime fog
  if (code === 45 || code === 48) return 'mist';

  // 51-57: Drizzle (light → dense → freezing)
  if (code >= 51 && code <= 57) return 'mist';

  // 61-67: Rain (slight → moderate → heavy → freezing)
  if (code >= 61 && code <= 67) return 'rain';

  // 71-77: Snow (slight → moderate → heavy → grains)
  if (code >= 71 && code <= 77) return 'snow';

  // 80-82: Rain showers (slight → moderate → violent)
  if (code >= 80 && code <= 82) return 'rain';

  // 85-86: Snow showers
  if (code === 85 || code === 86) return 'snow';

  // 95: Thunderstorm
  if (code === 95) return 'rain';

  // 96-99: Thunderstorm with hail
  if (code >= 96 && code <= 99) return 'rain';

  return 'clear';
}

function wmoToDescription(code: number): string {
  const descriptions: Record<number, string> = {
    0: 'Clear skies',
    1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Fog', 48: 'Rime fog',
    51: 'Light drizzle', 53: 'Moderate drizzle', 55: 'Dense drizzle',
    56: 'Freezing drizzle', 57: 'Heavy freezing drizzle',
    61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
    66: 'Freezing rain', 67: 'Heavy freezing rain',
    71: 'Slight snow', 73: 'Moderate snow', 75: 'Heavy snow',
    77: 'Snow grains',
    80: 'Slight showers', 81: 'Moderate showers', 82: 'Violent showers',
    85: 'Snow showers', 86: 'Heavy snow showers',
    95: 'Thunderstorm', 96: 'Thunderstorm + hail', 99: 'Thunderstorm + heavy hail',
  };
  return descriptions[code] ?? 'Unknown conditions';
}

// ============================================================================
// MODULE-LEVEL CACHE
// ============================================================================

let cachedWeather: WeatherState | null = null;
let lastFetchCoords: { lat: number; lon: number } | null = null;

// ============================================================================
// FETCH
// ============================================================================

/**
 * Fetch current weather for the given coordinates.
 * Results are cached for CACHE_TTL_MS to limit API calls.
 */
export async function fetchWeather(
  latitude: number,
  longitude: number
): Promise<WeatherState | null> {
  const now = Date.now();

  // Return cached result if fresh enough & location hasn't moved significantly
  if (cachedWeather && (now - cachedWeather.fetchedAt) < CACHE_TTL_MS) {
    if (lastFetchCoords) {
      const latDiff = Math.abs(latitude - lastFetchCoords.lat);
      const lonDiff = Math.abs(longitude - lastFetchCoords.lon);
      // Within ~10km, reuse cache
      if (latDiff < 0.1 && lonDiff < 0.1) {
        return cachedWeather;
      }
    }
  }

  try {
    const params = new URLSearchParams({
      latitude: latitude.toFixed(4),
      longitude: longitude.toFixed(4),
      current: 'weather_code,temperature_2m,wind_speed_10m',
      timezone: 'auto',
    });

    const response = await fetch(`${OPEN_METEO_URL}?${params.toString()}`, {
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      console.warn('[WeatherService] HTTP error:', response.status);
      return cachedWeather; // Return stale if available
    }

    const data = await response.json();
    const current = data?.current;

    if (!current) {
      console.warn('[WeatherService] No current data in response');
      return cachedWeather;
    }

    const wmoCode = current.weather_code ?? 0;
    const weather: WeatherState = {
      condition: wmoToCondition(wmoCode),
      description: wmoToDescription(wmoCode),
      wmoCode,
      temperature: current.temperature_2m ?? 20,
      windSpeed: current.wind_speed_10m ?? 0,
      fetchedAt: now,
    };

    cachedWeather = weather;
    lastFetchCoords = { lat: latitude, lon: longitude };

    return weather;
  } catch (err) {
    console.warn('[WeatherService] Fetch failed:', err);
    return cachedWeather; // Graceful degradation
  }
}

/** Clear the weather cache (e.g., on app resume) */
export function clearWeatherCache() {
  cachedWeather = null;
  lastFetchCoords = null;
}
