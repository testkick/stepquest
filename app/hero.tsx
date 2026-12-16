/**
 * Hero Dashboard — Stepquest
 *
 * Central gamified view featuring:
 * - World Map aesthetic (Forest Green / Earthy Brown)
 * - Hero avatar with dynamic background (evolves by step progress)
 * - Liquid-animated XP progress bar
 * - Parchment-style stat cards with RPG typography
 * - Quest log with current zone lore
 * - Stamina bar based on daily activity
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Dimensions,
  Platform,
  TextInput,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { WorldBackground, getZone, ZONE_ACCENT } from '@/components/hero/WorldBackground';
import { HeroAvatar } from '@/components/hero/HeroAvatar';
import { LiquidXPBar } from '@/components/hero/LiquidXPBar';
import { HeroStatsCard } from '@/components/hero/HeroStatsCard';
import { QuestLogCard } from '@/components/hero/QuestLogCard';
import { ParchmentCard } from '@/components/hero/ParchmentCard';
import { usePedometer } from '@/hooks/usePedometer';
import { usePlayerProgression } from '@/hooks/usePlayerProgression';
import { useAuth } from '@/contexts/AuthContext';
import { getXPForLevel } from '@/types/progression';
import { stepsToKm } from '@/constants/theme';
import { getOperativeProfile, saveOperativeProfile } from '@/services/dataBackboneService';
import { AdBanner } from '@/components/AdBanner';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const DAILY_GOAL = 10000;
const HERO_SECTION_HEIGHT = SCREEN_HEIGHT * 0.42;

export default function HeroDashboard() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { steps, isAvailable } = usePedometer();
  const { profile, currentLevel, xpProgress, xpForNextLevel, currentXP } = usePlayerProgression();

  const zone = useMemo(() => getZone(steps, DAILY_GOAL), [steps]);
  const accentColor = ZONE_ACCENT[zone] || '#C8A84E';

  // Explorer name (set here; moved out of onboarding)
  const [explorerName, setExplorerName] = useState<string>('');
  const [fitnessGoals, setFitnessGoals] = useState<string>('General Fitness');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    getOperativeProfile()
      .then((p) => {
        setExplorerName(p.operativeName?.trim() || '');
        if (p.fitnessGoals) setFitnessGoals(p.fitnessGoals);
      })
      .catch(() => { /* keep defaults */ });
  }, [user?.id]);

  const handleSaveName = useCallback(async () => {
    const name = nameDraft.trim();
    if (name.length < 2) return;
    setSavingName(true);
    try {
      await saveOperativeProfile(name, fitnessGoals);
      setExplorerName(name);
      setEditingName(false);
    } finally {
      setSavingName(false);
    }
  }, [nameDraft, fitnessGoals]);

  // Derive hero display name
  const heroName = useMemo(() => {
    if (explorerName) return explorerName;
    if (profile?.username) return profile.username;
    if (user?.email) return user.email.split('@')[0];
    return 'Adventurer';
  }, [explorerName, profile, user]);

  // Total stats from profile or defaults
  const totalSteps = profile?.stats?.totalSteps || 0;
  const questsCompleted = profile?.stats?.questsCompleted || 0;
  const currentStreak = profile?.stats?.currentStreak || 0;

  // XP bar: XP progress in current level
  const xpForCurrentLevel = getXPForLevel(currentLevel);
  const xpForNext = getXPForLevel(currentLevel + 1);
  const xpInLevel = (profile?.totalXP || 0) - xpForCurrentLevel;
  const xpNeededForNext = Math.max(1, xpForNext - xpForCurrentLevel);

  const handleBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, []);

  const handleQuestMap = useCallback(() => {
    router.push('/');
  }, []);

  const handleJournal = useCallback(() => {
    router.push('/journal');
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      {/* ── WORLD BACKGROUND ── */}
      <View style={[styles.heroBg, { height: HERO_SECTION_HEIGHT + insets.top }]}>
        <WorldBackground steps={steps} dailyGoal={DAILY_GOAL} />

        {/* Gradient fade to parchment at bottom */}
        <LinearGradient
          colors={['transparent', 'rgba(20,12,5,0.5)', 'rgba(20,12,5,0.85)']}
          style={styles.bgFade}
          start={{ x: 0.5, y: 0.3 }}
          end={{ x: 0.5, y: 1 }}
        />
      </View>

      {/* ── NAV BAR ── */}
      <View style={[styles.navBar, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={handleBack} style={styles.navBtn} hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color="rgba(255,255,255,0.9)" />
        </Pressable>

        <View style={styles.navTitleWrap}>
          <Text style={styles.navTitle}>HERO DASHBOARD</Text>
          <View style={[styles.navTitleUnderline, { backgroundColor: accentColor }]} />
        </View>

        <Pressable onPress={handleJournal} style={styles.navBtn} hitSlop={12}>
          <Ionicons name="book-outline" size={22} color="rgba(255,255,255,0.9)" />
        </Pressable>
      </View>

      {/* ── HERO AVATAR (overlaps background) ── */}
      <View style={[styles.avatarContainer, { top: insets.top + 52 }]}>
        <HeroAvatar level={currentLevel} zone={zone} steps={steps} />
      </View>

      {/* ── SCROLLABLE CONTENT ── */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: HERO_SECTION_HEIGHT - 60 + insets.top, paddingBottom: insets.bottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
      >
        {/* Explorer name */}
        <ParchmentCard style={styles.xpCard} variant="dark">
          <View style={styles.nameRow}>
            <Ionicons name="person-circle-outline" size={22} color="#C8A84E" />
            {editingName ? (
              <>
                <TextInput
                  style={styles.nameInput}
                  value={nameDraft}
                  onChangeText={setNameDraft}
                  placeholder="Your explorer name"
                  placeholderTextColor="rgba(232,220,200,0.4)"
                  autoFocus
                  maxLength={24}
                  returnKeyType="done"
                  onSubmitEditing={handleSaveName}
                  accessibilityLabel="Explorer name"
                />
                <Pressable
                  onPress={handleSaveName}
                  disabled={savingName || nameDraft.trim().length < 2}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Save explorer name"
                >
                  <Text style={[styles.nameAction, nameDraft.trim().length < 2 && { opacity: 0.4 }]}>
                    {savingName ? 'Saving…' : 'Save'}
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <View style={{ flex: 1 }}>
                  <Text style={styles.nameLabel}>EXPLORER NAME</Text>
                  <Text style={styles.nameValue}>{explorerName || 'Not set yet'}</Text>
                </View>
                <Pressable
                  onPress={() => { setNameDraft(explorerName); setEditingName(true); }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={explorerName ? 'Edit explorer name' : 'Set explorer name'}
                >
                  <Text style={styles.nameAction}>{explorerName ? 'Edit' : 'Set'}</Text>
                </Pressable>
              </>
            )}
          </View>
        </ParchmentCard>

        <View style={styles.sectionGap} />

        {/* XP Progress Card */}
        <ParchmentCard style={styles.xpCard} variant="dark">
          <View style={styles.xpCardInner}>
            <View style={styles.xpHeader}>
              <Text style={styles.xpTitle}>✦ EXPERIENCE</Text>
              <Text style={styles.xpSubtitle}>
                {steps.toLocaleString()} steps · {stepsToKm(steps).toFixed(2)} km today
              </Text>
            </View>
            <LiquidXPBar
              progress={xpProgress}
              currentXP={xpInLevel}
              xpForNext={xpNeededForNext}
              level={currentLevel}
            />
          </View>
        </ParchmentCard>

        {/* Spacer */}
        <View style={styles.sectionGap} />

        {/* Hero Stats */}
        <HeroStatsCard
          level={currentLevel}
          totalSteps={totalSteps}
          dailySteps={steps}
          dailyGoal={DAILY_GOAL}
          questsCompleted={questsCompleted}
          currentStreak={currentStreak}
          heroName={heroName}
        />

        {/* Spacer */}
        <View style={styles.sectionGap} />

        {/* Quest Log */}
        <View style={styles.sectionLabelRow}>
          <Text style={styles.sectionLabel}>✦ QUEST LOG</Text>
        </View>
        <QuestLogCard steps={steps} dailyGoal={DAILY_GOAL} zone={zone} />

        {/* Spacer */}
        <View style={styles.sectionGap} />

        {/* Action Buttons */}
        <View style={styles.actionsRow}>
          <Pressable
            onPress={handleQuestMap}
            style={({ pressed }) => [styles.actionBtn, styles.actionBtnPrimary, pressed && styles.actionBtnPressed]}
          >
            <LinearGradient
              colors={['#C8A84E', '#A68A3E']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.actionBtnGradient}
            >
              <Ionicons name="map-outline" size={18} color="#FFF" />
              <Text style={styles.actionBtnText}>QUEST MAP</Text>
            </LinearGradient>
          </Pressable>

          <Pressable
            onPress={handleJournal}
            style={({ pressed }) => [styles.actionBtn, pressed && styles.actionBtnPressed]}
          >
            <View style={styles.actionBtnSecondary}>
              <Ionicons name="stats-chart-outline" size={18} color="#C8A84E" />
              <Text style={[styles.actionBtnText, styles.actionBtnTextSecondary]}>JOURNAL</Text>
            </View>
          </Pressable>
        </View>

        {/* Banner ad (renders nothing until consent + SDK are ready) */}
        <AdBanner />

        {/* Pedometer availability notice */}
        {!isAvailable && Platform.OS !== 'web' && (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              ⚠ Motion sensor unavailable — step tracking limited on this device.
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#1A0E08',
  },

  // Background world
  heroBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  bgFade: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '55%',
  },

  // Nav bar
  navBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 8,
    zIndex: 20,
  },
  navBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  navTitleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  navTitle: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 13,
    color: 'rgba(255,255,255,0.95)',
    letterSpacing: 3,
    fontWeight: '700',
  },
  navTitleUnderline: {
    height: 2,
    width: 40,
    borderRadius: 1,
    marginTop: 3,
    opacity: 0.8,
  },

  // Avatar
  avatarContainer: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 10,
  },

  // Scroll
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    gap: 0,
  },

  // XP Card
  xpCard: {
    marginHorizontal: 16,
  },
  xpCardInner: {
    padding: 16,
    gap: 12,
  },
  xpHeader: {
    gap: 2,
  },
  xpTitle: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 12,
    color: '#3BAAD4',
    letterSpacing: 2.5,
    fontWeight: '700',
  },
  xpSubtitle: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 10,
    color: '#6A8AAA',
    letterSpacing: 0.5,
  },

  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  nameLabel: {
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: '700',
    color: 'rgba(232,220,200,0.55)',
  },
  nameValue: {
    fontSize: 17,
    fontWeight: '700',
    color: '#E8DCC8',
    marginTop: 2,
  },
  nameInput: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    color: '#E8DCC8',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(200,168,78,0.5)',
    paddingVertical: 4,
  },
  nameAction: {
    fontSize: 14,
    fontWeight: '800',
    color: '#C8A84E',
  },
  sectionGap: {
    height: 14,
  },
  sectionLabelRow: {
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  sectionLabel: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 11,
    color: '#C8A84E',
    letterSpacing: 2.5,
    fontWeight: '700',
    textTransform: 'uppercase',
  },

  // Action buttons
  actionsRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    gap: 12,
  },
  actionBtn: {
    flex: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  actionBtnPrimary: {
    shadowColor: '#C8A84E',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 5,
  },
  actionBtnPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.97 }],
  },
  actionBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 10,
  },
  actionBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(200,168,78,0.1)',
    borderWidth: 1.5,
    borderColor: 'rgba(200,168,78,0.45)',
  },
  actionBtnText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 12,
    color: '#FFF',
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  actionBtnTextSecondary: {
    color: '#C8A84E',
  },

  notice: {
    marginHorizontal: 16,
    marginTop: 16,
    backgroundColor: 'rgba(200,100,20,0.15)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(200,100,20,0.3)',
  },
  noticeText: {
    fontFamily: 'SpaceMono-Regular',
    fontSize: 10,
    color: '#D4804A',
    lineHeight: 15,
  },
});
