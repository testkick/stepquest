/**
 * Quest Success Summary Screen
 * Displays completed quest details with route map and stats
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Share,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RPGTheme } from '@/types/progression';
import { CompletedMission, RouteCoordinate } from '@/types/mission';
import { validateRoute, calculateBoundingBox } from '@/utils/geospatialValidation';
import { validateRouteForRendering } from '@/utils/routeValidation';
import { useDoubleBufferedRoute } from '@/hooks/useDoubleBufferedRoute';
import MapView, { Polyline, PROVIDER_GOOGLE } from '@/components/MapLib';

export default function QuestSummaryScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();

  const [summaryData, setSummaryData] = useState<{
    mission: CompletedMission;
    route: RouteCoordinate[];
    xpEarned: number;
    leveledUp: boolean;
    newLevel?: number;
  } | null>(null);

  // Double-buffered route for seamless map rendering
  const completedRoute = useDoubleBufferedRoute({
    routeId: 'quest-summary-route',
    minCoordinates: 2,
    debug: __DEV__,
  });

  useEffect(() => {
    // Parse data from route params
    try {
      if (params.data) {
        const parsed = JSON.parse(params.data as string);
        setSummaryData(parsed);
      }
    } catch (error) {
      console.error('❌ Failed to parse quest summary data:', error);
    }
  }, [params]);

  // Update buffered route when summary data loads
  useEffect(() => {
    if (summaryData?.route && summaryData.route.length > 1) {
      const routeCoords = summaryData.route.map(coord => ({
        latitude: coord.latitude,
        longitude: coord.longitude,
      }));

      completedRoute.updateRoute(routeCoords, {
        color: '#FF6F00',
        width: 4,
        zIndex: 1,
      });
    } else {
      completedRoute.clearRoute();
    }
  }, [summaryData, completedRoute]);

  if (!summaryData) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  const { mission, route, xpEarned, leveledUp, newLevel } = summaryData;

  // Validate route for map rendering
  const routeValidation = validateRoute(route);
  const boundingBox = routeValidation.isValid
    ? calculateBoundingBox(routeValidation.validCoordinates!)
    : null;

  // Calculate stats
  const distanceKm = (mission.stepsCompleted * 0.762) / 1000;
  const duration = mission.durationMinutes;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <LinearGradient
        colors={[RPGTheme.midnight, '#1a1f3a']}
        style={styles.gradient}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>Quest Complete! 🎉</Text>
            <Text style={styles.subtitle}>{mission.title}</Text>
          </View>

          {/* XP Earned Display */}
          <View style={styles.xpCard}>
            <LinearGradient
              colors={[RPGTheme.xpGold, '#FFA500']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.xpGradient}
            >
              <BlurView intensity={30} tint="dark" style={styles.xpBlur}>
                <Text style={styles.xpLabel}>XP Earned</Text>
                <Text style={styles.xpValue}>+{xpEarned}</Text>
                {leveledUp && (
                  <Text style={styles.levelUpBadge}>
                    🎊 Level {newLevel} Reached!
                  </Text>
                )}
              </BlurView>
            </LinearGradient>
          </View>

          {/* Route Map with TRUE Double-Buffered Route Overlay Swap */}
          {boundingBox && (completedRoute.activeRoute || completedRoute.backgroundRoute) && Platform.OS !== 'web' && (
            <View style={styles.mapContainer}>
              <MapView
                style={styles.map}
                provider={PROVIDER_GOOGLE}
                initialRegion={{
                  latitude: (boundingBox.minLat + boundingBox.maxLat) / 2,
                  longitude: (boundingBox.minLng + boundingBox.maxLng) / 2,
                  latitudeDelta: (boundingBox.maxLat - boundingBox.minLat) * 1.3,
                  longitudeDelta: (boundingBox.maxLng - boundingBox.minLng) * 1.3,
                }}
                scrollEnabled={true}
                zoomEnabled={true}
                rotateEnabled={false}
                pitchEnabled={false}
              >
                {/* Background route - Previous route (lower z-index) */}
                {completedRoute.backgroundRoute &&
                 validateRouteForRendering(
                   completedRoute.backgroundRoute.coordinates,
                   2,
                   'quest-summary-bg'
                 ).isValid && (
                  <Polyline
                    key={completedRoute.backgroundRoute.id}
                    coordinates={completedRoute.backgroundRoute.coordinates}
                    strokeColor={completedRoute.backgroundRoute.color}
                    strokeWidth={completedRoute.backgroundRoute.width}
                    lineCap="round"
                    lineJoin="round"
                    zIndex={completedRoute.backgroundRoute.zIndex}
                  />
                )}
                {/* Active route - Current route (higher z-index, renders on top) */}
                {completedRoute.activeRoute &&
                 validateRouteForRendering(
                   completedRoute.activeRoute.coordinates,
                   2,
                   'quest-summary-active'
                 ).isValid && (
                  <Polyline
                    key={completedRoute.activeRoute.id}
                    coordinates={completedRoute.activeRoute.coordinates}
                    strokeColor={completedRoute.activeRoute.color}
                    strokeWidth={completedRoute.activeRoute.width}
                    lineCap="round"
                    lineJoin="round"
                    zIndex={completedRoute.activeRoute.zIndex}
                  />
                )}
              </MapView>
              <View style={styles.mapOverlay}>
                <Text style={styles.mapOverlayText}>
                  {routeValidation.validCoordinates?.length} points tracked
                </Text>
              </View>
            </View>
          )}
          {/* Fallback for web */}
          {boundingBox && Platform.OS === 'web' && (
            <View style={styles.mapContainer}>
              <View style={styles.mapPlaceholder}>
                <Text style={styles.mapText}>📍 Route Map</Text>
                <Text style={styles.mapSubtext}>
                  {routeValidation.validCoordinates?.length} points tracked
                </Text>
                <Text style={styles.mapSubtext}>
                  (Map view available on mobile)
                </Text>
              </View>
            </View>
          )}

          {/* Stats Grid */}
          <View style={styles.statsContainer}>
            <StatCard
              icon="🚶"
              label="Steps"
              value={mission.stepsCompleted.toLocaleString()}
              color={RPGTheme.electric}
            />
            <StatCard
              icon="📏"
              label="Distance"
              value={`${distanceKm.toFixed(2)} km`}
              color={RPGTheme.levelPurple}
            />
            <StatCard
              icon="⏱️"
              label="Duration"
              value={`${duration} min`}
              color={RPGTheme.xpGold}
            />
            <StatCard
              icon="⚡"
              label="Pace"
              value={`${(duration / distanceKm).toFixed(1)} min/km`}
              color={RPGTheme.success}
            />
          </View>

          {/* Description */}
          <View style={styles.descriptionCard}>
            <Text style={styles.descriptionLabel}>Quest Description</Text>
            <Text style={styles.descriptionText}>{mission.description}</Text>
          </View>

          {/* Reward */}
          {mission.rewardText && (
            <View style={styles.rewardCard}>
              <Text style={styles.rewardLabel}>🎁 Reward</Text>
              <Text style={styles.rewardText}>{mission.rewardText}</Text>
            </View>
          )}

          {/* Action Buttons */}
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.shareButton}
              activeOpacity={0.8}
              onPress={async () => {
                try {
                  await Share.share({
                    message: `I just completed "${mission.title}" on Stepquest! 🏆\n\n` +
                      `🚶 Steps: ${mission.stepsCompleted.toLocaleString()}\n` +
                      `⏱ Duration: ${mission.durationMinutes} min\n` +
                      `⚡ XP Earned: ${xpEarned}\n` +
                      (leveledUp ? `🎉 Leveled up to ${newLevel}!\n` : '') +
                      `\n#Stepquest #FitnessRPG`,
                  });
                } catch {
                  // User cancelled or share failed — non-critical
                }
              }}
            >
              <Text style={styles.shareButtonText}>📤 Share</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.continueButton}
              activeOpacity={0.8}
              onPress={() => router.back()}
            >
              <LinearGradient
                colors={[RPGTheme.electric, RPGTheme.levelPurple]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.continueGradient}
              >
                <Text style={styles.continueText}>Continue</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </LinearGradient>
    </View>
  );
}

interface StatCardProps {
  icon: string;
  label: string;
  value: string;
  color: string;
}

function StatCard({ icon, label, value, color }: StatCardProps) {
  return (
    <View style={[styles.statCard, { borderColor: color }]}>
      <Text style={styles.statIcon}>{icon}</Text>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  gradient: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: RPGTheme.midnight,
  },
  loadingText: {
    fontSize: 18,
    color: 'white',
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 18,
    color: RPGTheme.electric,
    textAlign: 'center',
  },
  xpCard: {
    marginBottom: 24,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: RPGTheme.xpGold,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
  },
  xpGradient: {
    padding: 2,
  },
  xpBlur: {
    padding: 24,
    alignItems: 'center',
    borderRadius: 14,
  },
  xpLabel: {
    fontSize: 14,
    color: 'white',
    opacity: 0.8,
    marginBottom: 8,
  },
  xpValue: {
    fontSize: 48,
    fontWeight: 'bold',
    color: 'white',
  },
  levelUpBadge: {
    fontSize: 16,
    fontWeight: 'bold',
    color: RPGTheme.levelPurple,
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: 'rgba(168, 85, 247, 0.2)',
    borderRadius: 12,
  },
  mapContainer: {
    marginBottom: 24,
    borderRadius: 16,
    overflow: 'hidden',
    height: 200,
    position: 'relative',
  },
  map: {
    flex: 1,
    borderRadius: 16,
  },
  mapOverlay: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  mapOverlayText: {
    fontSize: 12,
    color: 'white',
    fontWeight: '600',
    textAlign: 'center',
  },
  mapPlaceholder: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: RPGTheme.glassBorder,
  },
  mapText: {
    fontSize: 24,
    color: 'white',
    marginBottom: 8,
  },
  mapSubtext: {
    fontSize: 12,
    color: RPGTheme.glassLight,
    marginBottom: 4,
  },
  statsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 24,
    gap: 12,
  },
  statCard: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    borderWidth: 2,
  },
  statIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  statValue: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: RPGTheme.glassLight,
  },
  descriptionCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: RPGTheme.glassBorder,
  },
  descriptionLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    color: RPGTheme.electric,
    marginBottom: 8,
  },
  descriptionText: {
    fontSize: 14,
    color: 'white',
    lineHeight: 20,
  },
  rewardCard: {
    backgroundColor: 'rgba(255, 215, 0, 0.1)',
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: RPGTheme.xpGold,
  },
  rewardLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    color: RPGTheme.xpGold,
    marginBottom: 8,
  },
  rewardText: {
    fontSize: 14,
    color: 'white',
    lineHeight: 20,
  },
  actions: {
    gap: 12,
  },
  shareButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: RPGTheme.glassBorder,
  },
  shareButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: 'white',
  },
  continueButton: {
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: RPGTheme.electric,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
  },
  continueGradient: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  continueText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: 'white',
    letterSpacing: 1,
  },
});
