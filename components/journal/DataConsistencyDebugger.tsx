/**
 * Data Consistency Debugger
 * Development tool to verify activity sync is working correctly
 * Shows raw data from all sources for comparison
 */

import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, FontSizes } from '@/constants/theme';
import { ActivitySnapshot } from '@/services/activitySyncManager';

interface DataConsistencyDebuggerProps {
  snapshot: ActivitySnapshot | null;
  onSync?: () => void;
}

export const DataConsistencyDebugger: React.FC<DataConsistencyDebuggerProps> = ({
  snapshot,
  onSync,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  if (!snapshot) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>⚠️ No Snapshot Available</Text>
        <Text style={styles.subtitle}>Activity sync not initialized</Text>
      </View>
    );
  }

  // Calculate consistency metrics
  const expectedTotal = snapshot.passiveSteps + snapshot.missionSteps + snapshot.activeMissionSteps;
  const actualTotal = snapshot.totalSteps;
  const isConsistent = Math.abs(expectedTotal - actualTotal) < 10; // Allow 10 step tolerance

  const healthRaw = snapshot.healthDataRaw?.steps || 0;
  const healthDiff = healthRaw - actualTotal;

  return (
    <View style={styles.container}>
      {/* Header */}
      <TouchableOpacity
        style={styles.header}
        onPress={() => setIsExpanded(!isExpanded)}
        activeOpacity={0.7}
      >
        <View style={styles.headerLeft}>
          <Ionicons
            name={isConsistent ? 'checkmark-circle' : 'warning'}
            size={20}
            color={isConsistent ? '#4CAF50' : '#FF6B6B'}
          />
          <Text style={styles.title}>Data Consistency</Text>
        </View>
        <Ionicons
          name={isExpanded ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={Colors.text}
        />
      </TouchableOpacity>

      {/* Status Indicator */}
      {!isExpanded && (
        <View style={styles.quickStatus}>
          <Text style={[styles.statusText, isConsistent && styles.statusTextSuccess]}>
            {isConsistent ? '✓ Consistent' : '⚠ Inconsistency Detected'}
          </Text>
        </View>
      )}

      {/* Expanded Debug View */}
      {isExpanded && (
        <ScrollView style={styles.debugContent} showsVerticalScrollIndicator={false}>
          {/* Consistency Check */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Consistency Check</Text>
            <View style={styles.debugRow}>
              <Text style={styles.debugLabel}>Expected Total:</Text>
              <Text style={styles.debugValue}>{expectedTotal.toLocaleString()}</Text>
            </View>
            <View style={styles.debugRow}>
              <Text style={styles.debugLabel}>Actual Total:</Text>
              <Text style={[styles.debugValue, !isConsistent && styles.debugValueError]}>
                {actualTotal.toLocaleString()}
              </Text>
            </View>
            {!isConsistent && (
              <View style={styles.warningBox}>
                <Ionicons name="warning" size={16} color="#FF6B6B" />
                <Text style={styles.warningText}>
                  Delta: {Math.abs(expectedTotal - actualTotal)} steps
                </Text>
              </View>
            )}
          </View>

          {/* Data Breakdown */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Data Breakdown</Text>
            <View style={styles.debugRow}>
              <Text style={styles.debugLabel}>Passive Steps:</Text>
              <Text style={styles.debugValue}>{snapshot.passiveSteps.toLocaleString()}</Text>
            </View>
            <View style={styles.debugRow}>
              <Text style={styles.debugLabel}>Mission Steps:</Text>
              <Text style={styles.debugValue}>{snapshot.missionSteps.toLocaleString()}</Text>
            </View>
            <View style={styles.debugRow}>
              <Text style={styles.debugLabel}>Active Mission:</Text>
              <Text style={styles.debugValue}>{snapshot.activeMissionSteps.toLocaleString()}</Text>
            </View>
            <View style={[styles.debugRow, styles.debugRowTotal]}>
              <Text style={[styles.debugLabel, styles.debugLabelBold]}>Total Steps:</Text>
              <Text style={[styles.debugValue, styles.debugValueBold]}>
                {snapshot.totalSteps.toLocaleString()}
              </Text>
            </View>
          </View>

          {/* Health App Comparison */}
          {snapshot.healthDataRaw && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Health App Raw Data</Text>
              <View style={styles.debugRow}>
                <Text style={styles.debugLabel}>Health Steps:</Text>
                <Text style={styles.debugValue}>{healthRaw.toLocaleString()}</Text>
              </View>
              <View style={styles.debugRow}>
                <Text style={styles.debugLabel}>Health Distance:</Text>
                <Text style={styles.debugValue}>
                  {snapshot.healthDataRaw.distance.toFixed(2)} km
                </Text>
              </View>
              <View style={styles.debugRow}>
                <Text style={styles.debugLabel}>Health Calories:</Text>
                <Text style={styles.debugValue}>{snapshot.healthDataRaw.calories}</Text>
              </View>
              <View style={styles.debugRow}>
                <Text style={styles.debugLabel}>Difference:</Text>
                <Text
                  style={[
                    styles.debugValue,
                    healthDiff !== 0 && styles.debugValueWarning,
                  ]}
                >
                  {healthDiff > 0 ? '+' : ''}
                  {healthDiff} steps
                </Text>
              </View>
            </View>
          )}

          {/* Sync Status */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Sync Status</Text>
            <View style={styles.debugRow}>
              <Text style={styles.debugLabel}>Last Synced:</Text>
              <Text style={styles.debugValue}>
                {formatTimestamp(snapshot.lastSynced)}
              </Text>
            </View>
            {snapshot.lastHealthSync && (
              <View style={styles.debugRow}>
                <Text style={styles.debugLabel}>Last Health Sync:</Text>
                <Text style={styles.debugValue}>
                  {formatTimestamp(snapshot.lastHealthSync)}
                </Text>
              </View>
            )}
            <View style={styles.debugRow}>
              <Text style={styles.debugLabel}>Pending Sync:</Text>
              <Text style={styles.debugValue}>
                {snapshot.hasPendingSync ? 'Yes' : 'No'}
              </Text>
            </View>
          </View>

          {/* Actions */}
          {onSync && (
            <TouchableOpacity style={styles.syncButton} onPress={onSync} activeOpacity={0.7}>
              <Ionicons name="refresh" size={18} color={Colors.white} />
              <Text style={styles.syncButtonText}>Force Sync</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      )}
    </View>
  );
};

const formatTimestamp = (date: Date): string => {
  const now = Date.now();
  const syncTime = date.getTime();
  const diffSeconds = Math.floor((now - syncTime) / 1000);

  if (diffSeconds < 60) return `${diffSeconds}s ago`;
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  return `${Math.floor(diffSeconds / 3600)}h ago`;
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    borderWidth: 2,
    borderColor: '#FFB74D',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: '#FFF3E0',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  title: {
    fontSize: FontSizes.md,
    fontWeight: '700',
    color: Colors.text,
  },
  subtitle: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.6,
  },
  quickStatus: {
    padding: Spacing.sm,
    backgroundColor: '#FFF8F0',
  },
  statusText: {
    fontSize: FontSizes.sm,
    color: '#FF6B6B',
    fontWeight: '600',
    textAlign: 'center',
  },
  statusTextSuccess: {
    color: '#4CAF50',
  },
  debugContent: {
    maxHeight: 400,
    padding: Spacing.md,
  },
  section: {
    marginBottom: Spacing.lg,
  },
  sectionTitle: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: Spacing.sm,
  },
  debugRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  debugRowTotal: {
    marginTop: Spacing.xs,
    paddingTop: Spacing.sm,
    borderTopWidth: 2,
    borderTopColor: Colors.primary,
    borderBottomWidth: 0,
  },
  debugLabel: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    opacity: 0.7,
  },
  debugLabelBold: {
    fontWeight: '700',
    opacity: 1,
  },
  debugValue: {
    fontSize: FontSizes.sm,
    color: Colors.text,
    fontWeight: '600',
  },
  debugValueBold: {
    fontSize: FontSizes.md,
    fontWeight: '800',
  },
  debugValueError: {
    color: '#FF6B6B',
  },
  debugValueWarning: {
    color: '#FFB74D',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
    padding: Spacing.sm,
    backgroundColor: '#FFEBEE',
    borderRadius: BorderRadius.sm,
  },
  warningText: {
    flex: 1,
    fontSize: FontSizes.xs,
    color: '#FF6B6B',
    fontWeight: '600',
  },
  syncButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.primary,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    marginTop: Spacing.md,
  },
  syncButtonText: {
    fontSize: FontSizes.md,
    color: Colors.white,
    fontWeight: '600',
  },
});
