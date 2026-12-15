/**
 * Trends Analysis Service
 * Provides data analysis utilities for historical activity tracking
 */

import { CompletedMission } from './storage';
import { WeeklyData } from './healthService';

export interface WeekComparison {
  currentWeek: WeeklyMetrics;
  previousWeek: WeeklyMetrics;
  changes: {
    stepsChange: number;
    stepsChangePercent: number;
    distanceChange: number;
    distanceChangePercent: number;
    missionsChange: number;
    caloriesChange: number;
    caloriesChangePercent: number;
  };
}

export interface WeeklyMetrics {
  totalSteps: number;
  totalDistance: number;
  totalCalories: number;
  totalMissions: number;
  avgDailySteps: number;
  avgDailyDistance: number;
  avgDailyCalories: number;
  mostActiveDay: string;
  leastActiveDay: string;
}

/**
 * Calculate weekly metrics from daily data
 */
export const calculateWeeklyMetrics = (
  weekData: WeeklyData[],
  missions: CompletedMission[] = []
): WeeklyMetrics => {
  const totalSteps = weekData.reduce((sum, day) => sum + day.steps, 0);
  const totalDistance = weekData.reduce((sum, day) => sum + day.distance, 0);
  const totalCalories = weekData.reduce((sum, day) => sum + day.calories, 0);

  const avgDailySteps = weekData.length > 0 ? totalSteps / weekData.length : 0;
  const avgDailyDistance = weekData.length > 0 ? totalDistance / weekData.length : 0;
  const avgDailyCalories = weekData.length > 0 ? totalCalories / weekData.length : 0;

  // Find most and least active days
  let mostActiveDay = 'N/A';
  let leastActiveDay = 'N/A';
  let maxSteps = -1;
  let minSteps = Infinity;

  weekData.forEach((day) => {
    if (day.steps > maxSteps) {
      maxSteps = day.steps;
      mostActiveDay = new Date(day.date).toLocaleDateString('en-US', { weekday: 'long' });
    }
    if (day.steps < minSteps && day.steps > 0) {
      minSteps = day.steps;
      leastActiveDay = new Date(day.date).toLocaleDateString('en-US', { weekday: 'long' });
    }
  });

  return {
    totalSteps,
    totalDistance,
    totalCalories,
    totalMissions: missions.length,
    avgDailySteps: Math.round(avgDailySteps),
    avgDailyDistance,
    avgDailyCalories: Math.round(avgDailyCalories),
    mostActiveDay,
    leastActiveDay,
  };
};

/**
 * Compare current week vs previous week
 */
export const compareWeeks = (
  currentWeekData: WeeklyData[],
  previousWeekData: WeeklyData[],
  currentMissions: CompletedMission[] = [],
  previousMissions: CompletedMission[] = []
): WeekComparison => {
  const currentWeek = calculateWeeklyMetrics(currentWeekData, currentMissions);
  const previousWeek = calculateWeeklyMetrics(previousWeekData, previousMissions);

  const stepsChange = currentWeek.totalSteps - previousWeek.totalSteps;
  const stepsChangePercent =
    previousWeek.totalSteps > 0
      ? ((stepsChange / previousWeek.totalSteps) * 100)
      : 0;

  const distanceChange = currentWeek.totalDistance - previousWeek.totalDistance;
  const distanceChangePercent =
    previousWeek.totalDistance > 0
      ? ((distanceChange / previousWeek.totalDistance) * 100)
      : 0;

  const missionsChange = currentWeek.totalMissions - previousWeek.totalMissions;

  const caloriesChange = currentWeek.totalCalories - previousWeek.totalCalories;
  const caloriesChangePercent =
    previousWeek.totalCalories > 0
      ? ((caloriesChange / previousWeek.totalCalories) * 100)
      : 0;

  return {
    currentWeek,
    previousWeek,
    changes: {
      stepsChange,
      stepsChangePercent,
      distanceChange,
      distanceChangePercent,
      missionsChange,
      caloriesChange,
      caloriesChangePercent,
    },
  };
};

/**
 * Get missions completed in the last 7 days
 */
export const getWeeklyMissions = (
  missions: CompletedMission[]
): CompletedMission[] => {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  return missions.filter(
    (mission) => new Date(mission.completedAt) >= sevenDaysAgo
  );
};

/**
 * Get missions from the previous 7 days (8-14 days ago)
 */
export const getPreviousWeekMissions = (
  missions: CompletedMission[]
): CompletedMission[] => {
  const fourteenDaysAgo = new Date();
  fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  return missions.filter((mission) => {
    const missionDate = new Date(mission.completedAt);
    return missionDate >= fourteenDaysAgo && missionDate < sevenDaysAgo;
  });
};

/**
 * Format trend percentage for display
 */
export const formatTrendPercent = (percent: number): string => {
  const sign = percent > 0 ? '+' : '';
  return `${sign}${Math.abs(percent).toFixed(0)}%`;
};

/**
 * Get trend direction and color
 */
export const getTrendIndicator = (
  change: number
): { direction: 'up' | 'down' | 'neutral'; icon: string; color: string } => {
  if (change > 0) {
    return { direction: 'up', icon: 'trending-up', color: '#4CAF50' };
  } else if (change < 0) {
    return { direction: 'down', icon: 'trending-down', color: '#F44336' };
  }
  return { direction: 'neutral', icon: 'remove', color: '#9E9E9E' };
};
