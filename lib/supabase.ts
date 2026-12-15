/**
 * Compatibility shim.
 *
 * Supabase has been removed: data lives on the StepQuest API (Railway) and
 * login is handled by Clerk. Existing `supabase.auth.getUser()` /
 * `getSession()` / `signOut()` calls resolve against Clerk via authClient.
 * New code should import from '@/lib/authClient' and '@/lib/db' directly.
 */

import { authClient, isAuthConfigured } from '@/lib/authClient';

/** Kept for existing imports: true when the auth provider is configured. */
export const isSupabaseConfigured = isAuthConfigured;

export const supabase = {
  auth: authClient,
};

// Row types (unchanged; used by services/storage.ts)
export interface ProfileRow {
  id: string;
  total_steps: number;
  total_missions: number;
  total_distance_km: number;
  updated_at: string;
  device_id: string | null;
  last_ip_address: string | null;
}

export interface RouteCoordinateRow {
  latitude: number;
  longitude: number;
  timestamp: number;
}

export interface MissionRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  vibe: string;
  step_target: number;
  steps_completed: number;
  reward_text: string | null;
  started_at: string | null; // When mission was accepted
  completed_at: string; // When mission was completed
  duration_minutes: number;
  created_at: string;
  route_coordinates: RouteCoordinateRow[] | null;
  device_id: string | null; // Anonymous device ID for journey analytics

  // High-Quality Discovery Engine fields
  // POI data from Google Places
  poi_name: string | null;
  poi_address: string | null;
  poi_rating: number | null;
  poi_review_count: number | null;
  poi_is_open_now: boolean | null;
  poi_place_id: string | null;
  poi_latitude: number | null;
  poi_longitude: number | null;

  // AI narrative data
  destination_type: string | null;
  destination_archetype: string | null;
  destination_narrative: string | null;

  // Completion metrics
  completion_type: 'steps' | 'proximity' | null;
  environment_type: string | null;

  // Tracking attribution
  idfa: string | null;
}
