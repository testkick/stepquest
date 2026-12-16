/**
 * Onboarding 1/3 — Welcome
 * Short, plain disclosure of what the app uses, then on to permissions.
 * (Replaces the long Data Transparency ledger; the App Store privacy label
 * and the privacy policy carry the full detail.)
 */

import React, { useCallback } from 'react';
import { View, Text, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { OnboardingShell, PrimaryButton, OB, shellStyles } from '@/components/onboarding/OnboardingShell';
import { PRIVACY_POLICY_URL } from '@/constants/legal';

const ITEMS: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  title: string;
  text: string;
}[] = [
  {
    icon: 'footsteps',
    color: OB.motion,
    title: 'Your steps and distance',
    text: 'From Apple Health and your phone’s motion sensor, to count progress and earn XP.',
  },
  {
    icon: 'location',
    color: OB.location,
    title: 'Your location while you use the app',
    text: 'To show the map, find places nearby and draw your walking route.',
  },
  {
    icon: 'notifications',
    color: OB.gold,
    title: 'Notifications (optional)',
    text: 'Quest reminders and milestones. You can turn these off at any time.',
  },
];

export default function WelcomeScreen() {
  const handleStart = useCallback(() => {
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch { /* */ }
    router.replace('/permissions');
  }, []);

  return (
    <OnboardingShell
      step={1}
      icon="compass"
      title="Welcome to StepQuest"
      subtitle="Turn everyday walks into quests to real places near you. Here’s what the app uses:"
      footer={<PrimaryButton label="Get started" onPress={handleStart} />}
    >
      <View style={shellStyles.card}>
        {ITEMS.map((item, i) => (
          <View key={item.title} style={[shellStyles.row, i > 0 && shellStyles.rowDivider]}>
            <View style={[shellStyles.rowIcon, { backgroundColor: `${item.color}1F` }]}>
              <Ionicons name={item.icon} size={20} color={item.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={shellStyles.rowTitle}>{item.title}</Text>
              <Text style={shellStyles.rowText}>{item.text}</Text>
            </View>
          </View>
        ))}
      </View>

      <Text style={shellStyles.note}>
        You’ll choose each permission on the next screen, and can change them later in Settings.
        {PRIVACY_POLICY_URL ? (
          <>
            {' '}
            <Text
              style={shellStyles.link}
              onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}
              accessibilityRole="link"
            >
              Privacy policy
            </Text>
          </>
        ) : null}
      </Text>
    </OnboardingShell>
  );
}
