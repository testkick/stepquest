/**
 * Adventure Log Screen
 * Browse past quest history with mini-map thumbnails and performance data
 *
 * ARCHITECTURE NOTE - Double-Buffered Routes:
 * - List view uses placeholder thumbnails for optimal FlatList performance
 * - Tapping a quest navigates to Quest Summary screen
 * - Quest Summary uses double-buffered route system for seamless map rendering
 * - This prevents performance issues from rendering multiple MapView instances in a list
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RPGTheme, QuestRecord } from '@/types/progression';
import { usePlayerProgression } from '@/hooks/usePlayerProgression';
import { VIBE_CONFIG } from '@/types/mission';

export default function AdventureLogScreen() {
  const insets = useSafeAreaInsets();
  const { questHistory, loadHistory } = usePlayerProgression();
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadHistory();
    setRefreshing(false);
  };

  const handleQuestPress = (quest: QuestRecord) => {
    // Navigate to quest summary with completed quest data
    // Quest Summary screen uses double-buffered routes for seamless map rendering
    try {
      // Parse the routeGeoJSON to get coordinates
      const geoJSON = JSON.parse(quest.routeGeoJSON);
      const coordinates = geoJSON.coordinates || [];

      // Convert GeoJSON coordinates [lng, lat] to RouteCoordinate {latitude, longitude}
      const route = coordinates.map((coord: number[]) => ({
        latitude: coord[1],
        longitude: coord[0],
      }));

      const summaryData = {
        mission: {
          id: quest.questId,
          title: quest.title,
          description: quest.description,
          vibe: quest.vibe,
          stepTarget: quest.steps,
          stepsCompleted: quest.steps,
          rewardText: `${quest.xpEarned} XP earned`,
          durationMinutes: quest.durationMinutes,
        },
        route: route,
        xpEarned: quest.xpEarned,
        leveledUp: quest.levelAfter > quest.levelBefore,
        newLevel: quest.levelAfter,
      };

      router.push({
        pathname: '/quest-summary',
        params: {
          data: JSON.stringify(summaryData),
        },
      });
    } catch (error) {
      console.error('❌ Failed to navigate to quest details:', error);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <LinearGradient
        colors={[RPGTheme.midnight, '#1a1f3a']}
        style={styles.gradient}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            activeOpacity={0.7}
          >
            <Text style={styles.backButtonText}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Adventure Log</Text>
          <View style={styles.backButton} />
        </View>

        {/* Quest List */}
        <FlatList
          data={questHistory}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <QuestHistoryCard quest={item} onPress={() => handleQuestPress(item)} />
          )}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyEmoji}>🗺️</Text>
              <Text style={styles.emptyText}>No quests completed yet</Text>
              <Text style={styles.emptySubtext}>
                Start your first adventure to build your legacy!
              </Text>
            </View>
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={RPGTheme.electric}
            />
          }
        />
      </LinearGradient>
    </View>
  );
}

interface QuestHistoryCardProps {
  quest: QuestRecord;
  onPress: () => void;
}

function QuestHistoryCard({ quest, onPress }: QuestHistoryCardProps) {
  const vibeConfig = VIBE_CONFIG[quest.vibe];
  const completedDate = new Date(quest.completedAt);
  const distanceKm = quest.distance / 1000;

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <BlurView intensity={60} tint="dark" style={styles.cardBlur}>
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.05)', 'rgba(255, 255, 255, 0.02)']}
          style={styles.cardGradient}
        >
          <View style={styles.cardContent}>
            {/* Mini Map Thumbnail */}
            {/* Note: Uses placeholder for list performance. Full route with double-buffered
                rendering is shown when tapping the quest card (navigates to quest-summary) */}
            <View style={styles.miniMap}>
              <View style={[styles.miniMapPlaceholder, { borderColor: vibeConfig.color }]}>
                <Text style={styles.miniMapIcon}>🗺️</Text>
                <Text style={styles.miniMapHint}>Tap to view</Text>
              </View>
            </View>

            {/* Quest Details */}
            <View style={styles.cardDetails}>
              {/* Title and Vibe */}
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {quest.title}
                </Text>
                <View style={[styles.vibeBadge, { backgroundColor: vibeConfig.color }]}>
                  <Text style={styles.vibeBadgeText}>{vibeConfig.emoji}</Text>
                </View>
              </View>

              {/* Stats */}
              <View style={styles.cardStats}>
                <StatBadge icon="🚶" value={quest.steps.toLocaleString()} />
                <StatBadge icon="📏" value={`${distanceKm.toFixed(1)}km`} />
                <StatBadge icon="⚡" value={`+${quest.xpEarned} XP`} color={RPGTheme.xpGold} />
              </View>

              {/* Date */}
              <Text style={styles.cardDate}>
                {completedDate.toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </Text>

              {/* Discovery Badge */}
              {quest.isNewDiscovery && quest.placeDiscovered && (
                <View style={styles.discoveryBadge}>
                  <Text style={styles.discoveryText}>
                    🎯 Discovered: {quest.placeDiscovered}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </LinearGradient>
      </BlurView>
    </TouchableOpacity>
  );
}

interface StatBadgeProps {
  icon: string;
  value: string;
  color?: string;
}

function StatBadge({ icon, value, color = 'white' }: StatBadgeProps) {
  return (
    <View style={styles.statBadge}>
      <Text style={styles.statBadgeIcon}>{icon}</Text>
      <Text style={[styles.statBadgeValue, { color }]}>{value}</Text>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: RPGTheme.glassBorder,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: {
    fontSize: 28,
    color: RPGTheme.electric,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: 'white',
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
  },
  emptyEmoji: {
    fontSize: 64,
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: RPGTheme.glassLight,
    textAlign: 'center',
    paddingHorizontal: 40,
  },
  card: {
    marginBottom: 16,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: RPGTheme.glassBorder,
  },
  cardBlur: {
    overflow: 'hidden',
  },
  cardGradient: {
    padding: 16,
  },
  cardContent: {
    flexDirection: 'row',
  },
  miniMap: {
    width: 80,
    height: 80,
    marginRight: 12,
  },
  miniMapPlaceholder: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniMapIcon: {
    fontSize: 32,
    marginBottom: 4,
  },
  miniMapHint: {
    fontSize: 9,
    color: 'rgba(255, 255, 255, 0.6)',
    fontWeight: '600',
  },
  cardDetails: {
    flex: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: 'bold',
    color: 'white',
    marginRight: 8,
  },
  vibeBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vibeBadgeText: {
    fontSize: 14,
  },
  cardStats: {
    flexDirection: 'row',
    marginBottom: 8,
    gap: 8,
  },
  statBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statBadgeIcon: {
    fontSize: 12,
    marginRight: 4,
  },
  statBadgeValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  cardDate: {
    fontSize: 11,
    color: RPGTheme.glassLight,
    marginBottom: 4,
  },
  discoveryBadge: {
    backgroundColor: 'rgba(0, 212, 255, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: RPGTheme.electric,
    marginTop: 4,
  },
  discoveryText: {
    fontSize: 11,
    color: RPGTheme.electric,
    fontWeight: '600',
  },
});
