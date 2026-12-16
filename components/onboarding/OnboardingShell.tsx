/**
 * Shared frame for the 3-step first-launch flow:
 *   1. Welcome      (app/welcome.tsx)
 *   2. Permissions  (app/permissions.tsx)
 *   3. Tracking/ATT (app/tracking.tsx)
 * Dark-ledger palette matching the rest of the app.
 */

import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Animated,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const OB = {
  bgDark: '#1A1208',
  bgLeather: '#2C1B0E',
  gold: '#C8A84E',
  goldDark: '#A68A3E',
  goldLight: '#E8D48B',
  goldSubtle: 'rgba(200, 168, 78, 0.12)',
  goldBorder: 'rgba(200, 168, 78, 0.25)',
  cardBg: 'rgba(61, 43, 26, 0.88)',
  cardBorder: 'rgba(200, 168, 78, 0.22)',
  textPrimary: '#E8DCC8',
  textSecondary: '#A69882',
  textMuted: '#7A6B58',
  health: '#FF2D55',
  location: '#5AC8FA',
  motion: '#4CD964',
  tracking: '#FF9500',
  success: '#6FCF7A',
  danger: '#E5675A',
} as const;

const MAX_WIDTH = Math.min(Dimensions.get('window').width - 40, 520);

interface ShellProps {
  step: 1 | 2 | 3;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}

export function OnboardingShell({ step, icon, title, subtitle, children, footer }: ShellProps) {
  const insets = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 450, useNativeDriver: true }),
      Animated.spring(slide, { toValue: 0, tension: 60, friction: 10, useNativeDriver: true }),
    ]).start();
  }, [fade, slide]);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <LinearGradient colors={[OB.bgDark, OB.bgLeather, OB.bgDark]} style={StyleSheet.absoluteFill} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 24, paddingBottom: 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={[styles.inner, { opacity: fade, transform: [{ translateY: slide }] }]}>
          <View style={styles.dots} accessibilityLabel={`Step ${step} of 3`}>
            {[1, 2, 3].map((n) => (
              <View key={n} style={[styles.dot, n === step && styles.dotActive, n < step && styles.dotDone]} />
            ))}
          </View>
          <View style={styles.iconCircle}>
            <Ionicons name={icon} size={34} color={OB.gold} />
          </View>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>
          <View style={styles.body}>{children}</View>
        </Animated.View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.footerInner}>{footer}</View>
      </View>
    </View>
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}

export function PrimaryButton({ label, onPress, loading, disabled }: ButtonProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.85}
      style={[styles.primary, (disabled || loading) && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <LinearGradient colors={[OB.gold, OB.goldDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.primaryGradient}>
        {loading ? <ActivityIndicator color={OB.bgDark} /> : <Text style={styles.primaryText}>{label}</Text>}
      </LinearGradient>
    </TouchableOpacity>
  );
}

export const shellStyles = StyleSheet.create({
  card: {
    backgroundColor: OB.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: OB.cardBorder,
    padding: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: OB.goldBorder,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: OB.textPrimary,
    marginBottom: 2,
  },
  rowText: {
    fontSize: 13,
    lineHeight: 18,
    color: OB.textSecondary,
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
    color: OB.textMuted,
    textAlign: 'center',
    marginTop: 14,
  },
  link: {
    color: OB.gold,
    textDecorationLine: 'underline',
  },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: OB.bgDark },
  scroll: { alignItems: 'center', paddingHorizontal: 20 },
  inner: { width: MAX_WIDTH, alignItems: 'center' },
  dots: { flexDirection: 'row', gap: 8, marginBottom: 28 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: OB.goldBorder },
  dotActive: { width: 24, backgroundColor: OB.gold },
  dotDone: { backgroundColor: OB.goldDark },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: OB.goldSubtle,
    borderWidth: 1.5,
    borderColor: OB.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: OB.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
    color: OB.textSecondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  body: { width: '100%' },
  footer: { paddingHorizontal: 20, paddingTop: 12, alignItems: 'center', backgroundColor: OB.bgDark },
  footerInner: { width: MAX_WIDTH },
  primary: { borderRadius: 14, overflow: 'hidden' },
  primaryGradient: { paddingVertical: 16, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 17, fontWeight: '800', color: OB.bgDark, letterSpacing: 0.3 },
});
