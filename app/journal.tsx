/**
 * Field Device Log — Comprehensive Historical Ledger
 *
 * Heavy leather-bound book aesthetic presenting "Field Reports":
 * - Anonymous Operatives: Last 5 missions retrieved via MAID (Supabase cloud)
 * - Verified Operatives: Full historical record from Supabase
 *
 * All health data syncs silently to the cloud in the background.
 * Brass and parchment visual elements throughout.
 */

import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Platform,
  Animated,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { VIBE_CONFIG, MissionVibe } from '@/types/mission';
import {
  getJournalData,
  getLocalJournalData,
  UserStats,
  CompletedMission,
} from '@/services/storage';
import { useAuth } from '@/contexts/AuthContext';
import {
  formatTimeRange,
  formatRelativeDate,
} from '@/utils/timeFormat';
import { useHealth } from '@/hooks/useHealth';
import { useActivitySync } from '@/hooks/useActivitySync';
import { ActivitySnapshot } from '@/services/activitySyncManager';
import { HealthAuthPrompt } from '@/components/journal/HealthAuthPrompt';
import { UnifiedActivityDashboard } from '@/components/journal/UnifiedActivityDashboard';
import { InteractiveWeeklyChart } from '@/components/journal/InteractiveWeeklyChart';
import { TrendComparison } from '@/components/journal/TrendComparison';
import { AITacticalAnalysis } from '@/components/journal/AITacticalAnalysis';
import { Toast, ToastType } from '@/components/Toast';
import {
  getWeeklyMissions,
  getPreviousWeekMissions,
  compareWeeks,
  calculateWeeklyMetrics,
} from '@/services/trendsAnalysis';
import { getLedgerStats, SilentLedgerStats } from '@/services/silentLedger';
import {
  getAnonymousMissions,
  getAuthenticatedMissions,
} from '@/services/cloudLogger';
import { ReliquarySection } from '@/components/journal/ReliquarySection';
import { getDiscoveredRelics, DiscoveredRelic } from '@/services/relicService';
import { usePermissionStatus } from '@/hooks/usePermissionStatus';
import { ExplorerJournalSection } from '@/components/journal/ExplorerJournalSection';
import { RegionalBestiary } from '@/components/journal/RegionalBestiary';
import { MistAnalysisModal } from '@/components/MistAnalysisModal';
import { getOperativeProfile } from '@/services/dataBackboneService';
import { AdBanner } from '@/components/AdBanner';

const HEALTH_PROMPT_DISMISSED_KEY = '@health_prompt_dismissed';

// ============================================================================
// DESIGN TOKENS - Leather-bound Field Device
// ============================================================================

const Leather = {
  // Core palette
  bgDark: '#1A1208',
  bgLeather: '#2C1B0E',
  bgParchment: '#3D2B1A',
  cardBg: 'rgba(55, 40, 24, 0.92)',
  cardBorder: 'rgba(200, 168, 78, 0.2)',

  // Gold/brass
  gold: '#C8A84E',
  goldLight: '#E8D48B',
  goldDark: '#A68A3E',
  goldSubtle: 'rgba(200, 168, 78, 0.12)',
  goldGlow: 'rgba(200, 168, 78, 0.3)',

  // Parchment tones
  parchment: '#D4C5A0',
  parchmentDark: '#B8A97C',
  parchmentBg: 'rgba(212, 197, 160, 0.06)',

  // Brass accents
  brass: '#B8860B',
  brassLight: '#DAA520',
  brassDark: '#8B6914',

  // Text
  textPrimary: '#E8DCC8',
  textSecondary: '#A69882',
  textMuted: '#7A6B58',

  // Wax / accent
  waxRed: '#8B2500',
  waxRedLight: '#B03A20',
  success: '#6B8E23',
  divider: 'rgba(200, 168, 78, 0.1)',

  // Confidential
  classified: '#FF4444',
  classifiedBg: 'rgba(255, 68, 68, 0.08)',
} as const;

// ============================================================================
// FIELD REPORT TYPE (from Supabase cloud)
// ============================================================================

interface FieldReport {
  id: string;
  title: string;
  description: string | null;
  vibe: string;
  step_target: number;
  steps_completed: number;
  reward_text: string | null;
  started_at: string | null;
  completed_at: string;
  duration_minutes: number;
  poi_name: string | null;
  poi_address: string | null;
  destination_type: string | null;
  destination_narrative: string | null;
  environment_type: string | null;
  completion_type: string | null;
  device_id: string | null;
}

export default function JournalScreen() {
  const insets = useSafeAreaInsets();
  const { isAuthenticated, user, isLoading: authLoading, lastSyncTimestamp } = useAuth();
  const [explorerName, setExplorerName] = useState<string>('');
  useEffect(() => {
    getOperativeProfile()
      .then((p) => setExplorerName(p.operativeName?.trim() || ''))
      .catch(() => { /* keep fallback */ });
  }, [user?.id]);

  const [stats, setStats] = useState<UserStats | null>(null);
  const [history, setHistory] = useState<CompletedMission[]>([]);
  const [fieldReports, setFieldReports] = useState<FieldReport[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [ledgerStats, setLedgerStats] = useState<SilentLedgerStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [hasInteractedWithPrompt, setHasInteractedWithPrompt] = useState(false);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<ToastType>('success');

  // Reliquary state — discovered relics
  const [discoveredRelics, setDiscoveredRelics] = useState<DiscoveredRelic[]>([]);
  // Mist Analysis modal
  const [showMistAnalysis, setShowMistAnalysis] = useState(false);

  // Animations
  const headerFade = useRef(new Animated.Value(0)).current;
  const contentFade = useRef(new Animated.Value(0)).current;
  const sealPulse = useRef(new Animated.Value(1)).current;

  // Global permission status (real-time, used for Vitals Archive section)
  const permissionStatus = usePermissionStatus();

  // Health integration
  const {
    metrics,
    isLoading: healthLoading,
    isAuthorized: healthAuthorized,
    requestAuthorization,
    syncData,
  } = useHealth();

  // Unified activity sync
  const {
    snapshot: activitySnapshot,
    sync: syncActivity,
    isReady: activitySyncReady,
  } = useActivitySync({
    autoSync: true,
    syncInterval: 5 * 60 * 1000,
    debug: __DEV__,
  });

  // Merge health metrics from useHealth into the activity snapshot so the
  // journal stats always match the front-page health sync data.
  // Also incorporates freshly loaded field reports + local history as a
  // fallback when the activity sync manager has stale data (e.g., after sign-in).
  const effectiveSnapshot = useMemo((): ActivitySnapshot | null => {
    if (!activitySnapshot) return null;

    // Compute today's mission steps from loaded field reports + local history.
    // This covers the case where the activity sync manager hasn't re-synced
    // yet after sign-in (it may still have cached pre-auth data).
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const seenMissionIds = new Set<string>();
    let loadedMissionSteps = 0;

    // Count from field reports (cloud data, already loaded)
    for (const r of fieldReports) {
      if (new Date(r.completed_at) >= todayStart && !seenMissionIds.has(r.id)) {
        seenMissionIds.add(r.id);
        loadedMissionSteps += r.steps_completed || 0;
      }
    }

    // Count from local history (may overlap with field reports)
    for (const m of history) {
      if (new Date(m.completedAt) >= todayStart && !seenMissionIds.has(m.id)) {
        seenMissionIds.add(m.id);
        loadedMissionSteps += m.stepsCompleted || 0;
      }
    }

    // Use whichever source has more mission steps (handles stale sync data)
    const bestMissionSteps = Math.max(activitySnapshot.missionSteps || 0, loadedMissionSteps);

    const mSteps = metrics?.today.steps || 0;
    const mDistance = metrics?.today.distance || 0;
    const mCalories = metrics?.today.calories || 0;

    if (healthAuthorized && mSteps > 0) {
      const passiveSteps = Math.max(0, mSteps - bestMissionSteps);
      const finalSteps = passiveSteps + bestMissionSteps;
      const STEP_LENGTH_KM = 0.000762;
      const passiveDistance =
        mDistance > 0 && mSteps > 0
          ? mDistance * (passiveSteps / mSteps)
          : passiveSteps * STEP_LENGTH_KM;

      return {
        ...activitySnapshot,
        totalSteps: finalSteps,
        totalDistance: mDistance,
        totalCalories: mCalories || activitySnapshot.totalCalories,
        missionSteps: bestMissionSteps,
        passiveSteps,
        passiveDistance,
        missionDistance: bestMissionSteps * STEP_LENGTH_KM,
      };
    }

    // Even without health data, use best mission steps if higher than stale sync
    if (bestMissionSteps > (activitySnapshot.missionSteps || 0)) {
      const STEP_LENGTH_KM = 0.000762;
      const missionDist = bestMissionSteps * STEP_LENGTH_KM;
      return {
        ...activitySnapshot,
        missionSteps: bestMissionSteps,
        totalSteps: (activitySnapshot.passiveSteps || 0) + bestMissionSteps,
        missionDistance: missionDist,
        totalDistance: (activitySnapshot.passiveDistance || 0) + missionDist,
      };
    }

    return activitySnapshot;
  }, [activitySnapshot, metrics, healthAuthorized, fieldReports, history]);

  // Entrance animations
  useEffect(() => {
    Animated.sequence([
      Animated.timing(headerFade, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.timing(contentFade, { toValue: 1, duration: 500, useNativeDriver: true }),
    ]).start();

    // Seal button pulse for unauthenticated users
    if (!isAuthenticated) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(sealPulse, { toValue: 1.03, duration: 1500, useNativeDriver: true }),
          Animated.timing(sealPulse, { toValue: 1, duration: 1500, useNativeDriver: true }),
        ]),
      ).start();
    }
  }, [headerFade, contentFade, sealPulse, isAuthenticated]);

  // ============================================================================
  // DATA LOADING — Cloud-first via MAID or user_id
  // ============================================================================

  const loadData = useCallback(async () => {
    // Don't attempt data loading while auth state is still initializing.
    // We'd read the wrong data source (local vs cloud) and the UI is
    // showing the loading spinner anyway.
    if (authLoading) return;

    try {
      // When not authenticated, use local-only path to avoid calling
      // supabase.auth.getUser() which can throw "Network request failed"
      // if there's a stale session token still cached in Supabase storage.
      const [data, ledger] = await Promise.all([
        isAuthenticated ? getJournalData() : getLocalJournalData(),
        getLedgerStats(),
      ]);

      // VAULT RECOVERY: Scan for orphaned Vault-1 missions that were saved
      // to AsyncStorage under @stepquest/vault_<id> but never made it into
      // the main mission_history list (e.g., cloud + local pipeline both
      // failed after the vault save).
      try {
        const allKeys = await AsyncStorage.getAllKeys();
        const vaultKeys = allKeys.filter((k) => k.startsWith('@stepquest/vault_'));
        const existingIds = new Set(data.history.map((m) => m.id));
        const recoveredMissions: CompletedMission[] = [];
        const processedVaultKeys: string[] = [];

        for (const vk of vaultKeys) {
          try {
            const raw = await AsyncStorage.getItem(vk);
            if (raw) {
              const vaultMission = JSON.parse(raw) as CompletedMission;
              if (!existingIds.has(vaultMission.id)) {
                // Orphaned vault entry — merge into history
                data.history.unshift(vaultMission);
                existingIds.add(vaultMission.id);
                recoveredMissions.push(vaultMission);
                console.log(`🔐 Vault recovery: restored mission ${vaultMission.id}`);
              }
              processedVaultKeys.push(vk);
            }
          } catch {
            // Corrupt vault entry — skip
          }
        }

        // PERSIST recovered missions to local storage so they survive across loads.
        // Previously, recovered missions were only held in memory and vault keys
        // were deleted — causing missions to vanish on the next journal load.
        if (recoveredMissions.length > 0) {
          try {
            const localHistoryRaw = await AsyncStorage.getItem('@stepquest/mission_history');
            const localHistory: CompletedMission[] = localHistoryRaw ? JSON.parse(localHistoryRaw) : [];
            const localIds = new Set(localHistory.map((m) => m.id));
            const toAdd = recoveredMissions.filter((m) => !localIds.has(m.id));
            if (toAdd.length > 0) {
              const updatedLocal = [...toAdd, ...localHistory];
              await AsyncStorage.setItem(
                '@stepquest/mission_history',
                JSON.stringify(updatedLocal)
              );
              console.log(`🔐 Vault recovery: persisted ${toAdd.length} mission(s) to local history`);
            }
          } catch (persistErr) {
            console.warn('[Journal] Vault recovery persistence failed (keeping vault keys):', persistErr);
            // Don't clean up vault keys if persistence failed — they're still needed
            processedVaultKeys.length = 0;
          }
        }

        // Clean up vault keys ONLY after successful persistence
        for (const vk of processedVaultKeys) {
          try {
            await AsyncStorage.removeItem(vk);
          } catch {
            // Cleanup failure is non-critical — key will be deduped on next recovery
          }
        }
      } catch (vaultErr) {
        console.warn('[Journal] Vault recovery scan failed (non-critical):', vaultErr);
      }

      const calculatedStats = data.history.reduce(
        (acc, mission) => {
          acc.totalSteps += mission.stepsCompleted;
          const STEP_LENGTH_KM = 0.000762;
          acc.totalDistanceKm += mission.stepsCompleted * STEP_LENGTH_KM;
          return acc;
        },
        {
          totalSteps: 0,
          totalMissions: data.history.length,
          totalDistanceKm: 0,
          lastUpdated: new Date().toISOString(),
        }
      );

      setStats(calculatedStats);
      setHistory(data.history);
      setLedgerStats(ledger);

      // Load Field Reports from Supabase cloud
      let cloudReports: FieldReport[] = [];
      try {
        if (isAuthenticated) {
          // Verified operative: Full historical record
          cloudReports = await getAuthenticatedMissions();
        } else {
          // Anonymous operative: Last 5 missions via MAID
          cloudReports = await getAnonymousMissions(5);
        }
      } catch (cloudErr) {
        console.warn('[Journal] Cloud field reports fetch failed:', cloudErr);
        // cloudReports stays empty — merge below will surface local data
      }

      // UNIFIED MERGE: Always combine cloud reports with local-only missions.
      // This ensures vault-recovered missions, offline completions, and any
      // local data that hasn't synced to the cloud yet is always visible.
      // Deduplication by mission ID prevents double-entries.
      const mergedReports = [...cloudReports];

      if (data.history.length > 0) {
        const existingIds = new Set(mergedReports.map((r) => r.id));
        const localOnlyReports: FieldReport[] = data.history
          .filter((m) => !existingIds.has(m.id))
          .map((m) => ({
            id: m.id,
            title: m.title,
            description: m.description || null,
            vibe: m.vibe,
            step_target: m.stepTarget,
            steps_completed: m.stepsCompleted,
            reward_text: m.rewardText || null,
            started_at: m.startedAt || null,
            completed_at: m.completedAt,
            duration_minutes: m.durationMinutes,
            poi_name: m.poiName || null,
            poi_address: m.poiAddress || null,
            destination_type: m.destinationType || null,
            destination_narrative: m.destinationNarrative || null,
            environment_type: m.environmentType || null,
            completion_type: m.completionType || null,
            device_id: null,
          }));

        if (localOnlyReports.length > 0) {
          mergedReports.push(...localOnlyReports);
          // Re-sort by completed_at descending after merge
          mergedReports.sort(
            (a, b) =>
              new Date(b.completed_at).getTime() -
              new Date(a.completed_at).getTime()
          );
        }
      }

      setFieldReports(mergedReports);

      // Load discovered relics for the Reliquary section
      try {
        const relics = await getDiscoveredRelics();
        setDiscoveredRelics(relics);
      } catch {
        // Non-critical — reliquary stays empty
      }
    } catch (error) {
      console.error('Error loading journal data:', error);
      setStats({
        totalSteps: 0,
        totalMissions: 0,
        totalDistanceKm: 0,
        lastUpdated: new Date().toISOString(),
      });
      setHistory([]);
      setFieldReports([]);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [isAuthenticated, authLoading]);

  useEffect(() => {
    loadData();
  }, [loadData, isAuthenticated, lastSyncTimestamp]);

  // Force activity sync manager to re-sync after sign-in/sign-up.
  // The singleton manager may have stale data from before auth state changed.
  // This ensures "Today's Progress" reflects the latest cloud-claimed missions.
  useEffect(() => {
    if (lastSyncTimestamp && activitySyncReady) {
      console.log('🔄 [Journal] Post-auth sync: forcing activity sync refresh');
      syncActivity(true);
    }
  }, [lastSyncTimestamp, activitySyncReady, syncActivity]);

  useEffect(() => {
    const loadPromptState = async () => {
      try {
        const dismissed = await AsyncStorage.getItem(HEALTH_PROMPT_DISMISSED_KEY);
        setHasInteractedWithPrompt(dismissed === 'true');
      } catch (error) {
        console.error('Error loading health prompt state:', error);
      }
    };
    loadPromptState();
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (healthAuthorized) {
        syncData();
      }
      // Reload field reports on focus
      loadData();
    }, [healthAuthorized, syncData, loadData])
  );

  useEffect(() => {
    if (!healthLoading && !healthAuthorized && !hasInteractedWithPrompt && Platform.OS === 'ios') {
      const timer = setTimeout(() => {
        setShowAuthPrompt(true);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [healthLoading, healthAuthorized, hasInteractedWithPrompt]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([
      loadData(),
      healthAuthorized ? syncData() : Promise.resolve(),
      activitySyncReady ? syncActivity(true) : Promise.resolve(),
    ]);
  }, [loadData, healthAuthorized, syncData, activitySyncReady, syncActivity]);

  const showToast = useCallback((message: string, type: ToastType) => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  }, []);

  const handleHealthAuthRequest = async () => {
    try {
      await requestAuthorization();
      setShowAuthPrompt(false);
      setHasInteractedWithPrompt(true);
      await AsyncStorage.setItem(HEALTH_PROMPT_DISMISSED_KEY, 'true');
      showToast('Health sync enabled!', 'success');
    } catch (error) {
      console.error('Health authorization failed:', error);
      setShowAuthPrompt(false);
      setHasInteractedWithPrompt(true);
      await AsyncStorage.setItem(HEALTH_PROMPT_DISMISSED_KEY, 'true');
      showToast('Failed to enable health sync.', 'error');
    }
  };

  const handleHealthAuthDismiss = async () => {
    setShowAuthPrompt(false);
    setHasInteractedWithPrompt(true);
    await AsyncStorage.setItem(HEALTH_PROMPT_DISMISSED_KEY, 'true');
  };

  const handleSealLedger = useCallback(() => {
    router.push('/auth');
  }, []);

  const handleAccountSettings = useCallback(() => {
    if (isAuthenticated) {
      router.push('/account-settings');
    }
  }, [isAuthenticated]);

  const calculateReportXP = (stepsCompleted: number): number => {
    const baseXP = Math.floor(stepsCompleted / 100);
    return Math.floor(baseXP * 1.2);
  };

  // ============================================================================
  // LOADING STATE
  // ============================================================================

  if (isLoading || authLoading) {
    return (
      <View style={[styles.container, styles.loadingContainer]}>
        <StatusBar style="light" />
        <LinearGradient
          colors={[Leather.bgDark, Leather.bgLeather]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.loadingBrass}>
          <ActivityIndicator size="large" color={Leather.gold} />
        </View>
        <Text style={styles.loadingText}>Decrypting field logs...</Text>
      </View>
    );
  }

  // ============================================================================
  // COMPUTED VALUES
  // ============================================================================

  const todaySteps = metrics?.today.steps || 0;
  const todayDistance = metrics?.today.distance || 0;
  const todayCalories = metrics?.today.calories || 0;
  const stepsGoal = metrics?.weeklyGoal.steps || 10000;
  const weeklyHistoryFull = metrics?.weeklyHistory || [];
  const maxWeeklySteps = Math.max(...(weeklyHistoryFull.map(d => d.steps) || [0]), stepsGoal);

  const weeklyMissions = getWeeklyMissions(history);
  const previousWeekMissions = getPreviousWeekMissions(history);
  const previousWeekHealthData: { date: string; steps: number; distance: number; calories: number }[] = [];
  const currentWeekMetrics = calculateWeeklyMetrics(weeklyHistoryFull, weeklyMissions);
  const previousWeekMetrics = calculateWeeklyMetrics(previousWeekHealthData, previousWeekMissions);
  const weekComparison = compareWeeks(weeklyHistoryFull, previousWeekHealthData, weeklyMissions, previousWeekMissions);

  // Operative name
  const operativeName = explorerName
    ? explorerName
    : isAuthenticated
      ? (user?.email?.split('@')[0] || 'Operative')
      : 'Unidentified Operative';

  // Field report totals for anonymous users
  const anonReportTotals = fieldReports.reduce(
    (acc, r) => ({
      steps: acc.steps + (r.steps_completed || 0),
      distance: acc.distance + ((r.steps_completed || 0) * 0.000762),
      missions: acc.missions + 1,
    }),
    { steps: 0, distance: 0, missions: 0 }
  );

  // ============================================================================
  // FIELD REPORT CARD — Brass & parchment styled mission entry
  // ============================================================================

  // Helper: Map destination_type string to emoji icon
  const getDestTypeIcon = (destType: string | null): string => {
    switch (destType) {
      case 'bakery': return '🥐';
      case 'cafe': return '☕';
      case 'park': return '🌳';
      case 'landmark': return '🗿';
      case 'restaurant': return '🍽️';
      case 'shop': return '🛍️';
      case 'gallery': return '🎨';
      case 'viewpoint': return '🔭';
      case 'mystery': return '❓';
      default: return '📍';
    }
  };

  // Helper: Map destination_type string to label
  const getDestTypeLabel = (destType: string | null): string => {
    switch (destType) {
      case 'bakery': return 'Bakery';
      case 'cafe': return 'Café';
      case 'park': return 'Park';
      case 'landmark': return 'Landmark';
      case 'restaurant': return 'Restaurant';
      case 'shop': return 'Shop';
      case 'gallery': return 'Gallery';
      case 'viewpoint': return 'Viewpoint';
      case 'mystery': return 'Mystery';
      default: return 'Destination';
    }
  };

  // Helper: Map environment_type string to emoji icon
  const getEnvTypeIcon = (envType: string | null): string => {
    switch (envType) {
      case 'coastal': return '🌊';
      case 'urban': return '🏙️';
      case 'suburban': return '🏘️';
      case 'historic': return '🏛️';
      case 'park': return '🌳';
      case 'industrial': return '🏗️';
      case 'mixed': return '🗺️';
      default: return '📍';
    }
  };

  const renderFieldReport = (report: FieldReport, index: number) => {
    const vibeKey = (report.vibe || 'discovery') as MissionVibe;
    const vibeConfig = VIBE_CONFIG[vibeKey] || VIBE_CONFIG.discovery;
    const xp = calculateReportXP(report.steps_completed);
    const distanceKm = (report.steps_completed * 0.000762).toFixed(1);
    const hasPOI = !!report.poi_name;

    return (
      <View key={report.id} style={styles.reportCard}>
        {/* Brass corner accents */}
        <View style={styles.reportCornerTL} />
        <View style={styles.reportCornerTR} />
        <View style={styles.reportCornerBL} />
        <View style={styles.reportCornerBR} />

        {/* Report header with serial number */}
        <View style={styles.reportHeader}>
          <View style={styles.reportSerialBadge}>
            <Text style={styles.reportSerialText}>
              FR-{String(index + 1).padStart(3, '0')}
            </Text>
          </View>
          <View style={[styles.reportVibeBadge, { backgroundColor: `${vibeConfig.color}25` }]}>
            <Text style={styles.reportVibeEmoji}>{vibeConfig.emoji}</Text>
            <Text style={[styles.reportVibeLabel, { color: vibeConfig.color }]}>
              {vibeConfig.label.toUpperCase()}
            </Text>
          </View>
          {report.completion_type ? (
            <View style={styles.reportCompletionBadge}>
              <Ionicons
                name={report.completion_type === 'proximity' ? 'location' : 'footsteps'}
                size={10}
                color={Leather.success}
              />
              <Text style={styles.reportCompletionText}>
                {report.completion_type === 'proximity' ? 'ARRIVED' : 'STEPS'}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Title */}
        <Text style={styles.reportTitle} numberOfLines={2}>
          {report.title}
        </Text>

        {/* ── Destination Card — Shows real POI name, category, address ── */}
        {hasPOI ? (
          <View style={styles.reportDestinationCard}>
            <View style={styles.reportDestTopRow}>
              <Text style={styles.reportDestIcon}>
                {getDestTypeIcon(report.destination_type)}
              </Text>
              <View style={styles.reportDestNameBlock}>
                <Text style={styles.reportDestName} numberOfLines={1}>
                  {report.poi_name}
                </Text>
                {report.destination_type ? (
                  <Text style={styles.reportDestCategory}>
                    {getDestTypeLabel(report.destination_type)}
                  </Text>
                ) : null}
              </View>
            </View>
            {report.poi_address ? (
              <View style={styles.reportDestAddressRow}>
                <Ionicons name="location-outline" size={11} color={Leather.textMuted} />
                <Text style={styles.reportDestAddress} numberOfLines={1}>
                  {report.poi_address}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {report.destination_narrative ? (
          <Text style={styles.reportNarrative} numberOfLines={2}>
            {report.destination_narrative}
          </Text>
        ) : null}

        {(report.environment_type || report.destination_type) ? (
          <View style={styles.reportTagsRow}>
            {report.environment_type ? (
              <View style={styles.reportTag}>
                <Text style={styles.reportTagIcon}>
                  {getEnvTypeIcon(report.environment_type)}
                </Text>
                <Text style={styles.reportTagText}>
                  {report.environment_type.charAt(0).toUpperCase() + report.environment_type.slice(1)}
                </Text>
              </View>
            ) : null}
            {report.destination_type ? (
              <View style={styles.reportTag}>
                <Text style={styles.reportTagIcon}>
                  {getDestTypeIcon(report.destination_type)}
                </Text>
                <Text style={styles.reportTagText}>
                  {getDestTypeLabel(report.destination_type)}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Metrics strip */}
        <View style={styles.reportMetrics}>
          <View style={styles.reportMetricItem}>
            <Ionicons name="footsteps" size={14} color={Leather.gold} />
            <Text style={styles.reportMetricValue}>
              {(report.steps_completed || 0).toLocaleString()}
            </Text>
            <Text style={styles.reportMetricUnit}>steps</Text>
          </View>
          <View style={styles.reportMetricDivider} />
          <View style={styles.reportMetricItem}>
            <Ionicons name="navigate" size={14} color={Leather.gold} />
            <Text style={styles.reportMetricValue}>{distanceKm}</Text>
            <Text style={styles.reportMetricUnit}>km</Text>
          </View>
          <View style={styles.reportMetricDivider} />
          <View style={styles.reportMetricItem}>
            <Ionicons name="time-outline" size={14} color={Leather.gold} />
            <Text style={styles.reportMetricValue}>{report.duration_minutes || 0}</Text>
            <Text style={styles.reportMetricUnit}>min</Text>
          </View>
          <View style={styles.reportMetricDivider} />
          <View style={styles.reportMetricItem}>
            <Ionicons name="star" size={14} color={Leather.gold} />
            <Text style={styles.reportMetricValue}>+{xp}</Text>
            <Text style={styles.reportMetricUnit}>XP</Text>
          </View>
        </View>

        {/* Footer with timestamp */}
        <View style={styles.reportFooter}>
          <Ionicons name="calendar-outline" size={12} color={Leather.textMuted} />
          <Text style={styles.reportTimestamp}>
            {formatRelativeDate(report.completed_at)}
          </Text>
          {report.started_at && report.completed_at ? (
            <>
              <Text style={styles.reportTimestampDot}>&bull;</Text>
              <Text style={styles.reportTimestamp}>
                {formatTimeRange(report.started_at, report.completed_at)}
              </Text>
            </>
          ) : null}
        </View>

        {report.reward_text ? (
          <View style={styles.reportReward}>
            <Ionicons name="ribbon" size={12} color={Leather.goldDark} />
            <Text style={styles.reportRewardText} numberOfLines={2}>
              {report.reward_text}
            </Text>
          </View>
        ) : null}
      </View>
    );
  };

  // ============================================================================
  // RENDER
  // ============================================================================

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="light" />

      {/* Dark leather background */}
      <LinearGradient
        colors={[Leather.bgDark, Leather.bgLeather, Leather.bgParchment]}
        locations={[0, 0.3, 1]}
        style={StyleSheet.absoluteFill}
      />

      {showAuthPrompt ? (
        <HealthAuthPrompt
          onAuthorize={handleHealthAuthRequest}
          onDismiss={handleHealthAuthDismiss}
        />
      ) : null}

      {/* Toast */}
      <Toast
        visible={toastVisible}
        message={toastMessage}
        type={toastType}
        onHide={() => setToastVisible(false)}
      />

      {/* ============================================================ */}
      {/* HEADER — Leather-bound spine aesthetic */}
      {/* ============================================================ */}
      <Animated.View style={[styles.header, { opacity: headerFade }]}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={22} color={Leather.textSecondary} />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Ionicons name="book" size={22} color={Leather.gold} />
          <Text style={styles.headerTitle}>FIELD DEVICE</Text>
        </View>

        {isAuthenticated ? (
          <TouchableOpacity
            style={styles.settingsButton}
            onPress={handleAccountSettings}
            activeOpacity={0.7}
          >
            <Ionicons name="settings-outline" size={20} color={Leather.gold} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </Animated.View>

      {/* Gold divider */}
      <View style={styles.headerDivider}>
        <View style={styles.headerDividerLine} />
        <Ionicons name="diamond" size={8} color={Leather.gold} />
        <View style={styles.headerDividerLine} />
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 40 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={Leather.gold}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={{ opacity: contentFade }}>

          {/* ============================================================ */}
          {/* VITALS ARCHIVE — Apple Health badge + privacy ledger         */}
          {/* Relocated from settings to the top of this screen per spec   */}
          {/* ============================================================ */}
          <TouchableOpacity
            onPress={() => router.push('/account-settings')}
            activeOpacity={0.85}
            style={styles.vitalsArchiveCard}
          >
            {/* Card glow */}
            <LinearGradient
              colors={['rgba(255, 45, 85, 0.06)', 'rgba(200, 168, 78, 0.04)']}
              style={StyleSheet.absoluteFill}
            />

            {/* Header row */}
            <View style={styles.vitalsArchiveHeader}>
              {/* Apple Health gradient icon */}
              <LinearGradient
                colors={['#4CAF50', '#FF9800', '#FF5722']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.vitalsHealthIcon}
              >
                <Ionicons name="heart" size={18} color="#FFFFFF" />
              </LinearGradient>

              <View style={{ flex: 1 }}>
                <Text style={styles.vitalsArchiveTitle}>VITALS ARCHIVE</Text>
                <Text style={styles.vitalsArchiveSubtitle}>
                  Apple Health · Live Data Pipeline
                </Text>
              </View>

              {/* Live indicator */}
              <View style={styles.vitalsLiveBadge}>
                <View style={[
                  styles.vitalsLiveDot,
                  { backgroundColor: permissionStatus.health ? '#4CD964' : '#FF3B30' },
                ]} />
                <Text style={[
                  styles.vitalsLiveText,
                  { color: permissionStatus.health ? '#4CD964' : '#FF3B30' },
                ]}>
                  {permissionStatus.health ? 'LINKED' : 'REVOKED'}
                </Text>
              </View>
            </View>

            {/* Permission status row */}
            <View style={styles.vitalsStatusRow}>
              {/* Health status */}
              <View style={[
                styles.vitalsStatusChip,
                {
                  borderColor: permissionStatus.health ? 'rgba(255,45,85,0.35)' : 'rgba(255,59,48,0.45)',
                  backgroundColor: permissionStatus.health ? 'rgba(255,45,85,0.1)' : 'rgba(255,59,48,0.12)',
                },
              ]}>
                <Ionicons
                  name={permissionStatus.health ? 'heart' : 'heart-dislike'}
                  size={11}
                  color={permissionStatus.health ? '#FF2D55' : '#FF3B30'}
                />
                <Text style={[styles.vitalsStatusChipText, { color: permissionStatus.health ? '#FF2D55' : '#FF3B30' }]}>
                  {permissionStatus.health ? 'Health Active' : 'Health Revoked'}
                </Text>
              </View>

              {/* Location status */}
              <View style={[
                styles.vitalsStatusChip,
                {
                  borderColor: permissionStatus.location ? 'rgba(90,200,250,0.35)' : 'rgba(255,59,48,0.45)',
                  backgroundColor: permissionStatus.location ? 'rgba(90,200,250,0.1)' : 'rgba(255,59,48,0.12)',
                },
              ]}>
                <Ionicons
                  name={permissionStatus.location ? 'location' : 'location-outline'}
                  size={11}
                  color={permissionStatus.location ? '#5AC8FA' : '#FF3B30'}
                />
                <Text style={[styles.vitalsStatusChipText, { color: permissionStatus.location ? '#5AC8FA' : '#FF3B30' }]}>
                  {permissionStatus.location ? 'Location Active' : 'Location Revoked'}
                </Text>
              </View>

              {/* Motion status */}
              <View style={[
                styles.vitalsStatusChip,
                {
                  borderColor: permissionStatus.motion ? 'rgba(76,217,100,0.35)' : 'rgba(200,168,78,0.25)',
                  backgroundColor: permissionStatus.motion ? 'rgba(76,217,100,0.1)' : 'rgba(200,168,78,0.06)',
                },
              ]}>
                <Ionicons
                  name="timer-outline"
                  size={11}
                  color={permissionStatus.motion ? '#4CD964' : Leather.textMuted}
                />
                <Text style={[styles.vitalsStatusChipText, { color: permissionStatus.motion ? '#4CD964' : Leather.textMuted }]}>
                  {permissionStatus.motion ? 'Motion Active' : 'Motion Off'}
                </Text>
              </View>
            </View>

            {/* Privacy ledger note */}
            <View style={styles.vitalsPrivacyRow}>
              <Ionicons name="lock-closed" size={10} color={Leather.textMuted} />
              <Text style={styles.vitalsPrivacyText}>
                {'Health data stays on-device • Never sold • Tap to manage in Ledger →'}
              </Text>
            </View>
          </TouchableOpacity>

          {/* ============================================================ */}
          {/* OPERATIVE IDENTITY CARD */}
          {/* ============================================================ */}
          <View style={styles.identityCard}>
            <LinearGradient
              colors={['rgba(200, 168, 78, 0.08)', 'rgba(200, 168, 78, 0.02)']}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.identityHeader}>
              <View style={styles.identityAvatar}>
                <Ionicons
                  name={isAuthenticated ? 'shield-checkmark' : 'finger-print'}
                  size={28}
                  color={isAuthenticated ? Leather.gold : Leather.parchment}
                />
              </View>
              <View style={styles.identityInfo}>
                <View style={styles.identityNameRow}>
                  <Text style={styles.identityName}>{operativeName}</Text>
                  {!isAuthenticated ? (
                    <View style={styles.classifiedBadge}>
                      <Text style={styles.classifiedText}>ANONYMOUS</Text>
                    </View>
                  ) : null}
                  {isAuthenticated ? (
                    <View style={styles.verifiedBadge}>
                      <Text style={styles.verifiedText}>VERIFIED</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.identitySubtitle}>
                  {isAuthenticated
                    ? `${user?.email} \u2022 Ledger Sealed`
                    : 'Guest mode \u2022 last 5 reports shown'
                  }
                </Text>
              </View>
            </View>

            {/* Clearance level bar */}
            <View style={styles.clearanceBar}>
              <Text style={styles.clearanceLabel}>CLEARANCE LEVEL</Text>
              <View style={styles.clearanceTrack}>
                <View style={[
                  styles.clearanceFill,
                  { width: isAuthenticated ? '100%' : '40%' },
                  !isAuthenticated && styles.clearanceFillRestricted,
                ]} />
              </View>
              <Text style={styles.clearanceValue}>
                {isAuthenticated ? 'FULL ACCESS' : 'LIMITED \u2022 5 REPORTS'}
              </Text>
            </View>

            {/* Guest: sign-up / sign-in right where the limit is shown */}
            {!isAuthenticated ? (
              <TouchableOpacity
                style={styles.identitySignUp}
                onPress={handleSealLedger}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Create an account or sign in to save all your field reports"
              >
                <LinearGradient
                  colors={[Leather.waxRedLight, Leather.waxRed]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.identitySignUpGradient}
                >
                  <Ionicons name="lock-closed" size={18} color="#E8DCC8" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.identitySignUpTitle}>Create account or sign in</Text>
                    <Text style={styles.identitySignUpSubtitle}>
                      Free {'\u2022'} Saves every field report, not just the last 5
                    </Text>
                  </View>
                  <Ionicons name="arrow-forward" size={18} color="rgba(232, 220, 200, 0.8)" />
                </LinearGradient>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* ============================================================ */}
          {/* AUTHENTICATED: Sync Banner + Activity Dashboard */}
          {/* ============================================================ */}
          {isAuthenticated ? (
            <>
              <View style={styles.syncBanner}>
                <Ionicons name="checkmark-circle" size={14} color={Leather.success} />
                <Text style={styles.syncBannerText}>
                  Ledger sealed \u2022 All field data secured to cloud
                </Text>
              </View>

              {activitySyncReady && effectiveSnapshot ? (
                <View style={styles.fieldSection}>
                  <View style={styles.sectionHeader}>
                    <View style={styles.sectionHeaderLine} />
                    <Text style={styles.sectionLabel}>UNIFIED INTELLIGENCE</Text>
                    <View style={styles.sectionHeaderLine} />
                  </View>
                  <UnifiedActivityDashboard
                    snapshot={effectiveSnapshot}
                    onRefresh={() => syncActivity(true)}
                  />
                </View>
              ) : null}

              {healthAuthorized && metrics ? (
                <View style={styles.fieldSection}>
                  <View style={styles.sectionHeader}>
                    <View style={styles.sectionHeaderLine} />
                    <Text style={styles.sectionLabel}>TODAY&apos;S FIELD REPORT</Text>
                    <View style={styles.sectionHeaderLine} />
                  </View>

                  <View style={styles.metricRow}>
                    <View style={styles.metricCard}>
                      <Ionicons name="footsteps" size={22} color={Leather.gold} />
                      <Text style={styles.metricValue}>{todaySteps.toLocaleString()}</Text>
                      <Text style={styles.metricLabel}>Steps</Text>
                      <View style={styles.metricProgress}>
                        <View style={[styles.metricProgressFill, { width: `${Math.min(100, (todaySteps / stepsGoal) * 100)}%` }]} />
                      </View>
                    </View>
                    <View style={styles.metricCard}>
                      <Ionicons name="navigate" size={22} color={Leather.gold} />
                      <Text style={styles.metricValue}>{todayDistance.toFixed(1)}</Text>
                      <Text style={styles.metricLabel}>Km</Text>
                      <View style={styles.metricProgress}>
                        <View style={[styles.metricProgressFill, { width: `${Math.min(100, (todayDistance / 8) * 100)}%` }]} />
                      </View>
                    </View>
                    <View style={styles.metricCard}>
                      <Ionicons name="flame" size={22} color={Leather.gold} />
                      <Text style={styles.metricValue}>{todayCalories.toLocaleString()}</Text>
                      <Text style={styles.metricLabel}>Cal</Text>
                      <View style={styles.metricProgress}>
                        <View style={[styles.metricProgressFill, { width: `${Math.min(100, (todayCalories / 2500) * 100)}%` }]} />
                      </View>
                    </View>
                  </View>

                  {weeklyHistoryFull.length > 0 ? (
                    <View style={styles.chartContainer}>
                      <InteractiveWeeklyChart
                        data={weeklyHistoryFull.map(day => ({
                          date: day.date,
                          steps: day.steps,
                          distance: day.distance,
                          calories: day.calories,
                        }))}
                        maxValue={maxWeeklySteps}
                      />
                    </View>
                  ) : null}

                  {weeklyHistoryFull.length > 0 ? (
                    <View style={styles.analysisContainer}>
                      <AITacticalAnalysis
                        weeklyMetrics={currentWeekMetrics}
                        previousWeekMetrics={previousWeekMetrics}
                      />
                    </View>
                  ) : null}

                  {weeklyHistoryFull.length > 0 ? (
                    <TrendComparison comparison={weekComparison} />
                  ) : null}

                  {Platform.OS === 'ios' ? (
                    <View style={styles.appleHealthDisclaimer}>
                      <Ionicons name="heart-circle" size={13} color="#FF2D55" />
                      <Text style={styles.appleHealthDisclaimerText}>
                        Data provided by Apple Health
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : null}

          {/* ============================================================ */}
          {/* ANONYMOUS: Quick Stats Summary (from MAID field reports) */}
          {/* ============================================================ */}
          {!isAuthenticated && fieldReports.length > 0 ? (
            <View style={styles.anonStatsCard}>
              <View style={styles.anonStatsRow}>
                <View style={styles.anonStatItem}>
                  <Ionicons name="footsteps" size={20} color={Leather.gold} />
                  <Text style={styles.anonStatValue}>
                    {anonReportTotals.steps.toLocaleString()}
                  </Text>
                  <Text style={styles.anonStatLabel}>Steps Logged</Text>
                </View>
                <View style={styles.anonStatDivider} />
                <View style={styles.anonStatItem}>
                  <Ionicons name="navigate" size={20} color={Leather.gold} />
                  <Text style={styles.anonStatValue}>
                    {anonReportTotals.distance.toFixed(1)}
                  </Text>
                  <Text style={styles.anonStatLabel}>Km Traversed</Text>
                </View>
                <View style={styles.anonStatDivider} />
                <View style={styles.anonStatItem}>
                  <Ionicons name="trophy" size={20} color={Leather.gold} />
                  <Text style={styles.anonStatValue}>
                    {anonReportTotals.missions}
                  </Text>
                  <Text style={styles.anonStatLabel}>Ops Complete</Text>
                </View>
              </View>
            </View>
          ) : null}

          {/* ============================================================ */}
          {/* FIELD REPORTS — The Historical Ledger */}
          {/* ============================================================ */}
          <View style={styles.fieldSection}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLine} />
              <Ionicons name="document-text" size={14} color={Leather.gold} />
              <Text style={styles.sectionLabel}>
                {isAuthenticated ? 'FIELD REPORTS' : 'RECENT FIELD REPORTS'}
              </Text>
              <Ionicons name="document-text" size={14} color={Leather.gold} />
              <View style={styles.sectionHeaderLine} />
            </View>

            {!isAuthenticated ? (
              <View style={styles.reportAccessNote}>
                <Ionicons name="finger-print" size={14} color={Leather.parchment} />
                <Text style={styles.reportAccessText}>
                  Showing last 5 reports
                </Text>
              </View>
            ) : null}

            {isAuthenticated && fieldReports.length > 0 ? (
              <View style={styles.reportAccessNote}>
                <Ionicons name="file-tray-full" size={14} color={Leather.success} />
                <Text style={[styles.reportAccessText, { color: Leather.success }]}>
                  {fieldReports.length} total field {fieldReports.length === 1 ? 'report' : 'reports'} on record
                </Text>
              </View>
            ) : null}

            {fieldReports.length === 0 ? (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="document-text-outline" size={36} color={Leather.textMuted} />
                </View>
                <Text style={styles.emptyTitle}>No Field Reports Filed</Text>
                <Text style={styles.emptyText}>
                  Complete your first field operation to begin your official dossier.
                </Text>
              </View>
            ) : (
              <>
                {(isAuthenticated ? fieldReports : fieldReports.slice(0, 5)).map(
                  (report, index) => renderFieldReport(report, index)
                )}

                {isAuthenticated && fieldReports.length > 20 ? (
                  <TouchableOpacity
                    style={styles.viewAllButton}
                    onPress={() => router.push('/adventure-log')}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="file-tray-full" size={16} color={Leather.gold} />
                    <Text style={styles.viewAllText}>
                      View Full Archive ({fieldReports.length} reports)
                    </Text>
                    <Ionicons name="arrow-forward" size={16} color={Leather.gold} />
                  </TouchableOpacity>
                ) : null}
              </>
            )}
          </View>

          {/* ============================================================ */}
          {/* THE RELIQUARY — Discovered Digital Relics */}
          {/* ============================================================ */}
          <View style={styles.fieldSection}>
            <ReliquarySection relics={discoveredRelics} />
          </View>

          {/* ============================================================ */}
          {/* REGIONAL BESTIARY — Shadow Entities & Solar Anomalies */}
          {/* ============================================================ */}
          <View style={styles.fieldSection}>
            <RegionalBestiary />
          </View>

          {/* ============================================================ */}
          {/* EXPLORER'S JOURNAL — Personal entries + Discovery Stream */}
          {/* ============================================================ */}
          <View style={styles.fieldSection}>
            <ExplorerJournalSection
              prefillContext={{
                steps: metrics?.today.steps,
                weather: undefined,
              }}
            />
          </View>

          {/* ============================================================ */}
          {/* MIST ANALYSIS — Aetheric Spectroscope */}
          {/* ============================================================ */}
          <View style={[styles.fieldSection, { paddingHorizontal: 16, paddingBottom: 4 }]}>
            <TouchableOpacity
              style={mistStyles.mistBtn}
              onPress={() => setShowMistAnalysis(true)}
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={['rgba(27,38,49,0.9)', 'rgba(44,62,80,0.9)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={mistStyles.mistBtnGradient}
              >
                <View style={mistStyles.mistBtnIcon}>
                  <Ionicons name="eye" size={20} color="#2ECC71" />
                </View>
                <View style={mistStyles.mistBtnText}>
                  <Text style={mistStyles.mistBtnTitle}>MIST ANALYSIS</Text>
                  <Text style={mistStyles.mistBtnSub}>Photograph environment for Aetheric reading</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="rgba(212,172,13,0.6)" />
              </LinearGradient>
            </TouchableOpacity>
          </View>

          <MistAnalysisModal
            visible={showMistAnalysis}
            onClose={() => setShowMistAnalysis(false)}
          />

          {/* ============================================================ */}
          {/* SEAL THE LEDGER CTA (Anonymous only) */}
          {/* ============================================================ */}
          {!isAuthenticated ? (
            <Animated.View style={[styles.sealCTAContainer, { transform: [{ scale: sealPulse }] }]}>
              <TouchableOpacity
                style={styles.sealCTA}
                onPress={handleSealLedger}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={[Leather.waxRedLight, Leather.waxRed, '#5C1800']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.sealCTAGradient}
                ><View style={styles.sealCTAIcon}><Ionicons name="lock-closed" size={24} color="#E8DCC8" /></View><View style={styles.sealCTATextContainer}><Text style={styles.sealCTATitle}>Seal the Ledger</Text><Text style={styles.sealCTASubtitle}>Unlock full archive &bull; Secure all field data</Text></View><Ionicons name="arrow-forward" size={22} color="rgba(232, 220, 200, 0.7)" /></LinearGradient>
              </TouchableOpacity>
            </Animated.View>
          ) : null}

          {/* ============================================================ */}
          {/* LIFETIME FIELD STATS (Both auth states) */}
          {/* ============================================================ */}
          <View style={styles.lifetimeCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderLine} />
              <Text style={styles.sectionLabel}>LIFETIME FIELD RECORD</Text>
              <View style={styles.sectionHeaderLine} />
            </View>

            <View style={styles.lifetimeGrid}>
              <View style={styles.lifetimeStat}>
                <Ionicons name="footsteps" size={26} color={Leather.gold} />
                <Text style={styles.lifetimeValue}>
                  {isAuthenticated
                    ? (stats?.totalSteps || 0).toLocaleString()
                    : anonReportTotals.steps > 0
                      ? anonReportTotals.steps.toLocaleString()
                      : '\u2014'
                  }
                </Text>
                <Text style={styles.lifetimeLabel}>Total Steps</Text>
              </View>
              <View style={styles.lifetimeDivider} />
              <View style={styles.lifetimeStat}>
                <Ionicons name="trophy" size={26} color={Leather.gold} />
                <Text style={styles.lifetimeValue}>
                  {isAuthenticated
                    ? (stats?.totalMissions || 0).toString()
                    : anonReportTotals.missions > 0
                      ? anonReportTotals.missions.toString()
                      : '\u2014'
                  }
                </Text>
                <Text style={styles.lifetimeLabel}>Ops Complete</Text>
              </View>
              <View style={styles.lifetimeDivider} />
              <View style={styles.lifetimeStat}>
                <Ionicons name="navigate" size={26} color={Leather.gold} />
                <Text style={styles.lifetimeValue}>
                  {isAuthenticated
                    ? (stats?.totalDistanceKm || 0).toFixed(1)
                    : anonReportTotals.distance > 0
                      ? anonReportTotals.distance.toFixed(1)
                      : '\u2014'
                  }
                </Text>
                <Text style={styles.lifetimeLabel}>Km Traveled</Text>
              </View>
            </View>

            {!isAuthenticated ? (
              <Text style={styles.lifetimeNote}>
                Authorize your ledger to unlock full lifetime records
              </Text>
            ) : null}
          </View>

          {/* Banner ad (renders nothing until consent + SDK are ready) */}
          <AdBanner />

        </Animated.View>
      </ScrollView>
    </View>
  );
}

// ============================================================================
// STYLES — Leather-bound Field Device Aesthetic with Brass & Parchment
// ============================================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Leather.bgDark,
  },
  loadingContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingBrass: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: Leather.cardBorder,
    backgroundColor: Leather.cardBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 14,
    color: Leather.textSecondary,
    fontStyle: 'italic',
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(200, 168, 78, 0.08)',
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Leather.gold,
    letterSpacing: 3,
  },
  settingsButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(200, 168, 78, 0.08)',
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    marginBottom: 8,
    gap: 10,
  },
  headerDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Leather.cardBorder,
  },

  // Scroll
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },

  // ── VITALS ARCHIVE ──────────────────────────────────────────────────────────
  vitalsArchiveCard: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 45, 85, 0.2)',
    backgroundColor: 'rgba(26, 14, 8, 0.9)',
    padding: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#FF2D55', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.18, shadowRadius: 10 },
      android: { elevation: 5 },
    }),
  },
  vitalsArchiveHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  vitalsHealthIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  vitalsArchiveTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: '#E8DCC8',
    letterSpacing: 2,
    marginBottom: 2,
  },
  vitalsArchiveSubtitle: {
    fontSize: 10,
    color: 'rgba(166, 152, 130, 0.8)',
    letterSpacing: 0.3,
  },
  vitalsLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  vitalsLiveDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  vitalsLiveText: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  vitalsStatusRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    marginBottom: 10,
  },
  vitalsStatusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  vitalsStatusChipText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  vitalsPrivacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(200, 168, 78, 0.1)',
  },
  vitalsPrivacyText: {
    flex: 1,
    fontSize: 10,
    color: 'rgba(122, 107, 88, 0.8)',
    lineHeight: 14,
  },

  // Identity Card
  identityCard: {
    backgroundColor: Leather.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    padding: 18,
    marginBottom: 16,
    overflow: 'hidden',
  },
  identityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  identityAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(200, 168, 78, 0.1)',
    borderWidth: 2,
    borderColor: Leather.cardBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  identityInfo: {
    flex: 1,
  },
  identityNameRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  identityName: {
    fontSize: 18,
    fontWeight: '700',
    color: Leather.textPrimary,
    letterSpacing: 0.3,
  },
  classifiedBadge: {
    backgroundColor: 'rgba(212, 197, 160, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(212, 197, 160, 0.25)',
  },
  classifiedText: {
    fontSize: 9,
    fontWeight: '800',
    color: Leather.parchment,
    letterSpacing: 1.5,
  },
  verifiedBadge: {
    backgroundColor: 'rgba(107, 142, 35, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(107, 142, 35, 0.3)',
  },
  verifiedText: {
    fontSize: 9,
    fontWeight: '800',
    color: Leather.success,
    letterSpacing: 1.5,
  },
  identitySubtitle: {
    fontSize: 12,
    color: Leather.textMuted,
  },
  clearanceBar: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Leather.divider,
  },
  clearanceLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: Leather.textMuted,
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  clearanceTrack: {
    height: 4,
    backgroundColor: 'rgba(200, 168, 78, 0.1)',
    borderRadius: 2,
    marginBottom: 4,
    overflow: 'hidden',
  },
  clearanceFill: {
    height: '100%',
    backgroundColor: Leather.gold,
    borderRadius: 2,
  },
  clearanceFillRestricted: {
    backgroundColor: Leather.parchmentDark,
  },
  clearanceValue: {
    fontSize: 10,
    fontWeight: '700',
    color: Leather.gold,
    letterSpacing: 1,
    textAlign: 'right',
  },

  // Section headers
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    gap: 10,
  },
  sectionHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: Leather.divider,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: Leather.gold,
    letterSpacing: 2,
  },

  // Anonymous quick stats card
  anonStatsCard: {
    backgroundColor: Leather.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    padding: 16,
    marginBottom: 16,
  },
  anonStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  anonStatItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  anonStatValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Leather.textPrimary,
    marginTop: 2,
  },
  anonStatLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: Leather.textMuted,
    letterSpacing: 0.3,
  },
  anonStatDivider: {
    width: 1,
    height: 40,
    backgroundColor: Leather.divider,
  },

  // Sync banner
  syncBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(107, 142, 35, 0.1)',
    borderRadius: 8,
    paddingVertical: 8,
    marginBottom: 16,
    gap: 6,
  },
  syncBannerText: {
    fontSize: 12,
    color: Leather.success,
    fontWeight: '500',
  },

  // Field section
  fieldSection: {
    marginBottom: 20,
  },

  // Metric cards
  metricRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  metricCard: {
    flex: 1,
    backgroundColor: Leather.cardBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    padding: 14,
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Leather.textPrimary,
    marginTop: 6,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Leather.textMuted,
    letterSpacing: 0.5,
    marginTop: 2,
    marginBottom: 8,
  },
  metricProgress: {
    width: '100%',
    height: 3,
    backgroundColor: 'rgba(200, 168, 78, 0.1)',
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  metricProgressFill: {
    height: '100%',
    backgroundColor: Leather.gold,
    borderRadius: 1.5,
  },

  // Chart
  chartContainer: {
    marginBottom: 14,
  },
  analysisContainer: {
    marginBottom: 14,
  },

  // Report access note
  reportAccessNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 14,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: Leather.parchmentBg,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(212, 197, 160, 0.1)',
  },
  reportAccessText: {
    fontSize: 11,
    fontWeight: '600',
    color: Leather.parchment,
    letterSpacing: 0.3,
  },

  // ============================================================
  // FIELD REPORT CARD — Brass & Parchment aesthetic
  // ============================================================

  reportCard: {
    backgroundColor: Leather.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    padding: 16,
    marginBottom: 12,
    position: 'relative',
    overflow: 'hidden',
  },
  // Brass corner accents
  reportCornerTL: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 16,
    height: 16,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 14,
    borderColor: Leather.goldGlow,
  },
  reportCornerTR: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 16,
    height: 16,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 14,
    borderColor: Leather.goldGlow,
  },
  reportCornerBL: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    width: 16,
    height: 16,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 14,
    borderColor: Leather.goldGlow,
  },
  reportCornerBR: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 16,
    height: 16,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 14,
    borderColor: Leather.goldGlow,
  },

  reportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  reportSerialBadge: {
    backgroundColor: 'rgba(200, 168, 78, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.25)',
  },
  reportSerialText: {
    fontSize: 10,
    fontWeight: '800',
    color: Leather.gold,
    letterSpacing: 1,
    fontVariant: ['tabular-nums'],
  },
  reportVibeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  reportVibeEmoji: {
    fontSize: 11,
  },
  reportVibeLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
  },
  reportCompletionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: 'rgba(107, 142, 35, 0.12)',
  },
  reportCompletionText: {
    fontSize: 8,
    fontWeight: '700',
    color: Leather.success,
    letterSpacing: 0.8,
  },

  reportTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Leather.textPrimary,
    lineHeight: 21,
    marginBottom: 6,
  },

  // Destination card (real POI details)
  reportDestinationCard: {
    backgroundColor: 'rgba(200, 168, 78, 0.07)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.15)',
    padding: 10,
    marginBottom: 8,
  },
  reportDestTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reportDestIcon: {
    fontSize: 18,
  },
  reportDestNameBlock: {
    flex: 1,
  },
  reportDestName: {
    fontSize: 14,
    fontWeight: '700',
    color: Leather.goldLight,
    letterSpacing: 0.1,
  },
  reportDestCategory: {
    fontSize: 10,
    fontWeight: '700',
    color: Leather.brass,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginTop: 1,
  },
  reportDestAddressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(200, 168, 78, 0.08)',
  },
  reportDestAddress: {
    flex: 1,
    fontSize: 11,
    color: Leather.textMuted,
    fontWeight: '500',
  },

  // Tags row (environment + destination category)
  reportTagsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
    flexWrap: 'wrap',
  },
  reportTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(200, 168, 78, 0.06)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.1)',
  },
  reportTagIcon: {
    fontSize: 11,
  },
  reportTagText: {
    fontSize: 10,
    fontWeight: '600',
    color: Leather.parchmentDark,
    letterSpacing: 0.2,
  },

  reportNarrative: {
    fontSize: 12,
    color: Leather.textSecondary,
    fontStyle: 'italic',
    lineHeight: 18,
    marginBottom: 10,
    paddingLeft: 8,
    borderLeftWidth: 2,
    borderLeftColor: Leather.goldSubtle,
  },

  // Metrics strip
  reportMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(200, 168, 78, 0.06)',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 4,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(200, 168, 78, 0.08)',
  },
  reportMetricItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  reportMetricValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Leather.textPrimary,
  },
  reportMetricUnit: {
    fontSize: 9,
    fontWeight: '600',
    color: Leather.textMuted,
    letterSpacing: 0.3,
  },
  reportMetricDivider: {
    width: 1,
    height: 28,
    backgroundColor: Leather.divider,
  },

  // Footer
  reportFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  reportTimestamp: {
    fontSize: 10,
    color: Leather.textMuted,
  },
  reportTimestampDot: {
    fontSize: 10,
    color: Leather.textMuted,
  },
  reportEnvBadge: {
    fontSize: 8,
    fontWeight: '700',
    color: Leather.parchmentDark,
    letterSpacing: 0.5,
    backgroundColor: 'rgba(212, 197, 160, 0.08)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
    overflow: 'hidden',
  },

  // Reward
  reportReward: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Leather.divider,
  },
  reportRewardText: {
    flex: 1,
    fontSize: 12,
    color: Leather.textSecondary,
    fontStyle: 'italic',
    lineHeight: 17,
  },

  // Guest sign-up button inside the identity card
  identitySignUp: {
    marginTop: 16,
    borderRadius: 12,
    overflow: 'hidden',
  },
  identitySignUpGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  identitySignUpTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#E8DCC8',
  },
  identitySignUpSubtitle: {
    fontSize: 11,
    color: 'rgba(232, 220, 200, 0.7)',
    marginTop: 2,
  },

  // Seal the Ledger CTA
  sealCTAContainer: {
    marginBottom: 20,
  },
  sealCTA: {
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#8B2500',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.5,
        shadowRadius: 20,
      },
      android: { elevation: 10 },
    }),
  },
  sealCTAGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 20,
    gap: 14,
  },
  sealCTAIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(232, 220, 200, 0.1)',
    borderWidth: 1.5,
    borderColor: 'rgba(232, 220, 200, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sealCTATextContainer: {
    flex: 1,
  },
  sealCTATitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#E8DCC8',
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  sealCTASubtitle: {
    fontSize: 12,
    color: 'rgba(232, 220, 200, 0.6)',
  },

  // Lifetime stats
  lifetimeCard: {
    backgroundColor: Leather.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    padding: 18,
    marginBottom: 20,
  },
  lifetimeGrid: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  lifetimeStat: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  lifetimeValue: {
    fontSize: 22,
    fontWeight: '800',
    color: Leather.textPrimary,
    marginTop: 4,
  },
  lifetimeLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Leather.textMuted,
    letterSpacing: 0.3,
  },
  lifetimeDivider: {
    width: 1,
    height: 50,
    backgroundColor: Leather.divider,
  },
  lifetimeNote: {
    fontSize: 11,
    color: Leather.textMuted,
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Leather.divider,
  },

  // View all
  viewAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    borderRadius: 10,
    backgroundColor: 'rgba(200, 168, 78, 0.05)',
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: Leather.gold,
  },

  // Empty state
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(200, 168, 78, 0.06)',
    borderWidth: 1,
    borderColor: Leather.cardBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: Leather.textSecondary,
  },
  emptyText: {
    fontSize: 13,
    color: Leather.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 20,
  },

  // Apple Health attribution disclaimer (shown below daily activity totals)
  appleHealthDisclaimer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Leather.divider,
    paddingHorizontal: 4,
  },
  appleHealthDisclaimerText: {
    fontSize: 11,
    color: Leather.textMuted,
    fontStyle: 'italic',
    letterSpacing: 0.2,
  },
});

// Mist Analysis entry-point button styles
const mistStyles = StyleSheet.create({
  mistBtn: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(46, 204, 113, 0.3)',
  },
  mistBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 14,
  },
  mistBtnIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(46, 204, 113, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(46, 204, 113, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mistBtnText: {
    flex: 1,
  },
  mistBtnTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: '#2ECC71',
  },
  mistBtnSub: {
    fontSize: 10.5,
    color: '#95A5A6',
    marginTop: 2,
    fontStyle: 'italic',
  },
});
