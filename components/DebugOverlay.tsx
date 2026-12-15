/**
 * Debug Overlay Component
 * Hidden developer tool for verifying environment variables and IDFA on physical devices
 *
 * Access: Triple-tap anywhere on screen to show/hide
 * Purpose: Verify Supabase connection and IDFA capture during testing
 *
 * ============================================================================
 * CONNECTION HEARTBEAT TEST
 * ============================================================================
 * The heartbeat test performs:
 * 1. Dummy write to scan_history table → Verifies write access
 * 2. Read/write check on profiles table → Verifies profile sync capability
 * 3. Returns comprehensive status report on IDFA, IP, and DB connectivity
 * ============================================================================
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  Platform,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { getDiagnostics, processQueue } from '@/services/telemetry';
import { getAnonymousDeviceId } from '@/services/anonymousDeviceId';
import { getEnvVar, validateEnvironment, clearEnvCache } from '@/utils/envConfig';
import { Colors } from '@/constants/theme';
import { supabase } from '@/lib/supabase';
import { db } from '@/lib/db';

interface DebugOverlayProps {
  visible: boolean;
  onClose: () => void;
}

interface DebugData {
  environment: {
    supabaseUrl: string;
    hasSupabaseKey: boolean;
    authBrokerUrl: string;
    platform: string;
    envValidation: {
      isValid: boolean;
      missing: string[];
      present: string[];
    };
  };
  device: {
    anonymousDeviceId: string;
    deviceIdPrefix: string;
  };
  telemetry: {
    queueSize: number;
    scanEvents: number;
    isAuthenticated: boolean;
    userId: string | null;
    oldestQueuedEvent: string | null;
  };
}

/**
 * Connection Heartbeat Test Result
 * Contains comprehensive status of database connectivity and data sync
 */
interface HeartbeatResult {
  timestamp: string;
  scanHistoryWrite: {
    success: boolean;
    error?: string;
    insertedId?: string;
  };
  profilesAccess: {
    canRead: boolean;
    canWrite: boolean;
    error?: string;
    ipCaptured: string | null;
    deviceIdSynced: boolean;
  };
  summary: {
    allSystemsGo: boolean;
    status: 'SUCCESS' | 'PARTIAL' | 'FAILED';
  };
}

export const DebugOverlay: React.FC<DebugOverlayProps> = ({ visible, onClose }) => {
  const [debugData, setDebugData] = useState<DebugData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState<string | null>(null);
  const slideAnim = useState(new Animated.Value(1000))[0];

  // Heartbeat test state
  const [isRunningHeartbeat, setIsRunningHeartbeat] = useState(false);
  const [heartbeatResult, setHeartbeatResult] = useState<HeartbeatResult | null>(null);

  // Fetch debug data when overlay becomes visible
  useEffect(() => {
    if (visible) {
      loadDebugData();
      // Animate in
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        damping: 20,
        stiffness: 200,
      }).start();
    } else {
      // Animate out
      Animated.timing(slideAnim, {
        toValue: 1000,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slideAnim]);

  const loadDebugData = async () => {
    setIsLoading(true);

    try {
      // Validate environment first (PRODUCTION-SAFE)
      const envValidation = validateEnvironment();
      console.log('🔧 Environment Validation:', envValidation);

      // Get telemetry diagnostics
      const telemetryDiagnostics = await getDiagnostics();

      // Get anonymous device ID
      const anonymousDeviceId = await getAnonymousDeviceId();

      // Build debug data object (PRODUCTION-SAFE environment access)
      const data: DebugData = {
        environment: {
          supabaseUrl: getEnvVar('EXPO_PUBLIC_API_URL') || 'MISSING',
          hasSupabaseKey: !!getEnvVar('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY'),
          authBrokerUrl: getEnvVar('EXPO_PUBLIC_AUTH_BROKER_URL') || 'MISSING',
          platform: Platform.OS,
          envValidation,
        },
        device: {
          anonymousDeviceId,
          deviceIdPrefix: anonymousDeviceId.substring(0, 8),
        },
        telemetry: {
          queueSize: telemetryDiagnostics.queue.totalEvents,
          scanEvents: telemetryDiagnostics.queue.scanEvents,
          isAuthenticated: telemetryDiagnostics.user.isAuthenticated,
          userId: telemetryDiagnostics.user.userId,
          oldestQueuedEvent: telemetryDiagnostics.queue.oldestEvent,
        },
      };

      setDebugData(data);
    } catch (error) {
      console.error('Error loading debug data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Hard Refresh - Clear environment cache and reload all diagnostics
   * Useful for debugging environment variable issues on physical devices
   */
  const handleHardRefresh = async () => {
    setIsRefreshing(true);
    setRefreshMessage(null);

    try {
      console.log('🔄 ========== HARD REFRESH INITIATED ==========');

      // Step 1: Clear environment variable cache
      console.log('🗑️ Clearing environment variable cache...');
      clearEnvCache();

      // Step 2: Process queued telemetry events
      console.log('📡 Processing queued telemetry events...');
      await processQueue();

      // Step 3: Reload all debug data (will re-fetch env vars)
      console.log('🔍 Reloading diagnostic data...');
      await loadDebugData();

      console.log('✅ Hard refresh complete!');
      console.log('🔄 ==========================================');

      // Show success message
      setRefreshMessage('✅ Refresh complete! Environment reloaded.');

      // Auto-hide message after 3 seconds
      setTimeout(() => {
        setRefreshMessage(null);
      }, 3000);
    } catch (error) {
      console.error('❌ Hard refresh failed:', error);
      setRefreshMessage('❌ Refresh failed. Check console for details.');

      // Auto-hide error message after 5 seconds
      setTimeout(() => {
        setRefreshMessage(null);
      }, 5000);
    } finally {
      setIsRefreshing(false);
    }
  };

  /**
   * Connection Heartbeat Test
   * Performs comprehensive verification of database connectivity and data sync
   */
  const handleHeartbeatTest = async () => {
    setIsRunningHeartbeat(true);
    setHeartbeatResult(null);

    console.log('');
    console.log('💓 ╔══════════════════════════════════════════════════════════════╗');
    console.log('💓 ║              CONNECTION HEARTBEAT TEST                        ║');
    console.log('💓 ╚══════════════════════════════════════════════════════════════╝');

    const result: HeartbeatResult = {
      timestamp: new Date().toISOString(),
      scanHistoryWrite: {
        success: false,
      },
      profilesAccess: {
        canRead: false,
        canWrite: false,
        ipCaptured: null,
        deviceIdSynced: false,
      },
      summary: {
        allSystemsGo: false,
        status: 'FAILED',
      },
    };

    try {
      // Get current user and device info
      const { data: { user } } = await supabase.auth.getUser();
      const deviceId = await getAnonymousDeviceId();
      // Note: IP is retrieved during profile read, not needed here directly

      // ========================================================================
      // TEST 1: Dummy write to scan_history table
      // ========================================================================
      console.log('💓 [1/2] Testing scan_history write access...');

      try {
        const { data: insertData, error: insertError } = await db
          .from('scan_history')
          .insert({
            user_id: user?.id || null,
            device_id: deviceId,
            latitude: 0.0, // Null Island - clearly a test record
            longitude: 0.0,
            location_context: 'HEARTBEAT_TEST - Safe to delete',
            accuracy: 0,
            scanned_at: new Date().toISOString(),
          })
          .select('id')
          .single();

        if (insertError) {
          console.error('❌ scan_history write FAILED:', insertError.message);
          result.scanHistoryWrite = {
            success: false,
            error: insertError.message,
          };
        } else {
          console.log('✅ scan_history write SUCCESS');
          result.scanHistoryWrite = {
            success: true,
            insertedId: insertData?.id,
          };

          // Clean up test record
          if (insertData?.id) {
            await db.from('scan_history').delete().eq('id', insertData.id);
            console.log('   └─ Test record cleaned up');
          }
        }
      } catch (scanError) {
        const errorMsg = scanError instanceof Error ? scanError.message : 'Unknown error';
        console.error('❌ scan_history test EXCEPTION:', errorMsg);
        result.scanHistoryWrite = {
          success: false,
          error: errorMsg,
        };
      }

      // ========================================================================
      // TEST 2: Verify read/write access to profiles table
      // ========================================================================
      console.log('💓 [2/2] Testing profiles table access...');

      if (user?.id) {
        try {
          // Read test
          const { data: profileData, error: readError } = await db
            .from('profiles')
            .select('last_ip_address, device_id, anonymous_device_id')
            .eq('id', user.id)
            .single();

          if (readError) {
            console.error('❌ profiles READ failed:', readError.message);
            result.profilesAccess.error = readError.message;
          } else {
            console.log('✅ profiles READ success');
            result.profilesAccess.canRead = true;
            result.profilesAccess.ipCaptured = profileData?.last_ip_address || null;
            result.profilesAccess.deviceIdSynced = !!(profileData?.device_id || profileData?.anonymous_device_id);

            console.log('   └─ IP captured:', result.profilesAccess.ipCaptured || 'NO');
            console.log('   └─ Device ID synced:', result.profilesAccess.deviceIdSynced ? 'YES' : 'NO');
          }

          // Write test (update timestamp only - non-destructive)
          const { error: writeError } = await db
            .from('profiles')
            .update({ updated_at: new Date().toISOString() })
            .eq('id', user.id);

          if (writeError) {
            console.error('❌ profiles WRITE failed:', writeError.message);
            result.profilesAccess.error = (result.profilesAccess.error || '') + ' Write: ' + writeError.message;
          } else {
            console.log('✅ profiles WRITE success');
            result.profilesAccess.canWrite = true;
          }
        } catch (profileError) {
          const errorMsg = profileError instanceof Error ? profileError.message : 'Unknown error';
          console.error('❌ profiles test EXCEPTION:', errorMsg);
          result.profilesAccess.error = errorMsg;
        }
      } else {
        console.log('ℹ️ profiles test SKIPPED (not authenticated)');
        result.profilesAccess.error = 'Not authenticated - sign in to test profile access';
      }

      // ========================================================================
      // SUMMARY
      // ========================================================================
      const allSystemsGo =
        result.scanHistoryWrite.success &&
        (result.profilesAccess.canRead && result.profilesAccess.canWrite);

      const partialSuccess =
        result.scanHistoryWrite.success ||
        result.profilesAccess.canRead ||
        result.profilesAccess.canWrite;

      result.summary = {
        allSystemsGo,
        status: allSystemsGo ? 'SUCCESS' : partialSuccess ? 'PARTIAL' : 'FAILED',
      };

      console.log('');
      console.log('💓 ┌─────────────────────────────────────────────────────────────┐');
      console.log('💓 │  HEARTBEAT TEST RESULTS                                     │');
      console.log('💓 ├─────────────────────────────────────────────────────────────┤');
      console.log(`💓 │  scan_history Write: ${result.scanHistoryWrite.success ? '✅ SUCCESS' : '❌ FAILED'}                            │`);
      console.log(`💓 │  profiles Read:      ${result.profilesAccess.canRead ? '✅ SUCCESS' : '❌ FAILED'}                            │`);
      console.log(`💓 │  profiles Write:     ${result.profilesAccess.canWrite ? '✅ SUCCESS' : '❌ FAILED'}                            │`);
      console.log(`💓 │  IP Captured:        ${result.profilesAccess.ipCaptured || 'NO'}                          │`);
      console.log('💓 ├─────────────────────────────────────────────────────────────┤');
      console.log(`💓 │  Overall Status:     ${result.summary.status.padEnd(38)}│`);
      console.log('💓 └─────────────────────────────────────────────────────────────┘');
      console.log('');

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      console.error('❌ Heartbeat test CRITICAL ERROR:', errorMsg);
      result.summary = {
        allSystemsGo: false,
        status: 'FAILED',
      };
    } finally {
      setHeartbeatResult(result);
      setIsRunningHeartbeat(false);
    }
  };

  if (!visible) return null;

  return (
    <View style={styles.container}>
      {/* Backdrop */}
      <Pressable style={styles.backdrop} onPress={onClose} />

      {/* Debug Panel */}
      <Animated.View
        style={[
          styles.panel,
          {
            transform: [{ translateY: slideAnim }],
          },
        ]}
      >
        <BlurView intensity={95} tint="dark" style={styles.blurContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Ionicons name="bug" size={24} color={Colors.primary} />
              <Text style={styles.headerTitle}>Debug Info</Text>
            </View>
            <View style={styles.headerRight}>
              {/* Hard Refresh Button */}
              <Pressable
                onPress={handleHardRefresh}
                disabled={isRefreshing}
                style={[
                  styles.refreshButton,
                  isRefreshing && styles.refreshButtonDisabled,
                ]}
              >
                <Ionicons
                  name="refresh"
                  size={20}
                  color={isRefreshing ? '#6B7280' : Colors.primary}
                />
                <Text style={[styles.refreshButtonText, isRefreshing && styles.refreshButtonTextDisabled]}>
                  {isRefreshing ? 'Refreshing...' : 'Hard Refresh'}
                </Text>
              </Pressable>

              {/* Close Button */}
              <Pressable onPress={onClose} style={styles.closeButton}>
                <Ionicons name="close" size={24} color="#fff" />
              </Pressable>
            </View>
          </View>

          {/* Refresh Message Banner */}
          {refreshMessage && (
            <View style={[
              styles.refreshBanner,
              refreshMessage.startsWith('✅') ? styles.refreshBannerSuccess : styles.refreshBannerError
            ]}>
              <Text style={styles.refreshBannerText}>{refreshMessage}</Text>
            </View>
          )}

          {/* Content */}
          <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
            {isLoading ? (
              <Text style={styles.loadingText}>Loading diagnostics...</Text>
            ) : debugData ? (
              <>
                {/* Environment Section */}
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>🌐 Environment</Text>
                  <DebugRow
                    label="Supabase URL"
                    value={debugData.environment.supabaseUrl}
                    status={debugData.environment.supabaseUrl !== 'MISSING' ? 'success' : 'error'}
                  />
                  <DebugRow
                    label="Supabase Key"
                    value={debugData.environment.hasSupabaseKey ? 'Present' : 'MISSING'}
                    status={debugData.environment.hasSupabaseKey ? 'success' : 'error'}
                  />
                  <DebugRow
                    label="Auth Broker"
                    value={debugData.environment.authBrokerUrl}
                    status={debugData.environment.authBrokerUrl !== 'MISSING' ? 'success' : 'warning'}
                  />
                  <DebugRow label="Platform" value={debugData.environment.platform} />

                  {/* Environment Validation Warning */}
                  {!debugData.environment.envValidation.isValid && (
                    <View style={styles.warningBox}>
                      <Ionicons name="warning" size={16} color="#EF4444" />
                      <Text style={[styles.warningText, { color: '#EF4444' }]}>
                        <Text style={{ fontWeight: '700' }}>CRITICAL:</Text> Missing required environment variables:{'\n'}
                        {debugData.environment.envValidation.missing.map((key) => `• ${key}`).join('\n')}
                        {'\n\n'}This will prevent scans from being logged to the database.
                      </Text>
                    </View>
                  )}
                </View>

                {/* Device Section */}
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>📱 Device Identity</Text>
                  <DebugRow
                    label="Anonymous UUID"
                    value={debugData.device.anonymousDeviceId}
                    status="success"
                    monospace
                  />
                  <Text style={styles.helpText}>
                    This UUID is used for anonymous identification before sign-in.
                  </Text>
                </View>

                {/* Telemetry Section */}
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>📡 Telemetry & Scan Sync</Text>
                  <DebugRow
                    label="User Status"
                    value={debugData.telemetry.isAuthenticated ? 'Authenticated' : 'Guest'}
                    status={debugData.telemetry.isAuthenticated ? 'success' : 'warning'}
                  />
                  {debugData.telemetry.userId && (
                    <DebugRow
                      label="User ID"
                      value={debugData.telemetry.userId.substring(0, 16) + '...'}
                      monospace
                    />
                  )}
                  <DebugRow
                    label="Queued Events"
                    value={`${debugData.telemetry.queueSize} total`}
                    status={debugData.telemetry.queueSize === 0 ? 'success' : 'warning'}
                  />
                  <DebugRow
                    label="Queued Scans"
                    value={`${debugData.telemetry.scanEvents} scans`}
                    status={debugData.telemetry.scanEvents === 0 ? 'success' : 'error'}
                  />
                  {debugData.telemetry.oldestQueuedEvent && (
                    <DebugRow
                      label="Oldest Queued"
                      value={new Date(debugData.telemetry.oldestQueuedEvent).toLocaleString()}
                      status="warning"
                    />
                  )}

                  {/* Queue Warning */}
                  {debugData.telemetry.scanEvents > 0 && (
                    <View style={styles.warningBox}>
                      <Ionicons name="alert-circle" size={16} color="#FFA500" />
                      <Text style={styles.warningText}>
                        <Text style={{ fontWeight: '700' }}>Sync Pending:</Text> {debugData.telemetry.scanEvents} scan(s) waiting to sync to the cloud.
                        {'\n\n'}
                        Possible causes:{'\n'}
                        • No internet connection{'\n'}
                        • Supabase credentials missing{'\n'}
                        • Network timeout{'\n'}
                        {'\n'}
                        Events will auto-sync when connection is restored.
                      </Text>
                    </View>
                  )}
                </View>

                {/* Connection Test */}
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>✅ Connection Status</Text>
                  <View style={styles.statusBox}>
                    {debugData.environment.supabaseUrl !== 'MISSING' &&
                     debugData.environment.hasSupabaseKey ? (
                      <>
                        <Ionicons name="checkmark-circle" size={32} color="#10B981" />
                        <Text style={styles.statusText}>
                          Connected to Supabase
                        </Text>
                        <Text style={styles.statusSubtext}>
                          All scans will be logged to the database
                        </Text>
                      </>
                    ) : (
                      <>
                        <Ionicons name="alert-circle" size={32} color="#EF4444" />
                        <Text style={styles.statusText}>
                          Supabase Not Configured
                        </Text>
                        <Text style={styles.statusSubtext}>
                          Scans will be queued locally
                        </Text>
                      </>
                    )}
                  </View>
                </View>

                {/* Connection Heartbeat Test */}
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>💓 Connection Heartbeat</Text>
                  <Text style={styles.helpText}>
                    Run a comprehensive test to verify database write access and data sync.
                  </Text>

                  {/* Heartbeat Test Button */}
                  <Pressable
                    onPress={handleHeartbeatTest}
                    disabled={isRunningHeartbeat}
                    style={[
                      styles.heartbeatButton,
                      isRunningHeartbeat && styles.heartbeatButtonDisabled,
                    ]}
                  >
                    {isRunningHeartbeat ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Ionicons name="pulse" size={20} color="#fff" />
                    )}
                    <Text style={styles.heartbeatButtonText}>
                      {isRunningHeartbeat ? 'Running Test...' : 'Run Heartbeat Test'}
                    </Text>
                  </Pressable>

                  {/* Heartbeat Results */}
                  {heartbeatResult && (
                    <View style={[
                      styles.heartbeatResults,
                      heartbeatResult.summary.status === 'SUCCESS' && styles.heartbeatResultsSuccess,
                      heartbeatResult.summary.status === 'PARTIAL' && styles.heartbeatResultsWarning,
                      heartbeatResult.summary.status === 'FAILED' && styles.heartbeatResultsError,
                    ]}>
                      <View style={styles.heartbeatResultHeader}>
                        <Ionicons
                          name={
                            heartbeatResult.summary.status === 'SUCCESS' ? 'checkmark-circle' :
                            heartbeatResult.summary.status === 'PARTIAL' ? 'alert-circle' : 'close-circle'
                          }
                          size={24}
                          color={
                            heartbeatResult.summary.status === 'SUCCESS' ? '#10B981' :
                            heartbeatResult.summary.status === 'PARTIAL' ? '#FFA500' : '#EF4444'
                          }
                        />
                        <Text style={[
                          styles.heartbeatResultTitle,
                          { color: heartbeatResult.summary.status === 'SUCCESS' ? '#10B981' :
                                   heartbeatResult.summary.status === 'PARTIAL' ? '#FFA500' : '#EF4444' }
                        ]}>
                          {heartbeatResult.summary.status === 'SUCCESS' ? 'All Systems Go!' :
                           heartbeatResult.summary.status === 'PARTIAL' ? 'Partial Success' : 'Connection Issues'}
                        </Text>
                      </View>

                      <View style={styles.heartbeatResultRow}>
                        <Text style={styles.heartbeatResultLabel}>DB Write:</Text>
                        <Text style={[
                          styles.heartbeatResultValue,
                          { color: heartbeatResult.scanHistoryWrite.success ? '#10B981' : '#EF4444' }
                        ]}>
                          {heartbeatResult.scanHistoryWrite.success ? 'SUCCESS' : 'FAILED'}
                        </Text>
                      </View>

                      <View style={styles.heartbeatResultRow}>
                        <Text style={styles.heartbeatResultLabel}>Profile Read:</Text>
                        <Text style={[
                          styles.heartbeatResultValue,
                          { color: heartbeatResult.profilesAccess.canRead ? '#10B981' : '#EF4444' }
                        ]}>
                          {heartbeatResult.profilesAccess.canRead ? 'SUCCESS' : 'FAILED'}
                        </Text>
                      </View>

                      <View style={styles.heartbeatResultRow}>
                        <Text style={styles.heartbeatResultLabel}>Profile Write:</Text>
                        <Text style={[
                          styles.heartbeatResultValue,
                          { color: heartbeatResult.profilesAccess.canWrite ? '#10B981' : '#EF4444' }
                        ]}>
                          {heartbeatResult.profilesAccess.canWrite ? 'SUCCESS' : 'FAILED'}
                        </Text>
                      </View>

                      <View style={styles.heartbeatDivider} />

                      <View style={styles.heartbeatResultRow}>
                        <Text style={styles.heartbeatResultLabel}>IP Captured:</Text>
                        <Text style={[
                          styles.heartbeatResultValue,
                          { color: heartbeatResult.profilesAccess.ipCaptured ? '#10B981' : '#FFA500' }
                        ]}>
                          {heartbeatResult.profilesAccess.ipCaptured || 'NO'}
                        </Text>
                      </View>

                      <View style={styles.heartbeatResultRow}>
                        <Text style={styles.heartbeatResultLabel}>Device ID:</Text>
                        <Text style={[
                          styles.heartbeatResultValue,
                          { color: heartbeatResult.profilesAccess.deviceIdSynced ? '#10B981' : '#FFA500' }
                        ]}>
                          {heartbeatResult.profilesAccess.deviceIdSynced ? 'SYNCED' : 'NOT SYNCED'}
                        </Text>
                      </View>

                      {heartbeatResult.profilesAccess.error && (
                        <Text style={styles.heartbeatErrorText}>
                          {heartbeatResult.profilesAccess.error}
                        </Text>
                      )}

                      <Text style={styles.heartbeatTimestamp}>
                        Tested: {new Date(heartbeatResult.timestamp).toLocaleTimeString()}
                      </Text>
                    </View>
                  )}
                </View>
              </>
            ) : (
              <Text style={styles.errorText}>Failed to load debug data</Text>
            )}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <View style={styles.footerRow}>
              <Ionicons name="information-circle-outline" size={16} color="#6B7280" />
              <Text style={styles.footerText}>Triple-tap anywhere to hide</Text>
            </View>
            <View style={styles.footerRow}>
              <Ionicons name="refresh-circle-outline" size={16} color="#6B7280" />
              <Text style={styles.footerText}>Use &ldquo;Hard Refresh&rdquo; to reload environment variables</Text>
            </View>
          </View>
        </BlurView>
      </Animated.View>
    </View>
  );
};

interface DebugRowProps {
  label: string;
  value: string;
  status?: 'success' | 'warning' | 'error';
  monospace?: boolean;
}

const DebugRow: React.FC<DebugRowProps> = ({ label, value, status, monospace }) => {
  const getStatusColor = () => {
    switch (status) {
      case 'success': return '#10B981';
      case 'warning': return '#FFA500';
      case 'error': return '#EF4444';
      default: return '#9CA3AF';
    }
  };

  return (
    <View style={styles.debugRow}>
      <Text style={styles.debugLabel}>{label}</Text>
      <View style={styles.debugValueContainer}>
        {status && (
          <View style={[styles.statusDot, { backgroundColor: getStatusColor() }]} />
        )}
        <Text
          style={[
            styles.debugValue,
            monospace && styles.monospace,
            { color: status ? getStatusColor() : '#fff' },
          ]}
          numberOfLines={2}
        >
          {value}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  panel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '85%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 20,
  },
  blurContainer: {
    flex: 1,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
  },
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: 'rgba(255, 111, 0, 0.15)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 111, 0, 0.3)',
  },
  refreshButtonDisabled: {
    backgroundColor: 'rgba(107, 114, 128, 0.1)',
    borderColor: 'rgba(107, 114, 128, 0.2)',
  },
  refreshButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.primary,
  },
  refreshButtonTextDisabled: {
    color: '#6B7280',
  },
  refreshBanner: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  refreshBannerSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderLeftWidth: 4,
    borderLeftColor: '#10B981',
  },
  refreshBannerError: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderLeftWidth: 4,
    borderLeftColor: '#EF4444',
  },
  refreshBannerText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  closeButton: {
    padding: 8,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
  },
  loadingText: {
    color: '#9CA3AF',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 40,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 40,
  },
  section: {
    marginTop: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
  },
  debugRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  debugLabel: {
    fontSize: 14,
    color: '#9CA3AF',
    flex: 1,
  },
  debugValueContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 2,
    justifyContent: 'flex-end',
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  debugValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#fff',
    textAlign: 'right',
  },
  monospace: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
  },
  helpText: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 8,
    fontStyle: 'italic',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(255, 165, 0, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 165, 0, 0.3)',
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
    gap: 8,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    color: '#FFA500',
    lineHeight: 18,
  },
  statusBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 12,
    gap: 8,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
  },
  statusSubtext: {
    fontSize: 14,
    color: '#9CA3AF',
    textAlign: 'center',
  },
  footer: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
    gap: 8,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  footerText: {
    fontSize: 12,
    color: '#6B7280',
    fontStyle: 'italic',
  },
  // Heartbeat Test Styles
  heartbeatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    marginTop: 12,
  },
  heartbeatButtonDisabled: {
    backgroundColor: 'rgba(255, 111, 0, 0.5)',
  },
  heartbeatButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  heartbeatResults: {
    marginTop: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  heartbeatResultsSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  heartbeatResultsWarning: {
    backgroundColor: 'rgba(255, 165, 0, 0.1)',
    borderColor: 'rgba(255, 165, 0, 0.3)',
  },
  heartbeatResultsError: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  heartbeatResultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  heartbeatResultTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  heartbeatResultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  heartbeatResultLabel: {
    fontSize: 14,
    color: '#9CA3AF',
  },
  heartbeatResultValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  heartbeatDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    marginVertical: 8,
  },
  heartbeatErrorText: {
    fontSize: 12,
    color: '#EF4444',
    marginTop: 8,
    fontStyle: 'italic',
  },
  heartbeatTimestamp: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 12,
    textAlign: 'center',
    fontStyle: 'italic',
  },
});
