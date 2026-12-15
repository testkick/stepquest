/**
 * ============================================================================
 * 📜 TACTICAL DEBRIEF SERVICE — AI-Generated Mission Journal Entry
 * ============================================================================
 *
 * Generates a thematic "Tactical Debrief" journal entry when the user
 * completes a quest. Uses @fastshot/ai text generation to create an
 * immersive, personalized narrative that replaces the generic "Quest
 * Complete!" celebration screen.
 *
 * The debrief is written in a military-explorer style, treating the
 * walk as a field reconnaissance mission with observations about the
 * terrain traversed, objectives secured, and intelligence gathered.
 */

import { generateText } from '@fastshot/ai';

export interface DebriefInput {
  /** Mission title (e.g., "The Hidden Courtyard") */
  title: string;
  /** Mission vibe: chill, discovery, workout */
  vibe: string;
  /** Steps taken during mission */
  stepsCompleted: number;
  /** Duration in minutes */
  durationMinutes: number;
  /** Distance estimate in km */
  distanceKm: number;
  /** POI name if available */
  poiName?: string;
  /** POI address if available */
  poiAddress?: string;
  /** How the mission was completed: 'proximity' or 'steps' */
  completionType?: string;
  /** Destination archetype (e.g., "Hidden Garden", "Local Café") */
  destinationArchetype?: string;
  /** Time of day for atmospheric context */
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
}

export interface TacticalDebrief {
  /** The main debrief narrative (2-4 sentences) */
  narrative: string;
  /** A short tactical callsign for the mission (e.g., "OP NIGHTWALKER") */
  operationName: string;
  /** One-line field assessment */
  assessment: string;
}

/**
 * Get time of day from current hour
 */
export function getTimeOfDay(): DebriefInput['timeOfDay'] {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

/**
 * Generate a tactical debrief using AI text generation.
 * Falls back to a pre-written debrief if AI is unavailable.
 */
export async function generateTacticalDebrief(input: DebriefInput): Promise<TacticalDebrief> {
  const prompt = buildDebriefPrompt(input);

  try {
    const response = await generateText({
      prompt,
      temperature: 0.8,
      maxTokens: 300,
    });

    if (!response) {
      return getFallbackDebrief(input);
    }

    // Parse the AI response
    try {
      // Strip markdown code blocks if present
      let cleanResponse = response.trim();
      if (cleanResponse.startsWith('```')) {
        cleanResponse = cleanResponse.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      }
      const parsed = JSON.parse(cleanResponse);
      return {
        narrative: parsed.narrative || getFallbackDebrief(input).narrative,
        operationName: parsed.operationName || generateOperationName(input),
        assessment: parsed.assessment || getFallbackDebrief(input).assessment,
      };
    } catch {
      // AI returned text but not valid JSON — use the raw text as narrative
      return {
        narrative: response.slice(0, 300),
        operationName: generateOperationName(input),
        assessment: `${input.stepsCompleted} paces logged. Objective secured.`,
      };
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null
        ? JSON.stringify(error)
        : String(error);
    console.warn('⚠️ Tactical debrief AI generation failed:', errorMessage);
    return getFallbackDebrief(input);
  }
}

// ============================================================================
// PROMPT BUILDING
// ============================================================================

function buildDebriefPrompt(input: DebriefInput): string {
  const destination = input.poiName || input.destinationArchetype || 'the objective';
  const vibeContext = {
    chill: 'a leisurely reconnaissance patrol through the neighborhood',
    discovery: 'a discovery mission into uncharted urban terrain',
    workout: 'a high-intensity forced march through the sector',
  }[input.vibe] || 'a field operation in the area';

  return `You are a field intelligence officer writing a mission debrief log. Write in a terse, evocative military-explorer style. Keep it concise. Respond ONLY with valid JSON, no markdown or code blocks.

Write a short tactical mission debrief for a walking quest that just completed.

MISSION DETAILS:
- Codename: "${input.title}"
- Type: ${vibeContext}
- Destination: ${destination}${input.poiAddress ? ` (${input.poiAddress})` : ''}
- Steps taken: ${input.stepsCompleted}
- Duration: ${input.durationMinutes} minutes
- Distance: ${input.distanceKm.toFixed(2)} km
- Completion: Arrived via ${input.completionType === 'proximity' ? 'direct approach to objective' : 'completing step quota'}
- Time: ${input.timeOfDay}

Respond with a JSON object with these fields:
{
  "operationName": "OP [TWO-WORD CODENAME IN CAPS]",
  "narrative": "[2-3 sentences in terse military-explorer style describing the operation, the terrain crossed, and the objective status. Make it atmospheric and reference the time of day. Max 200 chars.]",
  "assessment": "[One-line tactical assessment of the mission outcome. Max 80 chars.]"
}`;
}

// ============================================================================
// FALLBACKS
// ============================================================================

function generateOperationName(input: DebriefInput): string {
  const adjectives = ['SILENT', 'BRASS', 'GOLDEN', 'IRON', 'SHADOW', 'SWIFT', 'DEEP', 'FIELD'];
  const nouns = ['COMPASS', 'STRIDE', 'PATROL', 'BEACON', 'CIRCUIT', 'TRAVERSE', 'MARCH', 'RECON'];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  return `OP ${adj} ${noun}`;
}

function getFallbackDebrief(input: DebriefInput): TacticalDebrief {
  const destination = input.poiName || 'the objective';
  const timeDesc = {
    morning: 'dawn patrol',
    afternoon: 'midday sortie',
    evening: 'twilight operation',
    night: 'nocturnal recon',
  }[input.timeOfDay];

  const vibeNarrative = {
    chill: `${timeDesc} through the sector. Maintained steady pace across ${input.distanceKm.toFixed(1)} km of urban terrain. ${destination} secured without incident.`,
    discovery: `${timeDesc} into uncharted ground. Navigated ${input.distanceKm.toFixed(1)} km of mixed terrain to locate ${destination}. New intelligence gathered.`,
    workout: `High-tempo ${timeDesc}. Covered ${input.distanceKm.toFixed(1)} km in ${input.durationMinutes} minutes — ${input.stepsCompleted} paces logged. ${destination} reached at full stride.`,
  }[input.vibe] || `Completed ${timeDesc}. ${input.stepsCompleted} paces to ${destination}.`;

  return {
    operationName: generateOperationName(input),
    narrative: vibeNarrative,
    assessment: `Mission complete. ${input.stepsCompleted} paces. Objective secured.`,
  };
}
