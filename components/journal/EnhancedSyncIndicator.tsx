/**
 * Enhanced Sync Indicator
 * Shows detailed sync status with data source breakdown
 * Maintains glassmorphic aesthetic with smooth animations
 */

import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, FontSizes, Shadows } from '@/constants/theme';
import { ActivitySnapshot } from '@/services/activitySyncManager';

interface EnhancedSyncIndicatorProps {
  snapshot: ActivitySnapshot | null;
  isSyncing: boolean;
}

export const EnhancedSyncIndicator: React.FC<EnhancedSyncIndicatorProps> = ({
  snapshot,
  isSyncing,
}) => {
  const [spinValue] = useState(new Animated.Value(0));

  // Spin animation for syncing state
  useEffect(() => {
    if (isSyncing) {
      Animated.loop(
        Animated.timing(spinValue, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        })
      ).start();
    } else {
      spinValue.setValue(0);
    }
  }, [isSyncing, spinValue]);

  const spin = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  if (!snapshot) {
    return (
      <View style={styles.container}>
        <View style={styles.loadingIndicator}>
          <Ionicons name="hourglass-outline" size={16} color={Colors.text} />
          <Text style={styles.loadingText}>Initializing sync...</Text>
        </View>
      </View>
    );
  }

  const formatLastSync = (date: Date | null): string => {
    if (!date) return 'Never';

    const now = Date.now();
    const syncTime = date.getTime();
    const diffMinutes = Math.floor((now - syncTime) / 60000);

    if (diffMinutes < 1) return 'Just now';
    if (diffMinutes === 1) return '1 minute ago';
    if (diffMinutes < 60) return `${diffMinutes} minutes ago`;

    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours === 1) return '1 hour ago';
    return `${diffHours} hours ago`;
  };

  const hasHealthSync = snapshot.lastHealthSync !== null;
  const hasMissionData = snapshot.missionSteps > 0 || snapshot.activeMissionSteps > 0;

  return (
    <View style={styles.container}>
      {/* Main Sync Status */}
      <View style={styles.mainStatus}>
        {isSyncing ? (
          <>
            <Animated.View style={{ transform: [{ rotate: spin }] }}>
              <Ionicons name="sync" size={14} color={Colors.primary} />
            </Animated.View>
            <Text style={styles.statusText}>Syncing...</Text>
          </>
        ) : (
          <>
            <Ionicons name="checkmark-circle" size={14} color={Colors.primary} />
            <Text style={styles.statusText}>
              Last synced {formatLastSync(snapshot.lastSynced)}
            </Text>
          </>
        )}
      </View>

      {/* Data Source Breakdown */}
      <View style={styles.breakdownContainer}>
        {/* Health App Data */}
        {hasHealthSync && (
          <View style={styles.sourceIndicator}>
            <View style={[styles.sourceDot, { backgroundColor: '#FF6B6B' }]} />
            <Text style={styles.sourceText}>
              Health App: {snapshot.passiveSteps.toLocaleString()}
            </Text>
            <Text style={styles.sourceTime}>
              {formatLastSync(snapshot.lastHealthSync)}
            </Text>
          </View>
        )}

        {/* Mission Data */}
        {hasMissionData && (
          <View style={styles.sourceIndicator}>
            <View style={[styles.sourceDot, { backgroundColor: Colors.accent }]} />
            <Text style={styles.sourceText}>
              Missions: {(snapshot.missionSteps + snapshot.activeMissionSteps).toLocaleString()}
            </Text>
            {snapshot.activeMissionSteps > 0 && (
              <View style={styles.activeChip}>
                <Text style={styles.activeChipText}>LIVE</Text>
              </View>
            )}
          </View>
        )}

        {/* Total */}
        <View style={styles.totalIndicator}>
          <Ionicons name="footsteps" size={14} color={Colors.primary} />
          <Text style={styles.totalText}>
            Total: {snapshot.totalSteps.toLocaleString()} steps
          </Text>
        </View>
      </View>

      {/* Sync Quality Indicator */}
      {!hasHealthSync && (
        <View style={styles.warningBanner}>
          <Ionicons name="information-circle-outline" size={12} color={Colors.accent} />
          <Text style={styles.warningText}>
            Connect Apple Health for automatic tracking
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    ...Shadows.small,
  },
  loadingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
  },
  mainStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  statusText: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    fontWeight: '500',
  },
  breakdownContainer: {
    gap: Spacing.xs,
  },
  sourceIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.xs,
  },
  sourceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sourceText: {
    flex: 1,
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.7,
  },
  sourceTime: {
    fontSize: FontSizes.xs,
    color: Colors.text,
    opacity: 0.5,
  },
  activeChip: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  activeChipText: {
    fontSize: 8,
    color: Colors.white,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  totalIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingTop: Spacing.xs,
    marginTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.05)',
  },
  totalText: {
    fontSize: FontSizes.sm,
    color: Colors.primary,
    fontWeight: '600',
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
    padding: Spacing.xs,
    backgroundColor: 'rgba(255, 111, 0, 0.1)',
    borderRadius: BorderRadius.sm,
  },
  warningText: {
    flex: 1,
    fontSize: FontSizes.xs,
    color: Colors.accent,
    fontWeight: '500',
  },
});
