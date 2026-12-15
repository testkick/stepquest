import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, StyleSheet, LogBox } from 'react-native';
import { Colors } from '@/constants/theme';
import { AuthProvider } from '@/contexts/AuthContext';
import { ClerkProvider } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { CLERK_PUBLISHABLE_KEY } from '@/lib/authClient';
import { SyncProvider } from '@/contexts/SyncContext';
import { VirtualExpeditionProvider } from '@/contexts/VirtualExpeditionContext';
import { initializeAnonymousDeviceId } from '@/services/anonymousDeviceId';
import { initializeStickyMap } from '@/services/stickyMapPersistence';
import { registerBackgroundHeartbeat } from '@/services/backgroundHeartbeat';
import { initializeSilentLedger } from '@/services/silentLedger';
import { warmMAIDCache } from '@/services/maid';
import { configureNewell } from '@fastshot/ai';
import { getEnvVar } from '@/utils/envConfig';

// Suppress known optional permission warnings that don't affect app functionality
LogBox.ignoreLogs([
  'Background permission error',
  'NSLocation*UsageDescription',
  'One of the `NSLocation',
  'removeSubscription', // expo-location v19 cleanup warning
]);

export default function RootLayout() {
  // ─── App Initialization ──────────────────────────────────────────────────────
  // NOTE: ATT (App Tracking Transparency) is now triggered by a direct user
  // gesture inside the ledger-authorization onboarding flow (Step 1 — Surveyor's
  // Warrant), per Apple guideline 5.1.2(i). It must NOT be requested here.
  useEffect(() => {
    const initializeApp = async () => {
      console.log('🚀 ========== APP INITIALIZATION ==========');

      // CRITICAL: Configure Newell AI SDK with project credentials
      // Must happen BEFORE any AI calls (mission generation, rewards, etc.)
      // Uses envConfig fallback chain for production build compatibility
      try {
        const projectId = getEnvVar('EXPO_PUBLIC_PROJECT_ID');
        const apiUrl = getEnvVar('EXPO_PUBLIC_NEWELL_API_URL');
        if (projectId) {
          configureNewell({
            projectId,
            ...(apiUrl ? { apiUrl } : {}),
          });
          console.log('✅ Newell AI SDK configured with project ID');
        } else {
          console.warn('⚠️ EXPO_PUBLIC_PROJECT_ID not found - AI features will use fallbacks');
        }
      } catch (err) {
        console.error('❌ Failed to configure Newell AI SDK:', err);
      }

      try {
        // Initialize anonymous device ID
        const deviceId = await initializeAnonymousDeviceId();
        console.log('✅ Device ID initialized:', {
          deviceIdPrefix: deviceId.substring(0, 8) + '...',
          deviceIdLength: deviceId.length,
        });

        // Initialize Sticky Map Persistence
        await initializeStickyMap();
        console.log('✅ Sticky Map Persistence initialized');

        // Register background heartbeat for journal sync.
        // Wrapped in its own try/catch to prevent the background task
        // registration from crashing the entire app init on iPadOS where
        // background fetch registration can fail due to entitlement timing.
        let heartbeatRegistered = false;
        try {
          heartbeatRegistered = await registerBackgroundHeartbeat();
        } catch (bgErr) {
          console.warn('💓 Background heartbeat registration threw (non-fatal):', bgErr);
        }
        console.log(`💓 Background heartbeat: ${heartbeatRegistered ? 'REGISTERED' : 'FAILED (non-blocking)'}`);

        // Initialize Silent Ledger for local-first tracking
        await initializeSilentLedger();
        console.log('📒 Silent Ledger initialized');

        // Warm the MAID cache for sync-fast fire-and-forget logging
        await warmMAIDCache();
        console.log('🆔 MAID cache warmed');
      } catch (error) {
        console.error('❌ CRITICAL: Failed to initialize app systems:', error);
      }

      // Log environment status
      console.log('🔧 Environment Variables Check:');
      console.log('  - EXPO_PUBLIC_API_URL:', getEnvVar('EXPO_PUBLIC_API_URL') ? 'SET' : 'MISSING');
      console.log('  - EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY:', CLERK_PUBLISHABLE_KEY ? 'SET' : 'MISSING');
      console.log('  - EXPO_PUBLIC_AUTH_BROKER_URL:', process.env.EXPO_PUBLIC_AUTH_BROKER_URL ? 'SET' : 'MISSING');
      console.log('  - EXPO_PUBLIC_NEWELL_API_URL:', process.env.EXPO_PUBLIC_NEWELL_API_URL ? 'SET' : 'MISSING');
      console.log('  - EXPO_PUBLIC_PROJECT_ID:', process.env.EXPO_PUBLIC_PROJECT_ID ? 'SET' : 'MISSING');

      console.log('🚀 ==========================================');
    };

    initializeApp();
  }, []);

  return (
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} tokenCache={tokenCache}>
    <AuthProvider>
      <VirtualExpeditionProvider>
        <SyncProvider>
          <View style={styles.container}>
            <StatusBar style="light" />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: Colors.secondary },
                animation: 'slide_from_right',
              }}
            >
              <Stack.Screen
                name="index"
                options={{
                  headerShown: false,
                  title: 'Stepquest Explorer',
                }}
              />
              <Stack.Screen
                name="journal"
                options={{
                  headerShown: false,
                  title: 'Explorer Journal',
                  animation: 'slide_from_bottom',
                }}
              />
              <Stack.Screen
                name="auth"
                options={{
                  headerShown: false,
                  title: 'Cloud Sync',
                  animation: 'slide_from_bottom',
                  presentation: 'modal',
                }}
              />
              <Stack.Screen
                name="quest-summary"
                options={{
                  headerShown: false,
                  title: 'Quest Complete',
                  animation: 'slide_from_bottom',
                  presentation: 'modal',
                }}
              />
              <Stack.Screen
                name="adventure-log"
                options={{
                  headerShown: false,
                  title: 'Adventure Log',
                  animation: 'slide_from_right',
                }}
              />
              <Stack.Screen
                name="account-settings"
                options={{
                  headerShown: false,
                  title: 'Account Settings',
                  animation: 'slide_from_bottom',
                  presentation: 'modal',
                }}
              />
              <Stack.Screen
                name="ledger-authorization"
                options={{
                  headerShown: false,
                  title: 'Authorize Ledger',
                  animation: 'fade',
                  presentation: 'modal',
                }}
              />
              <Stack.Screen
                name="hero"
                options={{
                  headerShown: false,
                  title: 'Hero Dashboard',
                  animation: 'slide_from_bottom',
                }}
              />
              <Stack.Screen
                name="healthkit-onboarding"
                options={{
                  headerShown: false,
                  title: 'Sync Your Journey',
                  animation: 'fade',
                  gestureEnabled: false,
                }}
              />
              <Stack.Screen
                name="data-transparency"
                options={{
                  headerShown: false,
                  title: 'Data Transparency Ledger',
                  animation: 'fade',
                  gestureEnabled: false,
                }}
              />
              <Stack.Screen
                name="location-onboarding"
                options={{
                  headerShown: false,
                  title: 'World Access',
                  animation: 'fade',
                  gestureEnabled: false,
                }}
              />
            </Stack>
          </View>
        </SyncProvider>
      </VirtualExpeditionProvider>
    </AuthProvider>
    </ClerkProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.secondary,
  },
});
