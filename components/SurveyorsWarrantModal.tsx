/**
 * Surveyor's Warrant — App Tracking Transparency Pre-Prompt Modal
 *
 * Shown before the iOS ATT system prompt to explain WHY the app
 * requests tracking permission in the app's thematic narrative.
 * Once the user taps "Grant the Warrant", the system ATT prompt fires.
 *
 * Apple Guideline 5.1.2(i): ATT must be shown and no data collected
 * for tracking before the user responds to the system prompt.
 */

import React, { useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Animated,
  Platform,
  ScrollView,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

interface SurveyorsWarrantModalProps {
  visible: boolean;
  /** Called when user taps 'Continue' — triggers the native ATT system prompt */
  onGrant: () => void;
  /** @deprecated No decline path per App Store guideline compliance */
  onDecline?: () => void;
}

// Design tokens matching the app's parchment/brass aesthetic
const W = {
  bgDark: '#0E0C07',
  bgLeather: '#1C1409',
  bgParchment: '#2A1E10',
  cardBg: '#F5EDDA',
  cardBorder: 'rgba(160,120,60,0.5)',
  gold: '#C8A84E',
  goldDark: '#A68A3E',
  goldSubtle: 'rgba(200, 168, 78, 0.15)',
  textDark: '#2A1408',
  textMid: '#5A3820',
  textLight: '#E8DCC8',
  textMuted: 'rgba(245,237,218,0.6)',
  waxRed: '#8B2500',
  waxRedLight: '#B03A20',
  divider: 'rgba(160,120,60,0.3)',
} as const;

export function SurveyorsWarrantModal({ visible, onGrant, onDecline }: SurveyorsWarrantModalProps) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(60)).current;
  const sealPulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.spring(slideAnim, { toValue: 0, tension: 50, friction: 10, useNativeDriver: true }),
      ]).start();

      // Pulse the seal icon
      const pulseLoop = () => {
        Animated.sequence([
          Animated.timing(sealPulse, { toValue: 1.08, duration: 900, useNativeDriver: true }),
          Animated.timing(sealPulse, { toValue: 1, duration: 900, useNativeDriver: true }),
        ]).start(() => pulseLoop());
      };
      pulseLoop();
    } else {
      fadeAnim.setValue(0);
      slideAnim.setValue(60);
    }
  }, [visible, fadeAnim, slideAnim, sealPulse]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        {/* Dim backdrop */}
        <Animated.View style={[styles.backdrop, { opacity: fadeAnim }]} />

        <Animated.View style={[
          styles.container,
          {
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
          },
        ]}>
          {/* Dark outer frame */}
          <LinearGradient
            colors={[W.bgLeather, W.bgDark, W.bgLeather]}
            style={styles.outerFrame}
          >
            {/* Brass corner ornaments */}
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />

            {/* Header banner */}
            <View style={styles.bannerRow}>
              <View style={styles.bannerLine} />
              <Animated.View style={{ transform: [{ scale: sealPulse }] }}>
                <Ionicons name="shield-checkmark" size={22} color={W.gold} />
              </Animated.View>
              <Text style={styles.bannerText}>{"SURVEYOR'S WARRANT"}</Text>
              <Animated.View style={{ transform: [{ scale: sealPulse }] }}>
                <Ionicons name="shield-checkmark" size={22} color={W.gold} />
              </Animated.View>
              <View style={styles.bannerLine} />
            </View>

            {/* Parchment card */}
            <View style={styles.cardOuter}>
              <LinearGradient
                colors={['#F5EDDA', '#EDE0C4', '#E5D5AE']}
                style={styles.cardGradient}
              >
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.cardContent}
                  bounces={false}
                >
                  {/* Seal icon */}
                  <View style={styles.sealRow}>
                    <View style={styles.sealCircle}>
                      <Ionicons name="map" size={32} color={W.goldDark} />
                    </View>
                  </View>

                  <Text style={styles.cardTitle}>Field Operations Warrant</Text>
                  <View style={styles.divider} />

                  <Text style={styles.bodyText}>
                    By authority of the{' '}
                    <Text style={styles.bodyBold}>Stepquest Field Bureau</Text>
                    , this warrant requests your{' '}
                    <Text style={styles.bodyBold}>Device Survey Identifier</Text>
                    {' '}— so the Aetheric Ledger may:
                  </Text>

                  {[
                    { icon: 'compass' as const, text: 'Track the full course of your expedition across all field instruments' },
                    { icon: 'footsteps' as const, text: 'Preserve relics and milestones discovered across multiple devices' },
                    { icon: 'partly-sunny' as const, text: 'Calibrate localized weather-based events to your precise region' },
                  ].map((item, i) => (
                    <View key={i} style={styles.bulletRow}>
                      <View style={styles.bulletIcon}>
                        <Ionicons name={item.icon} size={14} color={W.goldDark} />
                      </View>
                      <Text style={styles.bulletText}>{item.text}</Text>
                    </View>
                  ))}

                  <View style={styles.divider} />

                  <Text style={styles.footnote}>
                    Your identifier is{' '}
                    <Text style={styles.footnoteBold}>never sold</Text>
                    {' '}to third parties. You may revoke this warrant at any time from{' '}
                    <Text style={styles.footnoteBold}>{'Settings → Privacy → Tracking'}</Text>.
                  </Text>
                </ScrollView>
              </LinearGradient>
            </View>

            {/* CTA buttons — single 'Continue' triggers native ATT system prompt */}
            <View style={styles.buttonArea}>
              <TouchableOpacity
                style={styles.grantButton}
                onPress={onGrant}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={[W.gold, W.goldDark]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.grantButtonGradient}
                ><Text style={styles.grantButtonText}>Continue</Text></LinearGradient>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.82)',
  },
  container: {
    width: '100%',
    maxWidth: 480,
    borderRadius: 20,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 16 },
        shadowOpacity: 0.6,
        shadowRadius: 32,
      },
      android: { elevation: 20 },
    }),
  },
  outerFrame: {
    padding: 20,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(200, 168, 78, 0.3)',
    position: 'relative',
  },

  // Brass corner ornaments
  corner: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderColor: 'rgba(200,168,78,0.5)',
    zIndex: 10,
  },
  cornerTL: { top: 8, left: 8, borderTopWidth: 2, borderLeftWidth: 2, borderRadius: 2 },
  cornerTR: { top: 8, right: 8, borderTopWidth: 2, borderRightWidth: 2, borderRadius: 2 },
  cornerBL: { bottom: 8, left: 8, borderBottomWidth: 2, borderLeftWidth: 2, borderRadius: 2 },
  cornerBR: { bottom: 8, right: 8, borderBottomWidth: 2, borderRightWidth: 2, borderRadius: 2 },

  // Banner
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  bannerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(200,168,78,0.3)',
  },
  bannerText: {
    fontSize: 11,
    fontWeight: '800',
    color: W.gold,
    letterSpacing: 2.5,
  },

  // Parchment card
  cardOuter: {
    borderRadius: 10,
    overflow: 'hidden',
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: W.cardBorder,
    maxHeight: 380,
    ...Platform.select({
      ios: {
        shadowColor: 'rgba(80,50,20,0.6)',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 1,
        shadowRadius: 10,
      },
      android: { elevation: 6 },
    }),
  },
  cardGradient: {
    flex: 1,
  },
  cardContent: {
    padding: 20,
    paddingBottom: 16,
  },
  sealRow: {
    alignItems: 'center',
    marginBottom: 12,
  },
  sealCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(160,120,60,0.15)',
    borderWidth: 2,
    borderColor: 'rgba(160,120,60,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: W.textDark,
    textAlign: 'center',
    letterSpacing: 0.5,
    marginBottom: 10,
    flexShrink: 1,
  },
  divider: {
    height: 1,
    backgroundColor: W.divider,
    marginVertical: 12,
  },
  bodyText: {
    fontSize: 13,
    color: W.textMid,
    lineHeight: 20,
    marginBottom: 12,
    flexShrink: 1,
  },
  bodyBold: {
    fontWeight: '800',
    color: W.textDark,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 8,
  },
  bulletIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(160,120,60,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  bulletText: {
    flex: 1,
    fontSize: 13,
    color: W.textMid,
    lineHeight: 19,
    flexShrink: 1,
  },
  footnote: {
    fontSize: 11,
    color: 'rgba(58,32,16,0.6)',
    lineHeight: 17,
    textAlign: 'center',
    flexShrink: 1,
  },
  footnoteBold: {
    fontWeight: '700',
    color: 'rgba(58,32,16,0.8)',
  },

  // Buttons
  buttonArea: {
    gap: 10,
  },
  grantButton: {
    borderRadius: 12,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: W.gold,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
      },
      android: { elevation: 6 },
    }),
  },
  grantButtonGradient: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: 24,
    gap: 8,
  },
  grantButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#fff',
    letterSpacing: 0.5,
    flexShrink: 1,
    fontFamily: Platform.OS === 'ios' ? 'Helvetica Neue' : 'sans-serif',
  },
});
