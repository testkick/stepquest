/**
 * ============================================================================
 * 📖 EXPLORER'S JOURNAL SECTION
 * ============================================================================
 *
 * Renders the personal journal entries + global Discovery Stream inside
 * the Field Journal screen. Allows publishing entries and adding
 * Encouragement Seals to other explorers' posts.
 *
 * Palette: Oxford Blue / Aetheric Green / Burnished Brass
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import {
  JournalEntry,
  CreateJournalEntryInput,
  getMyJournalEntries,
  getDiscoveryStream,
  createJournalEntry,
  publishEntry,
  addEncouragementSeal,
  removeEncouragementSeal,
  deleteJournalEntry,
  generateAethericScribeEntry,
  getCurrentTimeOfDay,
} from '@/services/journalService';

// ─── Design tokens ────────────────────────────────────────────────────────────
const C = {
  oxford: '#1B2631',
  oxfordCard: 'rgba(27, 38, 49, 0.95)',
  oxfordLight: '#2C3E50',
  aethericGreen: '#2ECC71',
  aethericDark: '#27AE60',
  aethericGlow: 'rgba(46, 204, 113, 0.12)',
  brass: '#D4AC0D',
  brassLight: '#F0C830',
  brassGlow: 'rgba(212, 172, 13, 0.15)',
  brassBorder: 'rgba(212, 172, 13, 0.3)',
  textPrimary: '#E8F8F5',
  textSecondary: '#95A5A6',
  textMuted: '#566573',
  cardBorder: 'rgba(212, 172, 13, 0.2)',
  divider: 'rgba(212, 172, 13, 0.1)',
} as const;

type TabId = 'mine' | 'stream';

// ============================================================================
// SEAL TYPES
// ============================================================================

const SEAL_TYPES = [
  { id: 'standard', icon: '🔱', label: 'Expedition Seal' },
  { id: 'brave', icon: '⚔️', label: 'Bravery Mark' },
  { id: 'pioneer', icon: '🧭', label: 'Pioneer Token' },
  { id: 'aetheric', icon: '✨', label: 'Aetheric Blessing' },
];

// ============================================================================
// ENTRY CARD
// ============================================================================

interface EntryCardProps {
  entry: JournalEntry;
  isOwn: boolean;
  onEncourage: (entry: JournalEntry) => void;
  onPublish?: (entry: JournalEntry) => void;
  onDelete?: (entry: JournalEntry) => void;
}

function EntryCard({ entry, isOwn, onEncourage, onPublish, onDelete }: EntryCardProps) {
  const scaleVal = useSharedValue(1);
  const sealStyle = useAnimatedStyle(() => ({ transform: [{ scale: scaleVal.value }] }));

  const handleSealPress = () => {
    scaleVal.value = withSpring(0.85, { stiffness: 400 }, () => {
      scaleVal.value = withSpring(1, { stiffness: 200 });
    });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onEncourage(entry);
  };

  const timeStr = new Date(entry.created_at).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const timeOfDayIcon: Record<string, string> = {
    morning: '🌅',
    afternoon: '☀️',
    evening: '🌆',
    night: '🌙',
  };

  return (
    <Animated.View entering={FadeInDown.duration(350)} style={styles.entryCard}>
      {entry.ai_generated && (
        <View style={styles.aiTag}>
          <Ionicons name="sparkles" size={9} color={C.aethericGreen} />
          <Text style={styles.aiTagText}>AETHERIC SCRIBE</Text>
        </View>
      )}

      {/* Title row */}
      <View style={styles.entryTitleRow}>
        <Text style={styles.entryTitle} numberOfLines={2}>{entry.title}</Text>
        {entry.time_of_day ? (
          <Text style={styles.timeIcon}>{timeOfDayIcon[entry.time_of_day] ?? '🕐'}</Text>
        ) : null}
      </View>

      {/* Meta row */}
      <View style={styles.entryMeta}>
        {entry.location_name ? (
          <View style={styles.metaChip}>
            <Ionicons name="location-outline" size={10} color={C.brass} />
            <Text style={styles.metaChipText} numberOfLines={1}>{entry.location_name}</Text>
          </View>
        ) : null}
        {entry.step_count > 0 ? (
          <View style={styles.metaChip}>
            <Ionicons name="footsteps-outline" size={10} color={C.brass} />
            <Text style={styles.metaChipText}>{entry.step_count.toLocaleString()} steps</Text>
          </View>
        ) : null}
        <Text style={styles.entryDate}>{timeStr}</Text>
      </View>

      {/* Body preview */}
      <Text style={styles.entryBody} numberOfLines={3}>{entry.body_text}</Text>

      {/* Actions */}
      <View style={styles.entryActions}>
        {/* Encouragement seal */}
        {!isOwn && (
          <Animated.View style={sealStyle}>
            <TouchableOpacity
              style={[
                styles.sealBtn,
                entry.has_my_encouragement && styles.sealBtnActive,
              ]}
              onPress={handleSealPress}
              activeOpacity={0.8}
            >
              <Ionicons
                name={entry.has_my_encouragement ? 'shield' : 'shield-outline'}
                size={14}
                color={entry.has_my_encouragement ? C.aethericGreen : C.textSecondary}
              />
              <Text style={[
                styles.sealBtnText,
                entry.has_my_encouragement && { color: C.aethericGreen },
              ]}>
                {entry.encouragement_count > 0 ? entry.encouragement_count.toString() : 'SEAL'}
              </Text>
            </TouchableOpacity>
          </Animated.View>
        )}

        {isOwn && !entry.is_published && onPublish ? (
          <TouchableOpacity
            style={styles.publishBtn}
            onPress={() => onPublish(entry)}
            activeOpacity={0.8}
          >
            <Ionicons name="globe-outline" size={13} color={C.aethericGreen} />
            <Text style={styles.publishBtnText}>PUBLISH</Text>
          </TouchableOpacity>
        ) : null}

        {isOwn && entry.is_published ? (
          <View style={styles.publishedBadge}>
            <Ionicons name="checkmark-circle" size={12} color={C.aethericGreen} />
            <Text style={styles.publishedText}>PUBLISHED</Text>
          </View>
        ) : null}

        {isOwn && onDelete ? (
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => onDelete(entry)}
            activeOpacity={0.7}
          >
            <Ionicons name="trash-outline" size={14} color={C.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>
    </Animated.View>
  );
}

// ============================================================================
// COMPOSE MODAL
// ============================================================================

interface ComposeModalProps {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  initialTitle?: string;
  initialBody?: string;
  prefillContext?: {
    location?: string;
    steps?: number;
    weather?: string;
    milestoneType?: string;
  };
}

function ComposeModal({
  visible,
  onClose,
  onSaved,
  initialTitle,
  initialBody,
  prefillContext,
}: ComposeModalProps) {
  const [title, setTitle] = useState(initialTitle ?? '');
  const [body, setBody] = useState(initialBody ?? '');
  const [location, setLocation] = useState(prefillContext?.location ?? '');
  const [isPublished, setIsPublished] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    if (visible) {
      setTitle(initialTitle ?? '');
      setBody(initialBody ?? '');
      setLocation(prefillContext?.location ?? '');
    }
  }, [visible, initialTitle, initialBody, prefillContext]);

  const handleGenerateWithAI = async () => {
    setIsGenerating(true);
    try {
      const result = await generateAethericScribeEntry({
        locationName: location || 'an unnamed district',
        stepCount: prefillContext?.steps ?? 0,
        weatherCondition: prefillContext?.weather ?? 'overcast with Aetheric interference',
        timeOfDay: getCurrentTimeOfDay(),
        milestoneType: prefillContext?.milestoneType ?? 'daily_goal',
      });

      if (result) {
        setTitle(result.title);
        setBody(result.body);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else {
        Alert.alert('Scribe Unavailable', 'The Aetheric Scribe could not compose an entry right now.');
      }
    } catch (err) {
      console.error('[ComposeModal] AI generation error:', err);
      Alert.alert('Scribe Error', 'The Aetheric Scribe encountered an anomaly.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!title.trim() || !body.trim()) {
      Alert.alert('Incomplete Entry', 'Please provide both a title and entry text before sealing.');
      return;
    }

    setIsSaving(true);
    try {
      const input: CreateJournalEntryInput = {
        title: title.trim(),
        body_text: body.trim(),
        location_name: location.trim() || undefined,
        step_count: prefillContext?.steps,
        weather_condition: prefillContext?.weather,
        time_of_day: getCurrentTimeOfDay(),
        is_published: isPublished,
        ai_generated: body === initialBody,
        milestone_type: prefillContext?.milestoneType,
      };

      const entry = await createJournalEntry(input);
      if (entry) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onSaved();
        onClose();
      } else {
        Alert.alert('Seal Failed', 'The entry could not be saved. Check your connection and try again.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={compStyles.overlay}>
        <View style={compStyles.sheet}>
          <LinearGradient colors={['#1B2631', '#243342']} style={StyleSheet.absoluteFill} />

          <View style={compStyles.header}>
            <Text style={compStyles.headerTitle}>NEW JOURNAL ENTRY</Text>
            <TouchableOpacity onPress={onClose} style={compStyles.closeBtn} activeOpacity={0.7}>
              <Ionicons name="close" size={22} color={C.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={compStyles.brassRule} />

          <ScrollView contentContainerStyle={compStyles.body} showsVerticalScrollIndicator={false}>
            {/* AI Generate button */}
            <TouchableOpacity
              style={compStyles.aiBtn}
              onPress={handleGenerateWithAI}
              activeOpacity={0.85}
              disabled={isGenerating}
            >
              {isGenerating ? (
                <ActivityIndicator size="small" color={C.aethericGreen} />
              ) : (
                <Ionicons name="sparkles" size={16} color={C.aethericGreen} />
              )}
              <Text style={compStyles.aiBtnText}>
                {isGenerating ? 'SCRIBE IS WRITING…' : 'SUMMON AETHERIC SCRIBE'}
              </Text>
            </TouchableOpacity>

            <View style={compStyles.orRow}>
              <View style={compStyles.orLine} />
              <Text style={compStyles.orText}>or write manually</Text>
              <View style={compStyles.orLine} />
            </View>

            <Text style={compStyles.fieldLabel}>TITLE</Text>
            <TextInput
              style={compStyles.input}
              value={title}
              onChangeText={setTitle}
              placeholder="Entry title…"
              placeholderTextColor={C.textMuted}
              maxLength={80}
            />

            <Text style={compStyles.fieldLabel}>ENTRY</Text>
            <TextInput
              style={[compStyles.input, compStyles.bodyInput]}
              value={body}
              onChangeText={setBody}
              placeholder="Record your expedition observations…"
              placeholderTextColor={C.textMuted}
              multiline
              maxLength={1000}
              textAlignVertical="top"
            />

            <Text style={compStyles.fieldLabel}>LOCATION (optional)</Text>
            <TextInput
              style={compStyles.input}
              value={location}
              onChangeText={setLocation}
              placeholder="Where were you exploring?"
              placeholderTextColor={C.textMuted}
              maxLength={60}
            />

            {/* Publish toggle */}
            <TouchableOpacity
              style={compStyles.publishRow}
              onPress={() => {
                setIsPublished(!isPublished);
                Haptics.selectionAsync();
              }}
              activeOpacity={0.8}
            >
              <View style={[compStyles.toggle, isPublished && compStyles.toggleActive]}>
                <Ionicons
                  name={isPublished ? 'globe' : 'globe-outline'}
                  size={14}
                  color={isPublished ? C.oxford : C.textSecondary}
                />
              </View>
              <View>
                <Text style={compStyles.publishLabel}>
                  {isPublished ? 'Will appear in Discovery Stream' : 'Private entry'}
                </Text>
                <Text style={compStyles.publishSub}>
                  {isPublished
                    ? 'Other explorers can see and seal this entry'
                    : 'Only visible to you'}
                </Text>
              </View>
            </TouchableOpacity>
          </ScrollView>

          {/* Save button */}
          <View style={compStyles.footer}>
            <TouchableOpacity
              style={[compStyles.saveBtn, isSaving && compStyles.saveBtnDisabled]}
              onPress={handleSave}
              activeOpacity={0.85}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color={C.oxford} />
              ) : (
                <>
                  <Ionicons name="bookmark" size={16} color={C.oxford} />
                  <Text style={compStyles.saveBtnText}>SEAL ENTRY</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ============================================================================
// SEAL PICKER MODAL
// ============================================================================

interface SealPickerProps {
  visible: boolean;
  entry: JournalEntry | null;
  onSelect: (entryId: string, sealType: string) => void;
  onClose: () => void;
}

function SealPickerModal({ visible, entry, onSelect, onClose }: SealPickerProps) {
  if (!entry) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={sealStyles.overlay} onPress={onClose} activeOpacity={1}>
        <Animated.View entering={FadeInDown.duration(300)} style={sealStyles.picker}>
          <LinearGradient colors={['#1B2631', '#243342']} style={StyleSheet.absoluteFill} />
          <Text style={sealStyles.title}>CHOOSE AN ENCOURAGEMENT SEAL</Text>
          <View style={sealStyles.grid}>
            {SEAL_TYPES.map((seal) => (
              <TouchableOpacity
                key={seal.id}
                style={sealStyles.sealOption}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  onSelect(entry.id, seal.id);
                  onClose();
                }}
                activeOpacity={0.8}
              >
                <Text style={sealStyles.sealIcon}>{seal.icon}</Text>
                <Text style={sealStyles.sealLabel}>{seal.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
}

// ============================================================================
// MAIN SECTION
// ============================================================================

interface ExplorerJournalSectionProps {
  userId?: string;
  prefillContext?: {
    location?: string;
    steps?: number;
    weather?: string;
    milestoneType?: string;
  };
}

export function ExplorerJournalSection({
  userId,
  prefillContext,
}: ExplorerJournalSectionProps) {
  const [activeTab, setActiveTab] = useState<TabId>('mine');
  const [myEntries, setMyEntries] = useState<JournalEntry[]>([]);
  const [streamEntries, setStreamEntries] = useState<JournalEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCompose, setShowCompose] = useState(false);
  const [sealTarget, setSealTarget] = useState<JournalEntry | null>(null);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    loadData();
    return () => { isMounted.current = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadData = useCallback(async (refresh = false) => {
    if (refresh) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      const [mine, stream] = await Promise.all([
        getMyJournalEntries(20),
        getDiscoveryStream(30),
      ]);
      if (isMounted.current) {
        setMyEntries(mine);
        setStreamEntries(stream);
      }
    } catch (err) {
      console.warn('[ExplorerJournal] Failed to load data:', err);
    } finally {
      if (isMounted.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  const handleEncourage = useCallback((entry: JournalEntry) => {
    if (entry.has_my_encouragement) {
      // Remove seal immediately (optimistic)
      setStreamEntries((prev) =>
        prev.map((e) =>
          e.id === entry.id
            ? { ...e, has_my_encouragement: false, encouragement_count: Math.max(0, e.encouragement_count - 1) }
            : e
        )
      );
      removeEncouragementSeal(entry.id);
    } else {
      setSealTarget(entry);
    }
  }, []);

  const handleSealSelect = useCallback(async (entryId: string, sealType: string) => {
    // Optimistic update
    setStreamEntries((prev) =>
      prev.map((e) =>
        e.id === entryId
          ? { ...e, has_my_encouragement: true, encouragement_count: e.encouragement_count + 1 }
          : e
      )
    );
    await addEncouragementSeal(entryId, sealType);
  }, []);

  const handlePublish = useCallback(async (entry: JournalEntry) => {
    const ok = await publishEntry(entry.id);
    if (ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setMyEntries((prev) => prev.map((e) => e.id === entry.id ? { ...e, is_published: true } : e));
    }
  }, []);

  const handleDelete = useCallback((entry: JournalEntry) => {
    Alert.alert('Delete Entry', 'Remove this journal entry permanently?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const ok = await deleteJournalEntry(entry.id);
          if (ok) {
            setMyEntries((prev) => prev.filter((e) => e.id !== entry.id));
          }
        },
      },
    ]);
  }, []);

  const displayedEntries = activeTab === 'mine' ? myEntries : streamEntries;
  const isOwn = activeTab === 'mine';

  return (
    <View style={styles.container}>
      {/* Section header */}
      <View style={styles.sectionHeader}>
        <View style={styles.headerLeft}>
          <View style={styles.headerIconWrap}>
            <Ionicons name="book" size={14} color={C.brass} />
          </View>
          <Text style={styles.sectionTitle}>{"THE EXPLORER'S JOURNAL"}</Text>
        </View>
        <TouchableOpacity
          style={styles.composeBtn}
          onPress={() => setShowCompose(true)}
          activeOpacity={0.8}
        >
          <Ionicons name="add" size={16} color={C.aethericGreen} />
          <Text style={styles.composeBtnText}>NEW ENTRY</Text>
        </TouchableOpacity>
      </View>

      {/* Tab bar */}
      <View style={styles.tabBar}>
        {([
          { id: 'mine', label: 'MY ENTRIES', icon: 'person-outline' },
          { id: 'stream', label: 'DISCOVERY STREAM', icon: 'earth-outline' },
        ] as const).map((tab) => (
          <TouchableOpacity
            key={tab.id}
            style={[styles.tab, activeTab === tab.id && styles.tabActive]}
            onPress={() => {
              setActiveTab(tab.id);
              Haptics.selectionAsync();
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name={tab.icon}
              size={12}
              color={activeTab === tab.id ? C.aethericGreen : C.textSecondary}
            />
            <Text style={[styles.tabText, activeTab === tab.id && styles.tabTextActive]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Content */}
      {isLoading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color={C.aethericGreen} />
          <Text style={styles.loadingText}>Retrieving expedition records…</Text>
        </View>
      ) : displayedEntries.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="book-outline" size={36} color={C.textMuted} />
          <Text style={styles.emptyTitle}>
            {isOwn ? 'No Entries Yet' : 'Discovery Stream Empty'}
          </Text>
          <Text style={styles.emptyText}>
            {isOwn
              ? 'Seal your first journal entry to begin the chronicle of your expeditions.'
              : 'No explorers have published entries yet. Be the first to share your journey.'}
          </Text>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => loadData(true)}
              tintColor={C.aethericGreen}
            />
          }
        >
          {displayedEntries.map((entry) => (
            <EntryCard
              key={entry.id}
              entry={entry}
              isOwn={isOwn}
              onEncourage={handleEncourage}
              onPublish={isOwn ? handlePublish : undefined}
              onDelete={isOwn ? handleDelete : undefined}
            />
          ))}
        </ScrollView>
      )}

      {/* Compose Modal */}
      <ComposeModal
        visible={showCompose}
        onClose={() => setShowCompose(false)}
        onSaved={() => loadData()}
        prefillContext={prefillContext}
      />

      {/* Seal Picker */}
      <SealPickerModal
        visible={sealTarget !== null}
        entry={sealTarget}
        onSelect={handleSealSelect}
        onClose={() => setSealTarget(null)}
      />
    </View>
  );
}

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    marginTop: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: C.divider,
    borderBottomWidth: 1,
    borderBottomColor: C.divider,
    marginBottom: 4,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: C.brassGlow,
    borderWidth: 1,
    borderColor: C.brassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: C.brass,
  },
  composeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: `${C.aethericGreen}50`,
    backgroundColor: C.aethericGlow,
  },
  composeBtnText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: C.aethericGreen,
  },
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.cardBorder,
    overflow: 'hidden',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    backgroundColor: 'rgba(27,38,49,0.6)',
  },
  tabActive: {
    backgroundColor: C.aethericGlow,
    borderBottomWidth: 2,
    borderBottomColor: C.aethericGreen,
  },
  tabText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: C.textSecondary,
  },
  tabTextActive: {
    color: C.aethericGreen,
  },
  entryCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.cardBorder,
    backgroundColor: C.oxfordCard,
    gap: 8,
  },
  aiTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: C.aethericGlow,
    borderWidth: 1,
    borderColor: `${C.aethericGreen}30`,
  },
  aiTagText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: C.aethericGreen,
  },
  entryTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  entryTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: C.textPrimary,
    letterSpacing: 0.3,
    lineHeight: 19,
  },
  timeIcon: {
    fontSize: 16,
    marginTop: 1,
  },
  entryMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: C.brassGlow,
    borderWidth: 1,
    borderColor: `${C.brass}25`,
  },
  metaChipText: {
    fontSize: 9,
    color: C.brass,
    fontWeight: '600',
    letterSpacing: 0.3,
    maxWidth: 100,
  },
  entryDate: {
    fontSize: 9,
    color: C.textMuted,
    letterSpacing: 0.3,
    marginLeft: 'auto',
  },
  entryBody: {
    fontSize: 12.5,
    lineHeight: 19,
    color: C.textSecondary,
    fontStyle: 'italic',
  },
  entryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: C.divider,
  },
  sealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: `${C.textSecondary}30`,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  sealBtnActive: {
    borderColor: `${C.aethericGreen}50`,
    backgroundColor: C.aethericGlow,
  },
  sealBtnText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: C.textSecondary,
  },
  publishBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: `${C.aethericGreen}40`,
    backgroundColor: C.aethericGlow,
  },
  publishBtnText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: C.aethericGreen,
  },
  publishedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  publishedText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    color: C.aethericGreen,
  },
  deleteBtn: {
    marginLeft: 'auto',
    padding: 6,
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 11,
    color: C.textMuted,
    letterSpacing: 1,
    fontStyle: 'italic',
  },
  emptyBox: {
    paddingVertical: 40,
    paddingHorizontal: 32,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: C.textSecondary,
    letterSpacing: 1,
  },
  emptyText: {
    fontSize: 12,
    color: C.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    fontStyle: 'italic',
  },
});

const compStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
    borderTopWidth: 1.5,
    borderColor: C.brassBorder,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 14,
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 3,
    color: C.brass,
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  brassRule: {
    height: 1,
    backgroundColor: C.brassBorder,
    marginHorizontal: 20,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 20,
    gap: 12,
    paddingBottom: 20,
  } as never,
  aiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: `${C.aethericGreen}50`,
    backgroundColor: C.aethericGlow,
  },
  aiBtnText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
    color: C.aethericGreen,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: C.divider,
  },
  orText: {
    fontSize: 10,
    color: C.textMuted,
    letterSpacing: 1,
  },
  fieldLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    color: C.brass,
    marginBottom: -4,
  },
  input: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.cardBorder,
    backgroundColor: 'rgba(27,38,49,0.5)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 13,
    color: C.textPrimary,
  },
  bodyInput: {
    height: 140,
    paddingTop: 12,
  },
  publishRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.cardBorder,
    backgroundColor: 'rgba(27,38,49,0.4)',
  },
  toggle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: `${C.textSecondary}40`,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  toggleActive: {
    backgroundColor: C.aethericGreen,
    borderColor: C.aethericDark,
  },
  publishLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: C.textPrimary,
  },
  publishSub: {
    fontSize: 10,
    color: C.textMuted,
    marginTop: 2,
  },
  footer: {
    padding: 20,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: C.divider,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
    borderRadius: 10,
    backgroundColor: C.brass,
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 3,
    color: C.oxford,
  },
});

const sealStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  picker: {
    width: '100%',
    borderRadius: 14,
    padding: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.brassBorder,
  },
  title: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: C.brass,
    textAlign: 'center',
    marginBottom: 16,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  sealOption: {
    width: '45%',
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.cardBorder,
    backgroundColor: 'rgba(27,38,49,0.6)',
    gap: 6,
  },
  sealIcon: {
    fontSize: 24,
  },
  sealLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: C.textSecondary,
    textAlign: 'center',
  },
});
