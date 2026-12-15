/**
 * Expo App Configuration
 * This file dynamically loads environment variables and injects them into the app
 */

// Load environment variables from .env file
require('dotenv').config();

module.exports = ({ config }) => {
  // Get API key from environment (with fallback to check both sources)
  // Native Maps SDK key only (map display, free). Places/Geocoding/Directions
  // are called from the StepQuest API with a separate server key.
  const googleMapsApiKey =
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    'AIzaSyDCwz7yEy5LAlWK9eueAGTPzIGrDBqRpxQ'; // Hardcoded fallback for development

  // Safely extract EAS project ID with fallback
  const easProjectId = config.extra?.eas?.projectId || '43cee8ce-b70e-437d-9deb-c8f12bdae251';

  // StepQuest API (Railway) + Clerk login
  const apiUrl = process.env.EXPO_PUBLIC_API_URL;
  const clerkKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const authBrokerUrl = process.env.EXPO_PUBLIC_AUTH_BROKER_URL;

  console.log('');
  console.log('╔══════════════════════════════════════════════════════════════════════════╗');
  console.log('║                        📦 App Config Loading                             ║');
  console.log('╠══════════════════════════════════════════════════════════════════════════╣');
  console.log(`║  Google Maps API Key:     ${googleMapsApiKey ? '✅ ' + googleMapsApiKey.substring(0, 15) + '...' : '❌ NOT FOUND'}       ║`);
  console.log(`║  StepQuest API URL:       ${apiUrl ? '✅ ' + apiUrl.substring(0, 35) : '❌ MISSING'}  ║`);
  console.log(`║  Clerk Publishable Key:   ${clerkKey ? '✅ SET' : '❌ MISSING'}                  ║`);
  console.log(`║  Auth Broker URL:         ${authBrokerUrl ? '✅ ' + authBrokerUrl.substring(0, 35) : '❌ MISSING'}     ║`);
  console.log(`║  EAS Project ID:          ${easProjectId ? '✅ ' + easProjectId.substring(0, 20) + '...' : '❌ NOT FOUND'}    ║`);
  console.log('╚══════════════════════════════════════════════════════════════════════════╝');
  console.log('');

  return {
    ...config,
    name: config.name || 'Stepquest',
    slug: config.slug || 'stepquest',
    extra: {
      // Preserve existing extra fields (including eas.projectId)
      ...(config.extra || {}),
      // Expose environment variables to the app via expo-constants
      EXPO_PUBLIC_NEWELL_API_URL: process.env.EXPO_PUBLIC_NEWELL_API_URL || 'https://newell.fastshot.ai',
      EXPO_PUBLIC_PROJECT_ID: process.env.EXPO_PUBLIC_PROJECT_ID || '6f21e3fb-3030-44a5-b579-59ee87110735',
      // CRITICAL: StepQuest API (data + Google proxy) and Clerk (login)
      EXPO_PUBLIC_API_URL: apiUrl,
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: clerkKey,
      EXPO_PUBLIC_AUTH_BROKER_URL: process.env.EXPO_PUBLIC_AUTH_BROKER_URL,
      // Ensure eas.projectId is always set with explicit fallback
      eas: {
        projectId: easProjectId,
      },
    },
    ios: {
      ...config.ios,
      config: {
        ...config.ios?.config,
        googleMapsApiKey: googleMapsApiKey,
      },
    },
    android: {
      ...config.android,
      config: {
        ...config.android?.config,
        googleMaps: {
          apiKey: googleMapsApiKey,
        },
      },
    },
  };
};
