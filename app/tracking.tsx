/**
 * Onboarding 3/3 — Ads consent + App Tracking Transparency
 * Neutral explainer, then on "Continue": Google's consent form (only where
 * required: EEA/UK/CH), then the system ATT prompt, then the ad SDK starts.
 * Per Apple's ATT rules: no incentive to allow, no look-alike of the system
 * dialog, and nothing in the app depends on the answer. Finishing this screen completes
 * onboarding (replaces ledger-authorization's warrant / name / seal steps;
 * the explorer name is now set on the Hero screen).
 */

import React, { useCallback, useState } from 'react';
import { View, Text, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { OnboardingShell, PrimaryButton, OB, shellStyles } from '@/components/onboarding/OnboardingShell';
import { getOperativeProfile, saveOperativeProfile } from '@/services/dataBackboneService';
import { setNeedsProfileSetup } from '@/services/silentLedger';
import { forcePermissionRecheck } from '@/hooks/usePermissionStatus';
import { gatherAdsConsent, initAds } from '@/services/ads';

let ATT: {
  getTrackingPermissionsAsync: () => Promise<{ status: string; canAskAgain?: boolean }>;
  requestTrackingPermissionsAsync: () => Promise<{ status: string }>;
} | null = null;
if (Platform.OS === 'ios') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ATT = require('expo-tracking-transparency');
  } catch { /* not available in simulator */ }
}

export default function TrackingScreen() {
  const [busy, setBusy] = useState(false);

  const handleContinue = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch { /* */ }

    // 1) Google consent form — only appears where legally required (EEA/UK/CH)
    await gatherAdsConsent();

    // 2) System ATT prompt (only shown by iOS if not yet answered)
    try {
      if (ATT) {
        const current = await ATT.getTrackingPermissionsAsync();
        if (current.status === 'undetermined') {
          await ATT.requestTrackingPermissionsAsync();
        }
      }
    } catch { /* proceed regardless of the answer */ }

    // 3) Mark onboarding complete (keeps any name already set)
    try {
      const existing = await getOperativeProfile();
      await saveOperativeProfile(existing.operativeName ?? '', existing.fitnessGoals || 'General Fitness');
      await setNeedsProfileSetup(false);
    } catch (err) {
      console.error('Failed to save onboarding completion:', err);
    }
    try { await forcePermissionRecheck(); } catch { /* non-fatal */ }
    initAds().catch(() => { /* ads stay off; app unaffected */ });

    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch { /* */ }
    router.replace('/');
  }, [busy]);

  return (
    <OnboardingShell
      step={3}
      icon="megaphone"
      title="About ads"
      subtitle="StepQuest is free and shows a small banner ad on some screens. Next, iOS will ask whether those ads can use your device’s advertising identifier."
      footer={<PrimaryButton label="Continue" onPress={handleContinue} loading={busy} />}
    >
      <View style={shellStyles.card}>
        <View style={shellStyles.row}>
          <View style={[shellStyles.rowIcon, { backgroundColor: `${OB.tracking}1F` }]}>
            <Ionicons name="options" size={20} color={OB.tracking} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={shellStyles.rowTitle}>It’s your choice</Text>
            <Text style={shellStyles.rowText}>
              You’ll see the same ads either way; they’re just less tailored if you say no. Quests, the map, your journal and your account work exactly the same.
            </Text>
          </View>
        </View>
        <View style={[shellStyles.row, shellStyles.rowDivider]}>
          <View style={[shellStyles.rowIcon, { backgroundColor: `${OB.gold}1F` }]}>
            <Ionicons name="settings" size={20} color={OB.gold} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={shellStyles.rowTitle}>Your health data stays out of ads</Text>
            <Text style={shellStyles.rowText}>
              Steps and Apple Health data are never used for advertising. Change this choice any time in Settings → Privacy & Security → Tracking.
            </Text>
          </View>
        </View>
      </View>
    </OnboardingShell>
  );
}
