/**
 * Onboarding 2/3 — Permissions
 * One screen, three rows. Each "Allow" button triggers the matching iOS
 * system prompt only when tapped. Nothing is required to continue: the app
 * works with whatever the user grants (Apple guideline 5.1.1).
 *
 * Replaces healthkit-onboarding (Health + Motion) and location-onboarding
 * (Location + Notifications). Side effects kept from those screens:
 * markHealthPermissionRequested(), writeCalibrationPing(), forcePermissionRecheck().
 */

import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Linking, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { OnboardingShell, PrimaryButton, OB, shellStyles } from '@/components/onboarding/OnboardingShell';
import {
  initializeHealthKitDetailed,
  markHealthPermissionRequested,
  hasHealthPermissionBeenRequested,
  writeCalibrationPing,
} from '@/services/healthService';
import { forcePermissionRecheck } from '@/hooks/usePermissionStatus';

// Motion (CMPedometer) via expo-sensors — absent on some iPads / web
let Pedometer: {
  getPermissionsAsync: () => Promise<{ granted: boolean; canAskAgain?: boolean }>;
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
} | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Pedometer = require('expo-sensors').Pedometer;
} catch { /* not available */ }

type RowState = 'idle' | 'requesting' | 'granted' | 'denied';
type RowId = 'activity' | 'location' | 'notifications';

const ROWS: {
  id: RowId;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  color: string;
  title: string;
  text: string;
}[] = [
  {
    id: 'activity',
    icon: 'heart',
    color: OB.health,
    title: 'Motion & Health',
    text: 'Counts your steps and distance.',
  },
  {
    id: 'location',
    icon: 'location',
    color: OB.location,
    title: 'Location',
    text: 'Shows the map and finds quests near you.',
  },
  {
    id: 'notifications',
    icon: 'notifications',
    color: OB.gold,
    title: 'Notifications',
    text: 'Optional reminders and milestones.',
  },
];

const tap = () => { try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* */ } };

export default function PermissionsScreen() {
  const [state, setState] = useState<Record<RowId, RowState>>({
    activity: 'idle',
    location: 'idle',
    notifications: 'idle',
  });
  const [leaving, setLeaving] = useState(false);
  const set = (id: RowId, s: RowState) => setState((prev) => ({ ...prev, [id]: s }));

  // Reflect anything already granted (e.g. returning to onboarding after a reinstall)
  useEffect(() => {
    (async () => {
      try {
        const loc = await Location.getForegroundPermissionsAsync();
        if (loc.granted) set('location', 'granted');
        else if (loc.status === 'denied' && !loc.canAskAgain) set('location', 'denied');
      } catch { /* */ }
      try {
        const n = await Notifications.getPermissionsAsync();
        if (n.granted) set('notifications', 'granted');
        else if (n.status === 'denied' && !n.canAskAgain) set('notifications', 'denied');
      } catch { /* */ }
      try {
        const asked = await hasHealthPermissionBeenRequested();
        const motion = Pedometer ? (await Pedometer.getPermissionsAsync()).granted : true;
        if (asked && motion) set('activity', 'granted');
      } catch { /* */ }
    })();
  }, []);

  const requestActivity = useCallback(async () => {
    set('activity', 'requesting');
    let healthGranted = false;
    try {
      const res = await initializeHealthKitDetailed(); // Apple Health sheet
      healthGranted = res.granted;
    } catch { /* treated as not granted */ }
    if (healthGranted) {
      writeCalibrationPing().catch(() => { /* non-fatal */ });
    }
    let motionGranted = true;
    if (Platform.OS !== 'web' && Pedometer) {
      try {
        motionGranted = (await Pedometer.requestPermissionsAsync()).granted; // Motion & Fitness prompt
      } catch { motionGranted = true; }
    }
    try { await markHealthPermissionRequested(); } catch { /* non-fatal */ }
    // HealthKit never reveals read access, so a completed sheet counts as done.
    set('activity', motionGranted ? 'granted' : 'denied');
  }, []);

  const requestLocation = useCallback(async () => {
    set('location', 'requesting');
    try {
      const res = await Location.requestForegroundPermissionsAsync();
      set('location', res.granted ? 'granted' : 'denied');
    } catch {
      set('location', 'denied');
    }
  }, []);

  const requestNotifications = useCallback(async () => {
    set('notifications', 'requesting');
    try {
      const res = await Notifications.requestPermissionsAsync();
      set('notifications', res.granted ? 'granted' : 'denied');
    } catch {
      set('notifications', 'denied');
    }
  }, []);

  const handlers: Record<RowId, () => Promise<void>> = {
    activity: requestActivity,
    location: requestLocation,
    notifications: requestNotifications,
  };

  const handleContinue = useCallback(async () => {
    setLeaving(true);
    try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } catch { /* */ }
    try { await forcePermissionRecheck(); } catch { /* non-fatal */ }
    router.replace('/tracking');
  }, []);

  const anyPending = Object.values(state).some((s) => s === 'requesting');

  return (
    <OnboardingShell
      step={2}
      icon="key"
      title="Allow access"
      subtitle="Tap Allow on each one. Everything is optional, and the app works with whatever you choose."
      footer={<PrimaryButton label="Continue" onPress={handleContinue} loading={leaving} disabled={anyPending} />}
    >
      <View style={shellStyles.card}>
        {ROWS.map((row, i) => {
          const s = state[row.id];
          return (
            <View key={row.id} style={[shellStyles.row, i > 0 && shellStyles.rowDivider]}>
              <View style={[shellStyles.rowIcon, { backgroundColor: `${row.color}1F` }]}>
                <Ionicons name={row.icon} size={20} color={row.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={shellStyles.rowTitle}>{row.title}</Text>
                <Text style={shellStyles.rowText}>{row.text}</Text>
              </View>
              <RowAction
                state={s}
                onAllow={() => { tap(); handlers[row.id](); }}
                label={row.title}
              />
            </View>
          );
        })}
      </View>
      <Text style={shellStyles.note}>
        Changed your mind? Turn any of these on or off later in iOS Settings → StepQuest.
      </Text>
    </OnboardingShell>
  );
}

function RowAction({ state, onAllow, label }: { state: RowState; onAllow: () => void; label: string }) {
  if (state === 'requesting') {
    return <ActivityIndicator color={OB.gold} style={{ width: 76 }} />;
  }
  if (state === 'granted') {
    return (
      <View style={{ width: 76, alignItems: 'center' }} accessibilityLabel={`${label} allowed`}>
        <Ionicons name="checkmark-circle" size={26} color={OB.success} />
      </View>
    );
  }
  if (state === 'denied') {
    return (
      <TouchableOpacity
        onPress={() => Linking.openSettings()}
        style={{ width: 76, alignItems: 'center' }}
        accessibilityRole="button"
        accessibilityLabel={`Open Settings to allow ${label}`}
      >
        <Text style={{ color: OB.textSecondary, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>Settings</Text>
      </TouchableOpacity>
    );
  }
  return (
    <TouchableOpacity
      onPress={onAllow}
      style={{
        width: 76,
        paddingVertical: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: OB.gold,
        backgroundColor: OB.goldSubtle,
        alignItems: 'center',
      }}
      accessibilityRole="button"
      accessibilityLabel={`Allow ${label}`}
    >
      <Text style={{ color: OB.goldLight, fontSize: 14, fontWeight: '800' }}>Allow</Text>
    </TouchableOpacity>
  );
}
