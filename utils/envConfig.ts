/**
 * Environment Configuration Utility
 *
 * PRODUCTION BUILD FIX: In EAS builds, process.env is statically replaced at build time
 * and may not be accessible at runtime. This utility provides runtime-safe access
 * to environment variables using expo-constants as a fallback.
 *
 * Usage:
 *   import { getEnvVar } from '@/utils/envConfig';
 *   const supabaseUrl = getEnvVar('EXPO_PUBLIC_API_URL');
 */

import Constants from 'expo-constants';

// Cache for environment variables to avoid repeated lookups
const envCache: Record<string, string | undefined> = {};

/**
 * Get an environment variable with runtime safety for production builds
 *
 * Priority order:
 * 1. process.env (dev server, Expo Go)
 * 2. Constants.expoConfig.extra (EAS builds)
 * 3. Constants.manifest2.extra (SDK 48+)
 * 4. Constants.manifest.extra (legacy)
 *
 * @param key Environment variable name (e.g., 'EXPO_PUBLIC_API_URL')
 * @returns The environment variable value or undefined
 */
export function getEnvVar(key: string): string | undefined {
  // Return cached value if available (but only if we've checked before)
  if (key in envCache) {
    return envCache[key];
  }

  let value: string | undefined;
  let source = 'none';

  try {
    // Strategy 1: Try process.env via static map (Metro only inlines literal access)
    // process.env[key] (dynamic bracket) does NOT get replaced by Metro/Babel —
    // only process.env.EXPO_PUBLIC_XXX (literal) is statically substituted.
    const staticEnvMap: Record<string, string | undefined> = {
      EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY,
      EXPO_PUBLIC_ADMOB_BANNER_IOS: process.env.EXPO_PUBLIC_ADMOB_BANNER_IOS,
      EXPO_PUBLIC_AUTH_BROKER_URL: process.env.EXPO_PUBLIC_AUTH_BROKER_URL,
      EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
      EXPO_PUBLIC_NEWELL_API_URL: process.env.EXPO_PUBLIC_NEWELL_API_URL,
      EXPO_PUBLIC_PROJECT_ID: process.env.EXPO_PUBLIC_PROJECT_ID,
    };
    if (staticEnvMap[key]) {
      value = staticEnvMap[key];
      source = 'process.env (static map)';
    }
    // Strategy 2: Try Constants.expoConfig.extra (EAS builds, modern)
    else if (Constants.expoConfig?.extra?.[key]) {
      value = Constants.expoConfig.extra[key];
      source = 'Constants.expoConfig.extra';
    }
    // Strategy 3: Try Constants.manifest2.extra (SDK 48+)
    // @ts-ignore - manifest2 is newer API
    else if (Constants.manifest2?.extra?.[key]) {
      // @ts-ignore
      value = Constants.manifest2.extra[key];
      source = 'Constants.manifest2.extra';
    }
    // Strategy 4: Try Constants.manifest.extra (legacy, SDK < 48)
    // @ts-ignore - manifest is legacy but may exist
    else if (Constants.manifest?.extra?.[key]) {
      // @ts-ignore
      value = Constants.manifest.extra[key];
      source = 'Constants.manifest.extra (legacy)';
    }

    // Enhanced logging for critical variables
    const isCritical = key.includes('SUPABASE') || key.includes('AUTH_BROKER');
    if (value) {
      if (isCritical) {
        // For sensitive keys, show truncated value
        const preview = value.substring(0, 20) + '...' + value.substring(value.length - 10);
        console.log(`✅ [ENV] ${key} = ${preview} (source: ${source})`);
      } else {
        console.log(`✅ [ENV] ${key} found in ${source}`);
      }
    } else {
      if (isCritical) {
        console.error(`❌ [ENV] CRITICAL: ${key} NOT FOUND!`);
        console.error(`   Checked sources: process.env, Constants.expoConfig.extra, Constants.manifest2.extra, Constants.manifest.extra`);
        console.error(`   Available in Constants.expoConfig.extra:`, Object.keys(Constants.expoConfig?.extra || {}).join(', ') || 'none');
      } else {
        console.warn(`⚠️ [ENV] ${key} NOT FOUND in any environment source`);
      }
    }
  } catch (error) {
    console.error(`❌ [ENV] Error reading ${key}:`, error);
    value = undefined;
  }

  // Cache the result (even if undefined)
  envCache[key] = value;

  return value;
}

/**
 * Get a required environment variable (throws if missing)
 * Use this for critical config like Supabase URL
 *
 * NOTE: Avoid using this at module load time! Instead, use getEnvVar()
 * and handle missing values gracefully to prevent startup crashes.
 */
export function getRequiredEnvVar(key: string): string {
  const value = getEnvVar(key);

  if (!value) {
    const error = `CRITICAL: Required environment variable ${key} is missing!`;
    console.error(`❌ ${error}`);
    console.error(`📚 See docs/ENVIRONMENT_SETUP.md for configuration instructions`);
    throw new Error(error);
  }

  return value;
}

/**
 * Pre-configured environment variable getters for common config
 */
export const ENV_CONFIG = {
  get API_URL() {
    return getEnvVar('EXPO_PUBLIC_API_URL');
  },
  get CLERK_PUBLISHABLE_KEY() {
    return getEnvVar('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY');
  },
  get AUTH_BROKER_URL() {
    return getEnvVar('EXPO_PUBLIC_AUTH_BROKER_URL');
  },
  get GOOGLE_MAPS_API_KEY() {
    return getEnvVar('EXPO_PUBLIC_GOOGLE_MAPS_API_KEY');
  },
  get NEWELL_API_URL() {
    return getEnvVar('EXPO_PUBLIC_NEWELL_API_URL');
  },
  get PROJECT_ID() {
    return getEnvVar('EXPO_PUBLIC_PROJECT_ID');
  },
} as const;

/**
 * Check if all required environment variables are present
 * Returns an object with missing keys
 */
export function validateEnvironment(): {
  isValid: boolean;
  missing: string[];
  present: string[];
} {
  const required = [
    'EXPO_PUBLIC_API_URL',
    'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY',
  ];

  const missing: string[] = [];
  const present: string[] = [];

  for (const key of required) {
    const value = getEnvVar(key);
    if (value) {
      present.push(key);
    } else {
      missing.push(key);
    }
  }

  return {
    isValid: missing.length === 0,
    missing,
    present,
  };
}

/**
 * Clear environment variable cache (for hard refresh/testing)
 * Call this to force re-reading of environment variables from all sources
 */
export function clearEnvCache() {
  const clearedKeys = Object.keys(envCache);
  console.log('🗑️ [ENV] Clearing environment cache...');
  console.log(`   Keys cleared: ${clearedKeys.length > 0 ? clearedKeys.join(', ') : 'none'}`);
  Object.keys(envCache).forEach(key => delete envCache[key]);
  console.log('✅ [ENV] Cache cleared. Next access will re-read from sources.');
}
