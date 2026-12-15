/**
 * ============================================================================
 * 📡 STABILIZATION REPORT SERVICE — AI-Generated Atmospheric Interference Logs
 * ============================================================================
 *
 * Uses the @fastshot/ai package (Newell AI) to generate atmospheric interference
 * narratives when the Inertial Dampening system detects and corrects for:
 * - GPS jitter events (trajectory deviations scrubbed)
 * - Network hand-off anchoring (Wi-Fi ↔ cellular transitions)
 * - Stability gate activations (speed-based camera adjustments)
 *
 * These reports are logged to the operative's field journal as
 * "Atmospheric Interference" entries, maintaining the spy-operative aesthetic.
 *
 * Rate limited: Max 3 reports per session, 90-second cooldown between reports.
 */

import { generateText } from '@fastshot/ai';
import type { DampeningReport } from '@/utils/inertialDampening';

// ============================================================================
// CONFIGURATION
// ============================================================================

/** Maximum stabilization reports per session */
const MAX_REPORTS_PER_SESSION = 3;

/** Minimum time between report generation (ms) */
const REPORT_COOLDOWN_MS = 90_000; // 90 seconds

// ============================================================================
// SESSION STATE
// ============================================================================

let reportCount = 0;
let lastReportTime = 0;

/**
 * Reset session counters (call when starting a new mission).
 */
export function resetStabilizationSession(): void {
  reportCount = 0;
  lastReportTime = 0;
}

// ============================================================================
// FALLBACK NARRATIVES
// ============================================================================

const JITTER_FALLBACKS = [
  'Atmospheric disturbance detected — the field device compensated for electromagnetic interference. Position integrity maintained.',
  'The brass instruments flickered as ionospheric scatter disrupted the satellite link. The dampening system absorbed the tremor.',
  'A burst of multi-path interference rippled through the tracking array. The inertial dampener held the operative\'s position steady.',
  'Tropospheric ducting caused a momentary deviation. The stabilization gyroscope corrected within three rotations.',
  'The vacuum tubes hummed louder as geomagnetic noise spiked. Inertial systems compensated automatically.',
];

const ANCHOR_FALLBACKS = [
  'Network transition detected — position anchored to last verified coordinates. The operative continued through the dead zone.',
  'The field device switched relay channels. Position locked to high-confidence waypoint until stable signal was reacquired.',
  'Cellular handoff triggered the anchor protocol. The brass compass held true while the tubes recalibrated.',
  'A relay tower transition caused the dampening system to engage position lock. Signal recovery confirmed after three pings.',
];

const GATE_FALLBACKS = [
  'Speed change detected — the cartographic lens adjusted altitude for optimal reconnaissance coverage.',
  'The operative\'s pace shifted. The stability gates held the tactical view until the new rhythm was confirmed.',
  'Movement pattern change logged. The dampening system maintained camera discipline through the transition.',
];

// ============================================================================
// REPORT GENERATION
// ============================================================================

/**
 * Generate a stabilization report narrative using Newell AI.
 * Returns a brief (1-2 sentence) atmospheric narrative, or null if rate limited.
 *
 * @param reports Array of dampening reports to summarize
 * @returns Narrative string or null
 */
export async function generateStabilizationReport(
  reports: DampeningReport[]
): Promise<string | null> {
  // Rate limiting
  const now = Date.now();
  if (reportCount >= MAX_REPORTS_PER_SESSION) return null;
  if (now - lastReportTime < REPORT_COOLDOWN_MS) return null;
  if (reports.length === 0) return null;

  reportCount++;
  lastReportTime = now;

  // Determine primary event type
  const primaryReport = reports[reports.length - 1];

  try {
    const prompt = buildStabilizationPrompt(primaryReport, reports.length);

    const result = await generateText({
      prompt,
      maxTokens: 100,
      temperature: 0.85,
    });

    if (result && typeof result === 'string' && result.trim().length > 0) {
      return result.trim();
    }

    return getFallbackNarrative(primaryReport.type);
  } catch (error) {
    if (__DEV__) {
      console.warn('⚙️ Stabilization report AI failed, using fallback:', error);
    }
    return getFallbackNarrative(primaryReport.type);
  }
}

/**
 * Get a synchronous fallback narrative.
 */
export function getFallbackNarrative(type: DampeningReport['type']): string {
  switch (type) {
    case 'jitter_scrubbed':
    case 'trajectory_corrected':
      return JITTER_FALLBACKS[Math.floor(Math.random() * JITTER_FALLBACKS.length)];
    case 'anchor_engaged':
    case 'anchor_released':
      return ANCHOR_FALLBACKS[Math.floor(Math.random() * ANCHOR_FALLBACKS.length)];
    case 'stability_gate_triggered':
      return GATE_FALLBACKS[Math.floor(Math.random() * GATE_FALLBACKS.length)];
    default:
      return JITTER_FALLBACKS[0];
  }
}

// ============================================================================
// PROMPT BUILDING
// ============================================================================

function buildStabilizationPrompt(
  report: DampeningReport,
  totalEvents: number
): string {
  const timeOfDay = getTimeOfDay();
  const eventCount = totalEvents > 1 ? `${totalEvents} events in quick succession` : 'a single event';

  const eventDescriptions: Record<string, string> = {
    jitter_scrubbed: 'GPS trajectory jitter was detected and smoothed by the inertial dampening system',
    trajectory_corrected: 'a confirmed heading change was processed after multi-ping verification',
    anchor_engaged: 'the position was anchored during a network relay transition (Wi-Fi to cellular)',
    anchor_released: 'the position anchor was released after stable signal was confirmed',
    stability_gate_triggered: 'the camera stabilization gates adjusted for a change in operative movement speed',
  };

  const eventDesc = eventDescriptions[report.type] || 'atmospheric interference was detected and compensated';

  return `You are the field journal narrator for an elite urban operative's brass-and-vacuum-tube reconnaissance device. Write a single atmospheric sentence (under 35 words) describing how ${eventDesc} during a ${timeOfDay} reconnaissance mission. ${totalEvents > 1 ? `Note: ${eventCount}.` : ''} Use imagery of brass gears, vacuum tubes, inertial gyroscopes, or electromagnetic interference. Second person ("You" or "The operative"). No emoji. Maintain a tone of calm professionalism.`;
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
