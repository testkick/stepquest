/**
 * ============================================================================
 * 📖 EXPLORER'S JOURNAL SERVICE
 * ============================================================================
 *
 * Manages the Explorer's Journal — a persistent, cloud-backed log of
 * daily discoveries. Integrates with Supabase for storage and the
 * Aetheric Scribe (Newell AI) for AI-generated lore entries.
 */

import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { db } from '@/lib/db';
import { generateText } from '@fastshot/ai';
import AsyncStorage from '@react-native-async-storage/async-storage';

// ============================================================================
// TYPES
// ============================================================================

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

export interface JournalEntry {
  id: string;
  user_id: string;
  title: string;
  body_text: string;
  location_name: string | null;
  step_count: number;
  weather_condition: string | null;
  time_of_day: TimeOfDay | null;
  is_published: boolean;
  ai_generated: boolean;
  milestone_type: string | null;
  encouragement_count: number;
  created_at: string;
  updated_at: string;
  // Hydrated client-side
  has_my_encouragement?: boolean;
}

export interface CreateJournalEntryInput {
  title: string;
  body_text: string;
  location_name?: string;
  step_count?: number;
  weather_condition?: string;
  time_of_day?: TimeOfDay;
  is_published?: boolean;
  ai_generated?: boolean;
  milestone_type?: string;
}

export interface AethericScribeContext {
  locationName: string;
  stepCount: number;
  weatherCondition: string;
  timeOfDay: TimeOfDay;
  milestoneType: string;
  heroName?: string;
}

// ============================================================================
// LOCAL DRAFT STORAGE (offline-first)
// ============================================================================

const DRAFTS_KEY = '@stepquest/journal_drafts';

export async function saveDraftEntry(entry: CreateJournalEntryInput): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(DRAFTS_KEY);
    const drafts: CreateJournalEntryInput[] = raw ? JSON.parse(raw) : [];
    drafts.unshift(entry);
    // Keep only last 10 drafts
    await AsyncStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts.slice(0, 10)));
  } catch (err) {
    console.warn('[JournalService] Failed to save draft:', err);
  }
}

export async function getDraftEntries(): Promise<CreateJournalEntryInput[]> {
  try {
    const raw = await AsyncStorage.getItem(DRAFTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

// ============================================================================
// AETHERIC SCRIBE — AI-Generated Discovery Entries
// ============================================================================

/**
 * Determines the current time of day.
 */
export function getCurrentTimeOfDay(): TimeOfDay {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

/**
 * Generates a lore-heavy Discovery Entry via the Aetheric Scribe (Newell AI).
 * Called when the explorer reaches a milestone.
 */
export async function generateAethericScribeEntry(
  ctx: AethericScribeContext
): Promise<{ title: string; body: string } | null> {
  const timeDescriptions: Record<TimeOfDay, string> = {
    morning: 'the pale silver light of early morning',
    afternoon: 'the brass-gold blaze of midday',
    evening: 'the amber twilight of dusk',
    night: 'the deep indigo shroud of night',
  };

  const milestoneDescriptions: Record<string, string> = {
    steps_1000: 'crossing the first thousand-step threshold',
    steps_5000: 'surpassing five thousand steps',
    steps_10000: 'completing the sacred ten-thousand step pilgrimage',
    steps_milestone: 'reaching a significant step milestone',
    relic_discovered: 'uncovering an ancient relic',
    quest_completed: 'completing an expedition quest',
    daily_goal: 'fulfilling the day\'s expedition quota',
  };

  const timeDesc = timeDescriptions[ctx.timeOfDay];
  const milestoneDesc = milestoneDescriptions[ctx.milestoneType] ?? ctx.milestoneType;
  const weather = ctx.weatherCondition || 'shifting Aetheric conditions';
  const location = ctx.locationName || 'an unnamed district of the realm';

  const prompt = `You are the Aetheric Scribe, a mystical chronicler who records explorers' journeys in lore-heavy, poetic prose with a 'Frostpunk meets The Room' tone — industrial, scholarly, atmospheric.

Write a short journal entry (2–3 paragraphs, 150–200 words) for an explorer named "${ctx.heroName || 'the Explorer'}" who:
- Just achieved: ${milestoneDesc}
- Location: ${location}
- Steps taken today: ${ctx.stepCount.toLocaleString()}
- Weather / atmosphere: ${weather}
- Time of day: ${timeDesc}

Style requirements:
- Use archaic/Victorian scientific vocabulary blended with fantasy mysticism
- Reference "the Aetheric Mists," "Burnished Brass mechanisms," or "the Oxford-dark expanse"
- Treat walking as a heroic, metaphysical act
- End with a sense of momentum and anticipation for what lies ahead
- Write in second person ("You crossed the threshold...")

Also provide a short evocative title (5–8 words) for this entry on the first line, followed by a blank line, then the entry body.`;

  try {
    const result = await generateText({ prompt });
    if (!result) return null;

    const lines = result.trim().split('\n');
    const titleLine = lines[0].replace(/^["'*#]+|["'*#]+$/g, '').trim();
    const bodyLines = lines.slice(1).filter((l) => l.trim().length > 0);
    const body = bodyLines.join('\n\n').trim();

    return {
      title: titleLine || `${ctx.milestoneType} at ${location}`,
      body: body || result,
    };
  } catch (err) {
    console.warn('[AethericScribe] Failed to generate entry:', err);
    return null;
  }
}

// ============================================================================
// SUPABASE CRUD
// ============================================================================

/**
 * Create a new journal entry for the authenticated user.
 */
export async function createJournalEntry(
  input: CreateJournalEntryInput
): Promise<JournalEntry | null> {
  if (!isSupabaseConfigured) {
    console.warn('[JournalService] Supabase not configured — saving draft locally.');
    await saveDraftEntry(input);
    return null;
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    await saveDraftEntry(input);
    return null;
  }

  const { data, error } = await db
    .from('explorer_journal_entries')
    .insert({
      user_id: user.id,
      title: input.title,
      body_text: input.body_text,
      location_name: input.location_name ?? null,
      step_count: input.step_count ?? 0,
      weather_condition: input.weather_condition ?? null,
      time_of_day: input.time_of_day ?? null,
      is_published: input.is_published ?? false,
      ai_generated: input.ai_generated ?? false,
      milestone_type: input.milestone_type ?? null,
    })
    .select()
    .single();

  if (error) {
    console.error('[JournalService] Failed to create entry:', error.message);
    return null;
  }

  return data as JournalEntry;
}

/**
 * Fetch the authenticated user's own journal entries (published + unpublished).
 */
export async function getMyJournalEntries(limit = 20): Promise<JournalEntry[]> {
  if (!isSupabaseConfigured) return [];

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await db
    .from('explorer_journal_entries')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('[JournalService] Failed to fetch own entries:', error.message);
    return [];
  }

  return (data ?? []) as JournalEntry[];
}

/**
 * Fetch the global Discovery Stream — published entries from all explorers.
 */
export async function getDiscoveryStream(limit = 30): Promise<JournalEntry[]> {
  if (!isSupabaseConfigured) return [];

  const { data: { user } } = await supabase.auth.getUser();

  const { data, error } = await db
    .from('explorer_journal_entries')
    .select('*')
    .eq('is_published', true)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('[JournalService] Failed to fetch discovery stream:', error.message);
    return [];
  }

  const entries = (data ?? []) as JournalEntry[];

  // Hydrate with user's encouragement status
  if (user && entries.length > 0) {
    const entryIds = entries.map((e) => e.id);
    const { data: seals } = await db
      .from('journal_encouragements')
      .select('journal_entry_id')
      .eq('from_user_id', user.id)
      .in('journal_entry_id', entryIds);

    const sealedIds = new Set((seals ?? []).map((s: { journal_entry_id: string }) => s.journal_entry_id));
    return entries.map((e) => ({ ...e, has_my_encouragement: sealedIds.has(e.id) }));
  }

  return entries;
}

/**
 * Publish an entry to the Discovery Stream.
 */
export async function publishEntry(entryId: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;

  const { error } = await db
    .from('explorer_journal_entries')
    .update({ is_published: true })
    .eq('id', entryId);

  if (error) {
    console.error('[JournalService] Failed to publish entry:', error.message);
    return false;
  }
  return true;
}

/**
 * Add an Encouragement Seal to another explorer's entry.
 */
export async function addEncouragementSeal(
  entryId: string,
  sealType: string = 'standard'
): Promise<boolean> {
  if (!isSupabaseConfigured) return false;

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;

  const { error } = await db
    .from('journal_encouragements')
    .insert({
      journal_entry_id: entryId,
      from_user_id: user.id,
      seal_type: sealType,
    });

  if (error) {
    // Unique constraint violation = already encouraged
    if (error.code === '23505') return false;
    console.error('[JournalService] Failed to add encouragement:', error.message);
    return false;
  }
  return true;
}

/**
 * Remove an Encouragement Seal from an entry.
 */
export async function removeEncouragementSeal(entryId: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;

  const { error } = await db
    .from('journal_encouragements')
    .delete()
    .eq('journal_entry_id', entryId)
    .eq('from_user_id', user.id);

  if (error) {
    console.error('[JournalService] Failed to remove encouragement:', error.message);
    return false;
  }
  return true;
}

/**
 * Delete a journal entry (author only).
 */
export async function deleteJournalEntry(entryId: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;

  const { error } = await db
    .from('explorer_journal_entries')
    .delete()
    .eq('id', entryId);

  if (error) {
    console.error('[JournalService] Failed to delete entry:', error.message);
    return false;
  }
  return true;
}
