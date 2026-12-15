/**
 * ============================================================================
 * 🌫️ MIST ANALYSIS SERVICE — Aetheric Vision
 * ============================================================================
 *
 * Uses Newell AI (vision) to analyse explorer photographs and describe
 * how the Aetheric Mists are reacting to the captured environment.
 * The output is lore-heavy, fitting the Frostpunk/scholarly aesthetic.
 */

import { analyzeImage } from '@fastshot/ai';

export interface MistAnalysisResult {
  headline: string;
  analysis: string;
  mistIntensity: 'trace' | 'moderate' | 'dense' | 'overwhelming';
  aethericReadings: string[];
}

/**
 * Generates an Aetheric Mist reading for a given environment photo URI.
 *
 * @param imageUri - Local file URI or remote URL of the photo
 * @returns Parsed MistAnalysisResult or null on error
 */
export async function performMistAnalysis(imageUri: string): Promise<MistAnalysisResult | null> {
  const prompt = `You are the Aetheric Spectroscope — an ancient brass instrument of mystical science that analyses how the Aetheric Mists permeate an environment. You speak in scholarly Victorian-fantasy language.

Examine this photograph and describe in vivid, lore-heavy prose how the Aetheric Mists are reacting to this specific environment.

Respond in this EXACT JSON format:
{
  "headline": "A dramatic 6-8 word headline for this reading",
  "analysis": "Two paragraphs (150-200 words total) describing how the Aetheric Mists are behaving in this environment. Reference visible elements like lighting, architecture, nature, atmosphere. Use terms like 'Aetheric resonance', 'Mist density', 'Oxford-dark vapours', 'Burnished Brass reflections', 'ley-line proximity'. Make it specific to what you actually see.",
  "mistIntensity": "one of: trace, moderate, dense, overwhelming",
  "aethericReadings": ["three", "short", "sensor-style readings like 'Resonance: 7.3 Aethers', 'Mist Density: Moderate', 'Ley Proximity: 2.1km'"]
}

Return ONLY valid JSON, no other text.`;

  try {
    const raw = await analyzeImage({ imageUrl: imageUri, prompt });
    if (!raw) return null;

    // Extract JSON from response (model may wrap it in markdown)
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.warn('[MistAnalysis] No JSON found in response:', raw.substring(0, 200));
      return buildFallbackResult(raw);
    }

    const parsed = JSON.parse(jsonMatch[0]) as MistAnalysisResult;
    return parsed;
  } catch (err) {
    console.warn('[MistAnalysis] Failed to perform analysis:', err);
    return null;
  }
}

/**
 * If the AI returns unstructured text instead of JSON, wrap it gracefully.
 */
function buildFallbackResult(rawText: string): MistAnalysisResult {
  return {
    headline: 'Aetheric Reading Incomplete',
    analysis: rawText.substring(0, 400),
    mistIntensity: 'moderate',
    aethericReadings: [
      'Resonance: Indeterminate',
      'Mist Density: Moderate',
      'Ley Proximity: Unknown',
    ],
  };
}

/**
 * Returns a display colour for the given mist intensity level.
 */
export function getMistIntensityColor(intensity: MistAnalysisResult['mistIntensity']): string {
  const map = {
    trace: '#6B8E23',
    moderate: '#2ECC71',
    dense: '#1ABC9C',
    overwhelming: '#8E44AD',
  };
  return map[intensity] ?? '#2ECC71';
}

/**
 * Returns a descriptive label for the intensity level.
 */
export function getMistIntensityLabel(intensity: MistAnalysisResult['mistIntensity']): string {
  const map = {
    trace: 'TRACE PRESENCE',
    moderate: 'MODERATE FLUX',
    dense: 'DENSE CONVERGENCE',
    overwhelming: 'OVERWHELMING SURGE',
  };
  return map[intensity] ?? 'UNKNOWN';
}
