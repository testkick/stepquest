-- Phase 16: Player Progression System
-- Creates tables for player profiles, XP tracking, and quest history

-- ============================================
-- PLAYER PROFILES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS player_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 100),
  current_xp INTEGER NOT NULL DEFAULT 0,
  total_xp INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Cosmetic
  avatar_url TEXT,
  title TEXT,

  -- Cumulative statistics
  total_distance DOUBLE PRECISION NOT NULL DEFAULT 0, -- in meters
  total_steps BIGINT NOT NULL DEFAULT 0,
  quests_completed INTEGER NOT NULL DEFAULT 0,
  current_streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  total_play_time INTEGER NOT NULL DEFAULT 0, -- in minutes
  places_discovered INTEGER NOT NULL DEFAULT 0,

  -- Quest type breakdown
  chill_quests_completed INTEGER NOT NULL DEFAULT 0,
  discovery_quests_completed INTEGER NOT NULL DEFAULT 0,
  workout_quests_completed INTEGER NOT NULL DEFAULT 0,

  CONSTRAINT username_length CHECK (char_length(username) >= 3 AND char_length(username) <= 50)
);

-- Enable Row Level Security
ALTER TABLE player_profiles ENABLE ROW LEVEL SECURITY;

-- Users can read their own profile
CREATE POLICY "Users can view own profile"
  ON player_profiles
  FOR SELECT
  USING (auth.uid() = id);

-- Users can insert their own profile
CREATE POLICY "Users can create own profile"
  ON player_profiles
  FOR INSERT
  WITH CHECK (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "Users can update own profile"
  ON player_profiles
  FOR UPDATE
  USING (auth.uid() = id);

-- Index for fast lookups
CREATE INDEX idx_player_profiles_last_active ON player_profiles(last_active_at DESC);
CREATE INDEX idx_player_profiles_level ON player_profiles(level DESC);

-- ============================================
-- QUEST HISTORY TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS quest_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES player_profiles(id) ON DELETE CASCADE,
  quest_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  vibe TEXT NOT NULL CHECK (vibe IN ('chill', 'discovery', 'workout')),

  -- Performance data
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  duration_minutes INTEGER NOT NULL,
  distance DOUBLE PRECISION NOT NULL, -- in meters
  steps INTEGER NOT NULL,

  -- Rewards
  xp_earned INTEGER NOT NULL,
  level_before INTEGER NOT NULL,
  level_after INTEGER NOT NULL,

  -- Route data (stored as GeoJSON LineString)
  route_geojson JSONB NOT NULL,
  start_location JSONB NOT NULL, -- {lat: number, lng: number}
  end_location JSONB NOT NULL,

  -- Discoveries
  place_discovered TEXT,
  place_rating DOUBLE PRECISION,
  is_new_discovery BOOLEAN NOT NULL DEFAULT false,

  -- AI narratives
  mission_briefing TEXT,
  completion_story TEXT,

  CONSTRAINT valid_duration CHECK (duration_minutes > 0),
  CONSTRAINT valid_distance CHECK (distance >= 0),
  CONSTRAINT valid_steps CHECK (steps >= 0),
  CONSTRAINT valid_xp CHECK (xp_earned >= 0)
);

-- Enable Row Level Security
ALTER TABLE quest_history ENABLE ROW LEVEL SECURITY;

-- Users can read their own quest history
CREATE POLICY "Users can view own quest history"
  ON quest_history
  FOR SELECT
  USING (auth.uid() = user_id);

-- Users can insert their own quest records
CREATE POLICY "Users can create own quest records"
  ON quest_history
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Indexes for fast queries
CREATE INDEX idx_quest_history_user_completed ON quest_history(user_id, completed_at DESC);
CREATE INDEX idx_quest_history_user_vibe ON quest_history(user_id, vibe);
CREATE INDEX idx_quest_history_completed_at ON quest_history(completed_at DESC);

-- ============================================
-- DAILY ACTIVITY TRACKING
-- ============================================
CREATE TABLE IF NOT EXISTS daily_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES player_profiles(id) ON DELETE CASCADE,
  activity_date DATE NOT NULL,
  quests_completed INTEGER NOT NULL DEFAULT 0,
  steps INTEGER NOT NULL DEFAULT 0,
  distance DOUBLE PRECISION NOT NULL DEFAULT 0,
  xp_earned INTEGER NOT NULL DEFAULT 0,

  UNIQUE(user_id, activity_date)
);

-- Enable Row Level Security
ALTER TABLE daily_activity ENABLE ROW LEVEL SECURITY;

-- Users can read their own daily activity
CREATE POLICY "Users can view own daily activity"
  ON daily_activity
  FOR SELECT
  USING (auth.uid() = user_id);

-- Users can insert their own daily activity
CREATE POLICY "Users can insert own daily activity"
  ON daily_activity
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Users can update their own daily activity
CREATE POLICY "Users can update own daily activity"
  ON daily_activity
  FOR UPDATE
  USING (auth.uid() = user_id);

-- Index for streak calculations
CREATE INDEX idx_daily_activity_user_date ON daily_activity(user_id, activity_date DESC);

-- ============================================
-- HELPER FUNCTIONS
-- ============================================

-- Function to update player stats after quest completion
CREATE OR REPLACE FUNCTION update_player_stats_after_quest()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE player_profiles
  SET
    total_xp = total_xp + NEW.xp_earned,
    level = NEW.level_after,
    quests_completed = quests_completed + 1,
    total_distance = total_distance + NEW.distance,
    total_steps = total_steps + NEW.steps,
    total_play_time = total_play_time + NEW.duration_minutes,
    places_discovered = places_discovered + CASE WHEN NEW.is_new_discovery THEN 1 ELSE 0 END,
    chill_quests_completed = chill_quests_completed + CASE WHEN NEW.vibe = 'chill' THEN 1 ELSE 0 END,
    discovery_quests_completed = discovery_quests_completed + CASE WHEN NEW.vibe = 'discovery' THEN 1 ELSE 0 END,
    workout_quests_completed = workout_quests_completed + CASE WHEN NEW.vibe = 'workout' THEN 1 ELSE 0 END,
    last_active_at = NOW()
  WHERE id = NEW.user_id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to automatically update player stats
CREATE TRIGGER trg_update_player_stats
  AFTER INSERT ON quest_history
  FOR EACH ROW
  EXECUTE FUNCTION update_player_stats_after_quest();

-- Function to upsert daily activity
CREATE OR REPLACE FUNCTION upsert_daily_activity(
  p_user_id UUID,
  p_date DATE,
  p_quests INTEGER,
  p_steps INTEGER,
  p_distance DOUBLE PRECISION,
  p_xp INTEGER
)
RETURNS void AS $$
BEGIN
  INSERT INTO daily_activity (user_id, activity_date, quests_completed, steps, distance, xp_earned)
  VALUES (p_user_id, p_date, p_quests, p_steps, p_distance, p_xp)
  ON CONFLICT (user_id, activity_date)
  DO UPDATE SET
    quests_completed = daily_activity.quests_completed + p_quests,
    steps = daily_activity.steps + p_steps,
    distance = daily_activity.distance + p_distance,
    xp_earned = daily_activity.xp_earned + p_xp;
END;
$$ LANGUAGE plpgsql;

-- Function to calculate streak
CREATE OR REPLACE FUNCTION calculate_streak(p_user_id UUID)
RETURNS INTEGER AS $$
DECLARE
  current_streak INTEGER := 0;
  check_date DATE := CURRENT_DATE;
BEGIN
  -- Check consecutive days starting from today
  LOOP
    IF EXISTS (
      SELECT 1 FROM daily_activity
      WHERE user_id = p_user_id AND activity_date = check_date
    ) THEN
      current_streak := current_streak + 1;
      check_date := check_date - INTERVAL '1 day';
    ELSE
      EXIT;
    END IF;
  END LOOP;

  RETURN current_streak;
END;
$$ LANGUAGE plpgsql;

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_quest_history_route ON quest_history USING GIN (route_geojson);

COMMENT ON TABLE player_profiles IS 'User profiles with RPG-style progression tracking';
COMMENT ON TABLE quest_history IS 'Complete history of completed quests with routes and rewards';
COMMENT ON TABLE daily_activity IS 'Daily activity tracking for streak calculations';
