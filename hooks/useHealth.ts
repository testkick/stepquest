/**
 * useHealth Hook - Manages health data from HealthKit/Google Fit
 * Provides real-time health metrics with auto-sync capabilities
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { Platform, AppState, AppStateStatus } from 'react-native';
import {
  initializeHealthKit,
  checkHealthPermissions,
  getHealthMetrics,
  requestHealthAuthorization,
  HealthMetrics,
} from '@/services/healthService';

interface UseHealthResult {
  metrics: HealthMetrics | null;
  isLoading: boolean;
  isAuthorized: boolean;
  isSyncing: boolean;
  error: string | null;
  requestAuthorization: () => Promise<void>;
  syncData: () => Promise<void>;
}

export const useHealth = (): UseHealthResult => {
  const [metrics, setMetrics] = useState<HealthMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isMountedRef = useRef(true);

  /**
   * Check if health is supported on this platform
   */
  const isHealthSupported = Platform.OS === 'ios' || Platform.OS === 'android';
  const platformName = Platform.OS === 'ios' ? 'Apple Health' : Platform.OS === 'android' ? 'Google Fit' : 'health apps';

  /**
   * Initialize and check permissions
   */
  const initialize = useCallback(async () => {
    if (!isHealthSupported) {
      setError(`Health tracking is only available on iOS and Android. Current platform: ${Platform.OS}`);
      setIsLoading(false);
      return;
    }

    try {
      console.log(`🏥 Initializing ${platformName} integration...`);

      // Check if already authorized
      const hasPermissions = await checkHealthPermissions();

      if (hasPermissions) {
        console.log(`✅ ${platformName} permissions already granted`);
        setIsAuthorized(true);
        // Fetch initial data
        await syncHealthData();
      } else {
        console.log(`⚠️ ${platformName} permissions not granted yet`);
        setIsLoading(false);
      }
    } catch (err) {
      console.error(`❌ Error initializing ${platformName}:`, err);
      setError(`Failed to initialize ${platformName}. Please check your settings.`);
      setIsLoading(false);
    }
  }, [isHealthSupported, platformName]);

  /**
   * Request health authorization from user
   */
  const requestAuthorization = useCallback(async () => {
    if (!isHealthSupported) {
      setError(`Health tracking is not supported on ${Platform.OS}`);
      return;
    }

    try {
      console.log(`🔐 Requesting ${platformName} authorization...`);
      setIsLoading(true);
      setError(null);

      const success = await requestHealthAuthorization();

      if (success) {
        console.log(`✅ ${platformName} authorization granted!`);
        setIsAuthorized(true);
        // Fetch data after authorization
        await syncHealthData();
      } else {
        console.warn(`⚠️ ${platformName} authorization denied`);
        setError(`${platformName} authorization denied. Please enable in Settings.`);
      }
    } catch (err) {
      console.error(`❌ Error requesting ${platformName} authorization:`, err);
      setError(`Failed to request ${platformName} authorization. Please try again.`);
    } finally {
      setIsLoading(false);
    }
  }, [isHealthSupported, platformName]);

  /**
   * Sync health data from native health app
   */
  const syncHealthData = useCallback(async () => {
    if (!isAuthorized || !isMountedRef.current) return;

    try {
      setIsSyncing(true);
      setError(null);

      const healthMetrics = await getHealthMetrics();

      if (isMountedRef.current) {
        setMetrics(healthMetrics);
        console.log('✅ Health data synced:', {
          steps: healthMetrics.today.steps,
          distance: healthMetrics.today.distance.toFixed(2),
          calories: healthMetrics.today.calories,
        });
      }
    } catch (err) {
      console.error('Error syncing health data:', err);
      if (isMountedRef.current) {
        setError('Failed to sync health data');
      }
    } finally {
      if (isMountedRef.current) {
        setIsSyncing(false);
        setIsLoading(false);
      }
    }
  }, [isAuthorized]);

  /**
   * Public sync function for manual refresh
   */
  const syncData = useCallback(async () => {
    await syncHealthData();
  }, [syncHealthData]);

  /**
   * Auto-sync when app comes to foreground
   */
  useEffect(() => {
    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active' && isAuthorized) {
        console.log('App became active, syncing health data...');
        await syncHealthData();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      subscription.remove();
    };
  }, [isAuthorized, syncHealthData]);

  /**
   * Initialize on mount
   */
  useEffect(() => {
    initialize();

    return () => {
      isMountedRef.current = false;
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
      }
    };
  }, [initialize]);

  /**
   * Periodic auto-sync every 5 minutes (when authorized)
   */
  useEffect(() => {
    if (!isAuthorized) return;

    const interval = setInterval(() => {
      console.log('Auto-syncing health data...');
      syncHealthData();
    }, 5 * 60 * 1000); // 5 minutes

    return () => {
      clearInterval(interval);
    };
  }, [isAuthorized, syncHealthData]);

  return {
    metrics,
    isLoading,
    isAuthorized,
    isSyncing,
    error,
    requestAuthorization,
    syncData,
  };
};

export default useHealth;
