/**
 * ============================================================================
 * 📡 SIGNAL NARRATIVE SERVICE – AI-Generated Signal Interruption Stories
 * ============================================================================
 *
 * Uses the @fastshot/ai package (Newell AI) to generate brief atmospheric
 * narratives when GPS signal is lost and recovered. These are logged to
 * the operative's field journal as "Signal Interruption" entries.
 *
 * Falls back to handcrafted templates when AI is unavailable.
 */

import { generateText } from '@fastshot/ai';
import type { SignalEvent } from '@/utils/networkTransitionHandler';

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Maximum narratives per session to prevent API spam */
const MAX_NARRATIVES_PER_SESSION = 5;

/** Minimum time between narrative generation (ms) */
const NARRATIVE_COOLDOWN = 60_000; // 1 minute

// ============================================================================
// STATE
// ============================================================================

let narrativeCount = 0;
let lastNarrativeTime = 0;

/**
 * Reset session counters (call when starting a new mission).
 */
export function resetNarrativeSession(): void {
  narrativeCount = 0;
  lastNarrativeTime = 0;
}

// ============================================================================
// FALLBACK NARRATIVES
// ============================================================================

const SIGNAL_LOST_FALLBACKS = [
  'The field device flickered — satellite connection severed. You pressed on through the electromagnetic shadow, trusting your instincts.',
  'A moment of static. The vacuum tubes dimmed as the signal was swallowed by the urban canyon. The operative continued undeterred.',
  'Connection interrupted. The brass instruments went dark for a breath, then silence. You navigated by memory alone.',
  'The satellite link fractured without warning. In the dead zone, only your footsteps marked the trail.',
  'Signal lost to interference. The field device hummed quietly, waiting to reconnect with the constellation overhead.',
];

const SIGNAL_RECOVERED_FALLBACKS = [
  'The tubes warmed back to life — green light confirmed. Position reacquired. The trail continues.',
  'Connection restored. The device locked onto three satellites simultaneously, plotting your trajectory with renewed precision.',
  'Signal recovered after traversing the interference zone. All instruments reading nominal.',
  'The familiar green glow returned to the vacuum tube. Position confirmed — you hadn\'t strayed far.',
  'Reacquisition complete. The brief interruption was noted in the field log. Mission continues.',
];

// ============================================================================
// NARRATIVE GENERATION
// ============================================================================

/**
 * Generate a signal interruption narrative using AI.
 * Returns a brief (1-2 sentence) atmospheric narrative.
 *
 * @param event The signal event that triggered the narrative
 * @returns A narrative string, or null if cooldown/limit prevents generation
 */
export async function generateSignalNarrative(
  event: SignalEvent
): Promise<string | null> {
  // Rate limiting
  const now = Date.now();
  if (narrativeCount >= MAX_NARRATIVES_PER_SESSION) {
    return null;
  }
  if (now - lastNarrativeTime < NARRATIVE_COOLDOWN) {
    return null;
  }

  narrativeCount++;
  lastNarrativeTime = now;

  try {
    const prompt = buildSignalNarrativePrompt(event);

    const result = await generateText({
      prompt,
      maxTokens: 80,
      temperature: 0.9,
    });

    if (result && typeof result === 'string' && result.trim().length > 0) {
      return result.trim();
    }

    // AI returned empty — use fallback
    return getFallbackNarrative(event.type);
  } catch (error) {
    if (__DEV__) {
      console.warn('📡 Signal narrative AI failed, using fallback:', error);
    }
    return getFallbackNarrative(event.type);
  }
}

/**
 * Get a synchronous fallback narrative (for when AI is unavailable).
 */
export function getFallbackNarrative(
  type: 'signal_lost' | 'signal_recovered' | 'network_transition'
): string {
  if (type === 'signal_lost' || type === 'network_transition') {
    return SIGNAL_LOST_FALLBACKS[
      Math.floor(Math.random() * SIGNAL_LOST_FALLBACKS.length)
    ];
  }

  return SIGNAL_RECOVERED_FALLBACKS[
    Math.floor(Math.random() * SIGNAL_RECOVERED_FALLBACKS.length)
  ];
}

// ============================================================================
// PROMPT BUILDING
// ============================================================================

function buildSignalNarrativePrompt(event: SignalEvent): string {
  const timeOfDay = getTimeOfDay();
  const durationStr = event.duration
    ? `${Math.round(event.duration / 1000)} seconds`
    : 'a brief moment';

  if (event.type === 'signal_lost' || event.type === 'network_transition') {
    return `You are the field journal narrator for an elite urban operative's reconnaissance device. Write a single atmospheric sentence (under 30 words) describing a GPS signal interruption during a ${timeOfDay} walking mission. Use imagery of vacuum tubes dimming, brass instruments going dark, or satellite connections severing. Second person ("You" or "The operative"). No emoji.`;
  }

  return `You are the field journal narrator for an elite urban operative's reconnaissance device. Write a single atmospheric sentence (under 30 words) describing GPS signal recovery after ${durationStr} of silence during a ${timeOfDay} walking mission. The vacuum tubes glow green again. Mention the trail continues. Second person. No emoji.`;
}

function getTimeOfDay(): string {
  const hour = new Date().getHours();
  if (hour < 6) return 'pre-dawn';
  if (hour < 10) return 'morning';
  if (hour < 14) return 'midday';
  if (hour < 18) return 'afternoon';
  if (hour < 20) return 'evening';
  return 'night';
}
