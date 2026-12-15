/**
 * Narrative Service
 * AI-driven mission briefings and completion stories using Newell AI
 *
 * Features:
 * - Automatic retry logic for transient errors (503, 429, network failures)
 * - Exponential backoff for rate limiting
 * - Graceful degradation to fallback content
 * - User-friendly error messages
 */

import { ENV_CONFIG } from '@/utils/envConfig';

const getNewellApiUrl = () => ENV_CONFIG.NEWELL_API_URL || 'https://newell.fastshot.ai';
const getProjectId = () => ENV_CONFIG.PROJECT_ID || '';

// Retry configuration
const MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY = 1000; // 1 second
const RETRY_BACKOFF_MULTIPLIER = 2;

// Transient error codes that should trigger retry
const RETRYABLE_STATUS_CODES = [408, 429, 500, 502, 503, 504];

/**
 * Sleep utility for retry delays
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Fetch with retry logic for transient errors
 */
async function fetchWithRetry(
  url: string,
  options: RequestInit,
  retryCount = 0
): Promise<Response> {
  try {
    const response = await fetch(url, options);

    // If successful or non-retryable error, return immediately
    if (response.ok || !RETRYABLE_STATUS_CODES.includes(response.status)) {
      return response;
    }

    // Check if we should retry
    if (retryCount >= MAX_RETRIES) {
      console.warn(`⚠️ Max retries (${MAX_RETRIES}) exceeded for ${url}`);
      return response;
    }

    // Calculate retry delay with exponential backoff
    const delay = INITIAL_RETRY_DELAY * Math.pow(RETRY_BACKOFF_MULTIPLIER, retryCount);

    // Add jitter to prevent thundering herd
    const jitter = Math.random() * 500;
    const totalDelay = delay + jitter;

    console.log(
      `🔄 Retrying request (${retryCount + 1}/${MAX_RETRIES}) after ${Math.round(totalDelay)}ms - Status: ${response.status}`
    );

    await sleep(totalDelay);
    return fetchWithRetry(url, options, retryCount + 1);
  } catch (error) {
    // Network errors (no internet, timeout, etc.)
    if (retryCount >= MAX_RETRIES) {
      console.error(`❌ Network error after ${MAX_RETRIES} retries:`, error);
      throw error;
    }

    const delay = INITIAL_RETRY_DELAY * Math.pow(RETRY_BACKOFF_MULTIPLIER, retryCount);
    const jitter = Math.random() * 500;
    const totalDelay = delay + jitter;

    console.log(
      `🔄 Retrying after network error (${retryCount + 1}/${MAX_RETRIES}) in ${Math.round(totalDelay)}ms`
    );

    await sleep(totalDelay);
    return fetchWithRetry(url, options, retryCount + 1);
  }
}

/**
 * Generate mission briefing using AI
 * Creates narrative context based on location, time, and quest type
 *
 * Includes automatic retry logic for service unavailability
 */
export async function generateMissionBriefing(
  questTitle: string,
  questDescription: string,
  vibe: 'chill' | 'discovery' | 'workout',
  locationName?: string,
  timeOfDay?: string
): Promise<string> {
  try {
    const prompt = buildMissionBriefingPrompt(
      questTitle,
      questDescription,
      vibe,
      locationName,
      timeOfDay
    );

    const response = await fetchWithRetry(
      `${getNewellApiUrl()}/v1/text/generate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Project-ID': getProjectId(),
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          prompt,
          max_tokens: 200,
          temperature: 0.9,
        }),
      }
    );

    if (!response.ok) {
      // Provide specific error messages for different failure types
      if (response.status === 503) {
        console.warn('⚠️ AI service temporarily unavailable (503) - using fallback');
      } else if (response.status === 429) {
        console.warn('⚠️ Rate limit exceeded (429) - using fallback');
      } else {
        console.error(`❌ AI API error: ${response.status}`);
      }
      return getFallbackMissionBriefing(vibe);
    }

    const data = await response.json();
    return data.text || 'Mission briefing unavailable.';
  } catch (error) {
    console.error('❌ Failed to generate mission briefing:', error);
    // Network errors or other failures - gracefully degrade
    return getFallbackMissionBriefing(vibe);
  }
}

/**
 * Generate quest completion story using AI
 *
 * Includes automatic retry logic for service unavailability
 */
export async function generateCompletionStory(
  questTitle: string,
  distanceKm: number,
  durationMinutes: number,
  placesVisited: string[],
  vibe: 'chill' | 'discovery' | 'workout'
): Promise<string> {
  try {
    const prompt = buildCompletionStoryPrompt(
      questTitle,
      distanceKm,
      durationMinutes,
      placesVisited,
      vibe
    );

    const response = await fetchWithRetry(
      `${getNewellApiUrl()}/v1/text/generate`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Project-ID': getProjectId(),
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          prompt,
          max_tokens: 300,
          temperature: 0.8,
        }),
      }
    );

    if (!response.ok) {
      // Provide specific error messages for different failure types
      if (response.status === 503) {
        console.warn('⚠️ AI service temporarily unavailable (503) - using fallback');
      } else if (response.status === 429) {
        console.warn('⚠️ Rate limit exceeded (429) - using fallback');
      } else {
        console.error(`❌ AI API error: ${response.status}`);
      }
      return getFallbackCompletionStory(vibe);
    }

    const data = await response.json();
    return data.text || 'Well done, adventurer!';
  } catch (error) {
    console.error('❌ Failed to generate completion story:', error);
    // Network errors or other failures - gracefully degrade
    return getFallbackCompletionStory(vibe);
  }
}

/**
 * Build mission briefing prompt
 */
function buildMissionBriefingPrompt(
  questTitle: string,
  questDescription: string,
  vibe: string,
  locationName?: string,
  timeOfDay?: string
): string {
  const vibeContext = {
    chill: 'relaxed, mindful, and peaceful',
    discovery: 'mysterious, exploratory, and intriguing',
    workout: 'energetic, challenging, and motivating',
  }[vibe];

  const location = locationName || 'your current location';
  const time = timeOfDay || 'this time';

  return `You are a mission briefing officer for an urban fitness RPG game. Create a SHORT (2-3 sentences), immersive mission briefing for this quest:

Title: ${questTitle}
Description: ${questDescription}
Vibe: ${vibeContext}
Location: ${location}
Time: ${time}

Write in second person ("You are..."). Make it feel like a spy mission or data drop. Keep it under 50 words. Be dramatic and engaging.`;
}

/**
 * Build completion story prompt
 */
function buildCompletionStoryPrompt(
  questTitle: string,
  distanceKm: number,
  durationMinutes: number,
  placesVisited: string[],
  vibe: string
): string {
  const vibeContext = {
    chill: 'peaceful and reflective',
    discovery: 'adventurous and exciting',
    workout: 'triumphant and energetic',
  }[vibe];

  const places = placesVisited.length > 0
    ? `You passed through: ${placesVisited.join(', ')}.`
    : '';

  return `You are a storyteller for an urban fitness RPG. Create a SHORT (2-3 sentences) completion story for this quest:

Title: ${questTitle}
Distance: ${distanceKm.toFixed(1)} km
Duration: ${durationMinutes} minutes
${places}
Vibe: ${vibeContext}

Write in second person ("You have..."). Celebrate the achievement. Keep it under 50 words. Be inspiring.`;
}

/**
 * Fallback mission briefings if AI fails
 */
function getFallbackMissionBriefing(vibe: string): string {
  const fallbacks = {
    chill: "You've been selected for a peaceful reconnaissance mission. Take your time, observe the urban landscape, and return with valuable insights. The city awaits your gentle footsteps.",
    discovery: "Intel suggests something remarkable lies ahead. Your mission: navigate to the marked location and uncover what's hidden in plain sight. Stay alert—discovery favors the curious.",
    workout: "Command needs you at peak performance. Your mission: push your limits and cover ground with maximum efficiency. Show us what you're made of, soldier.",
  };

  return fallbacks[vibe as keyof typeof fallbacks] || fallbacks.discovery;
}

/**
 * Fallback completion stories if AI fails
 */
function getFallbackCompletionStory(vibe: string): string {
  const fallbacks = {
    chill: "You've returned from your journey with a clearer mind and renewed spirit. The urban landscape has shared its secrets with you today.",
    discovery: "Mission accomplished! You've uncovered new territory and proven your worth as an explorer. Your legend grows with each step.",
    workout: "Outstanding performance! You've pushed your limits and emerged stronger. Your determination is an inspiration to all urban warriors.",
  };

  return fallbacks[vibe as keyof typeof fallbacks] || fallbacks.discovery;
}

/**
 * Get time of day description
 */
export function getTimeOfDay(): string {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}
