/**
 * Onboarding 3/3 — App Tracking Transparency
 * Neutral explainer, then the system ATT prompt on "Continue". Per Apple's
 * ATT rules: no incentive to allow, no look-alike of the system dialog, and
 * nothing in the app depends on the answer. Finishing this screen completes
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

    // 1) System ATT prompt (only shown by iOS if not yet answered)
    try {
      if (ATT) {
        const current = await ATT.getTrackingPermissionsAsync();
        if (current.status === 'undetermined') {
          await ATT.requestTrackingPermissionsAsync();
        }
      }
    } catch { /* proceed regardless of the answer */ }

    // 2) Mark onboarding complete (keeps any name already set)
    try {
      const existing = await getOperativeProfile();
      await saveOperativeProfile(existing.operativeName ?? '', existing.fitnessGoals || 'General Fitness');
      await setNeedsProfileSetup(false);
    } catch (err) {
      console.error('Failed to save onboarding completion:', err);
    }
    try { await forcePermissionRecheck(); } catch { /* non-fatal */ }

    try { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch { /* */ }
    router.replace('/');
  }, [busy]);

  return (
    <OnboardingShell
      step={3}
      icon="finger-print"
      title="One more question"
      subtitle="Next, iOS will ask whether StepQuest may use your device’s advertising identifier."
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
              Quests, the map, your journal and your account work exactly the same whichever you pick.
            </Text>
          </View>
        </View>
        <View style={[shellStyles.row, shellStyles.rowDivider]}>
          <View style={[shellStyles.rowIcon, { backgroundColor: `${OB.gold}1F` }]}>
            <Ionicons name="settings" size={20} color={OB.gold} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={shellStyles.rowTitle}>Change it any time</Text>
            <Text style={shellStyles.rowText}>Settings → Privacy & Security → Tracking.</Text>
          </View>
        </View>
      </View>
    </OnboardingShell>
  );
}
