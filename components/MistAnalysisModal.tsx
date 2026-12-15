/**
 * ============================================================================
 * 🌫️ MIST ANALYSIS MODAL — Aetheric Environmental Reading
 * ============================================================================
 *
 * Explorers photograph their surroundings; the Aetheric Spectroscope
 * (Newell AI vision) returns a lore-heavy reading of the Mists reacting
 * to that environment.
 *
 * Palette:
 *  Oxford Blue   #1B2631
 *  Aetheric Green #2ECC71
 *  Burnished Brass #D4AC0D
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Image,
  Platform,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInDown, useSharedValue, useAnimatedStyle, withRepeat, withTiming } from 'react-native-reanimated';
import {
  performMistAnalysis,
  MistAnalysisResult,
  getMistIntensityColor,
  getMistIntensityLabel,
} from '@/services/mistAnalysisService';

// ─── Design tokens ────────────────────────────────────────────────────────────
const C = {
  oxford: '#1B2631',
  oxfordLight: '#2C3E50',
  aethericGreen: '#2ECC71',
  aethericDark: '#27AE60',
  aethericGlow: 'rgba(46, 204, 113, 0.18)',
  brass: '#D4AC0D',
  brassLight: '#F0C830',
  brassDark: '#B8960B',
  brassGlow: 'rgba(212, 172, 13, 0.2)',
  textPrimary: '#E8F8F5',
  textSecondary: '#95A5A6',
  textMuted: '#566573',
  cardBg: 'rgba(27, 38, 49, 0.95)',
  border: 'rgba(212, 172, 13, 0.3)',
  divider: 'rgba(212, 172, 13, 0.12)',
} as const;

interface MistAnalysisModalProps {
  visible: boolean;
  onClose: () => void;
}

export function MistAnalysisModal({ visible, onClose }: MistAnalysisModalProps) {
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<MistAnalysisResult | null>(null);
  const [analysisPhase, setAnalysisPhase] = useState('');

  // Pulsing animation for the scanning state
  const pulseOpacity = useSharedValue(0.4);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulseOpacity.value }));

  const startPulse = useCallback(() => {
    pulseOpacity.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [pulseOpacity]);

  const stopPulse = useCallback(() => {
    pulseOpacity.value = withTiming(0.4, { duration: 300 });
  }, [pulseOpacity]);

  const handleReset = useCallback(() => {
    setImageUri(null);
    setResult(null);
    setAnalysisPhase('');
    stopPulse();
  }, [stopPulse]);

  const handleClose = useCallback(() => {
    handleReset();
    onClose();
  }, [handleReset, onClose]);

  const requestCameraPermission = async (): Promise<boolean> => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Camera Access Required',
        'The Aetheric Spectroscope requires camera access to scan your environment.',
        [{ text: 'Understood' }]
      );
      return false;
    }
    return true;
  };

  const handleCamera = async () => {
    const granted = await requestCameraPermission();
    if (!granted) return;

    try {
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.7,
        allowsEditing: false,
      });

      if (!res.canceled && res.assets[0]) {
        setImageUri(res.assets[0].uri);
        setResult(null);
      }
    } catch (err) {
      console.error('[MistAnalysis] Camera error:', err);
      Alert.alert('Capture Failed', 'The Spectroscope lens could not be opened. Please try again.');
    }
  };

  const handleLibrary = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Library Access Required', 'Allow photo library access to load images for Mist Analysis.');
      return;
    }

    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.7,
        allowsEditing: false,
      });

      if (!res.canceled && res.assets[0]) {
        setImageUri(res.assets[0].uri);
        setResult(null);
      }
    } catch (err) {
      console.error('[MistAnalysis] Library error:', err);
    }
  };

  const handleAnalyze = async () => {
    if (!imageUri) return;

    setIsAnalyzing(true);
    setResult(null);
    startPulse();

    const phases = [
      'Calibrating Aetheric Lens…',
      'Scanning Mist Frequencies…',
      'Cross-referencing Ley Signatures…',
      'Compiling Spectroscopic Report…',
    ];

    let phaseIdx = 0;
    setAnalysisPhase(phases[0]);
    const phaseInterval = setInterval(() => {
      phaseIdx = (phaseIdx + 1) % phases.length;
      setAnalysisPhase(phases[phaseIdx]);
    }, 1800);

    try {
      const analysis = await performMistAnalysis(imageUri);
      clearInterval(phaseInterval);
      stopPulse();
      setIsAnalyzing(false);

      if (!analysis) {
        Alert.alert(
          'Reading Inconclusive',
          'The Aetheric Spectroscope returned an unclear reading. The Mists may be too turbulent. Try again.'
        );
        return;
      }
      setResult(analysis);
    } catch (err) {
      clearInterval(phaseInterval);
      stopPulse();
      setIsAnalyzing(false);
      console.error('[MistAnalysis] Analysis error:', err);
      Alert.alert('Spectroscope Failure', 'The instrument encountered an anomaly. Please try again.');
    }
  };

  const intensityColor = result ? getMistIntensityColor(result.mistIntensity) : C.aethericGreen;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <Animated.View entering={FadeIn.duration(300)} style={styles.sheet}>
          <LinearGradient
            colors={[C.oxford, C.oxfordLight, C.oxford]}
            locations={[0, 0.5, 1]}
            style={StyleSheet.absoluteFill}
          />

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIcon}>
                <Ionicons name="eye" size={18} color={C.aethericGreen} />
              </View>
              <View>
                <Text style={styles.headerTitle}>MIST ANALYSIS</Text>
                <Text style={styles.headerSubtitle}>Aetheric Spectroscope</Text>
              </View>
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn} activeOpacity={0.7}>
              <Ionicons name="close" size={22} color={C.textSecondary} />
            </TouchableOpacity>
          </View>

          <View style={styles.brassRule} />

          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Instrument description */}
            {!imageUri && !result && (
              <Animated.View entering={FadeInDown.duration(400)}>
                <Text style={styles.instrText}>
                  The Aetheric Spectroscope analyses the invisible currents of
                  the Mists as they react to your immediate environment.
                  Photograph your surroundings to receive a full spectroscopic reading.
                </Text>
              </Animated.View>
            )}

            {/* Image preview */}
            {imageUri ? (
              <Animated.View entering={FadeIn.duration(300)} style={styles.imageContainer}>
                <Image source={{ uri: imageUri }} style={styles.preview} resizeMode="cover" />
                <LinearGradient
                  colors={['transparent', 'rgba(27,38,49,0.9)']}
                  style={styles.imageGradient}
                />
                <View style={styles.imageScanLine} />
                {isAnalyzing && (
                  <Animated.View style={[styles.scanOverlay, pulseStyle]}>
                    <View style={styles.scanCornerTL} />
                    <View style={styles.scanCornerTR} />
                    <View style={styles.scanCornerBL} />
                    <View style={styles.scanCornerBR} />
                  </Animated.View>
                )}
              </Animated.View>
            ) : (
              <View style={styles.cameraPlaceholder}>
                <Ionicons name="camera-outline" size={40} color={C.textMuted} />
                <Text style={styles.placeholderText}>No image loaded</Text>
              </View>
            )}

            {/* Image action buttons */}
            {!isAnalyzing && (
              <View style={styles.captureRow}>
                <TouchableOpacity
                  style={styles.captureBtn}
                  onPress={handleCamera}
                  activeOpacity={0.8}
                  disabled={Platform.OS === 'web'}
                >
                  <Ionicons name="camera" size={18} color={C.brass} />
                  <Text style={styles.captureBtnText}>CAPTURE</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.captureBtn}
                  onPress={handleLibrary}
                  activeOpacity={0.8}
                >
                  <Ionicons name="images" size={18} color={C.brass} />
                  <Text style={styles.captureBtnText}>LIBRARY</Text>
                </TouchableOpacity>
                {imageUri && (
                  <TouchableOpacity
                    style={styles.captureBtn}
                    onPress={handleReset}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="refresh" size={18} color={C.textSecondary} />
                    <Text style={[styles.captureBtnText, { color: C.textSecondary }]}>RESET</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* Analyzing state */}
            {isAnalyzing && (
              <Animated.View entering={FadeInDown.duration(400)} style={styles.analyzingBox}>
                <ActivityIndicator size="small" color={C.aethericGreen} />
                <Text style={styles.analyzingText}>{analysisPhase}</Text>
                <View style={styles.frequencyBar}>
                  {[...Array(12)].map((_, i) => (
                    <Animated.View
                      key={i}
                      style={[
                        styles.freqSegment,
                        pulseStyle,
                        { height: 4 + (i % 4) * 6, opacity: 0.4 + (i % 3) * 0.2 },
                      ]}
                    />
                  ))}
                </View>
              </Animated.View>
            )}

            {/* Result */}
            {result && !isAnalyzing && (
              <Animated.View entering={FadeInDown.duration(500)} style={styles.resultContainer}>
                {/* Headline */}
                <View style={[styles.headlineBanner, { borderColor: intensityColor }]}>
                  <View style={[styles.intensityDot, { backgroundColor: intensityColor }]} />
                  <Text style={[styles.headlineText, { color: intensityColor }]}>
                    {result.headline.toUpperCase()}
                  </Text>
                </View>

                {/* Intensity badge */}
                <View style={[styles.intensityBadge, { backgroundColor: `${intensityColor}22` }]}>
                  <Text style={[styles.intensityBadgeLabel, { color: intensityColor }]}>
                    MIST INTENSITY: {getMistIntensityLabel(result.mistIntensity)}
                  </Text>
                </View>

                {/* Aetheric readings row */}
                <View style={styles.readingsRow}>
                  {result.aethericReadings.map((reading, i) => (
                    <View key={i} style={styles.readingPill}>
                      <Text style={styles.readingText}>{reading}</Text>
                    </View>
                  ))}
                </View>

                {/* Divider */}
                <View style={styles.resultDivider}>
                  <View style={styles.resultDividerLine} />
                  <Ionicons name="diamond" size={8} color={C.brass} />
                  <View style={styles.resultDividerLine} />
                </View>

                {/* Analysis body */}
                <Text style={styles.analysisText}>{result.analysis}</Text>

                {/* New reading button */}
                <TouchableOpacity
                  style={styles.newReadingBtn}
                  onPress={handleReset}
                  activeOpacity={0.8}
                >
                  <Ionicons name="refresh-outline" size={14} color={C.brass} />
                  <Text style={styles.newReadingText}>NEW READING</Text>
                </TouchableOpacity>
              </Animated.View>
            )}

            {/* Analyze CTA */}
            {imageUri && !isAnalyzing && !result && (
              <Animated.View entering={FadeInDown.duration(400)}>
                <TouchableOpacity
                  style={styles.analyzeBtn}
                  onPress={handleAnalyze}
                  activeOpacity={0.85}
                >
                  <LinearGradient
                    colors={[C.aethericDark, C.aethericGreen]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.analyzeBtnGradient}
                  >
                    <Ionicons name="scan" size={18} color={C.oxford} />
                    <Text style={styles.analyzeBtnText}>ACTIVATE SPECTROSCOPE</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </Animated.View>
            )}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '88%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
    borderTopWidth: 1.5,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: C.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 14,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.aethericGlow,
    borderWidth: 1,
    borderColor: `${C.aethericGreen}40`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 3,
    color: C.textPrimary,
  },
  headerSubtitle: {
    fontSize: 10,
    letterSpacing: 1.5,
    color: C.textSecondary,
    marginTop: 1,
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
    backgroundColor: C.border,
    marginHorizontal: 20,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 20,
    gap: 16,
    paddingBottom: 40,
  },
  instrText: {
    fontSize: 13,
    lineHeight: 20,
    color: C.textSecondary,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  imageContainer: {
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.border,
    position: 'relative',
  },
  preview: {
    width: '100%',
    height: 220,
  },
  imageGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
  },
  imageScanLine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: `${C.aethericGreen}60`,
  },
  scanOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1.5,
    borderColor: `${C.aethericGreen}60`,
    borderRadius: 10,
  },
  scanCornerTL: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 16,
    height: 16,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderColor: C.aethericGreen,
  },
  scanCornerTR: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 16,
    height: 16,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderColor: C.aethericGreen,
  },
  scanCornerBL: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    width: 16,
    height: 16,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderColor: C.aethericGreen,
  },
  scanCornerBR: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 16,
    height: 16,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderColor: C.aethericGreen,
  },
  cameraPlaceholder: {
    height: 140,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.divider,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  placeholderText: {
    fontSize: 12,
    color: C.textMuted,
    letterSpacing: 1,
  },
  captureRow: {
    flexDirection: 'row',
    gap: 10,
  },
  captureBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: `${C.brass}50`,
    backgroundColor: C.brassGlow,
  },
  captureBtnText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: C.brass,
  },
  analyzingBox: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 12,
  },
  analyzingText: {
    fontSize: 12,
    letterSpacing: 2,
    color: C.aethericGreen,
    fontStyle: 'italic',
  },
  frequencyBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    height: 28,
  },
  freqSegment: {
    width: 6,
    borderRadius: 2,
    backgroundColor: C.aethericGreen,
  },
  resultContainer: {
    gap: 14,
  },
  headlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    backgroundColor: 'rgba(46,204,113,0.05)',
  },
  intensityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  headlineText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 2,
    flex: 1,
  },
  intensityBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
  },
  intensityBadgeLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2,
  },
  readingsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  readingPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: 'rgba(212,172,13,0.08)',
  },
  readingText: {
    fontSize: 10,
    color: C.brass,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  resultDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resultDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: C.border,
  },
  analysisText: {
    fontSize: 13.5,
    lineHeight: 22,
    color: C.textPrimary,
    fontStyle: 'italic',
  },
  newReadingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.brassGlow,
  },
  newReadingText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    color: C.brass,
  },
  analyzeBtn: {
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: C.aethericGreen,
  },
  analyzeBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
  },
  analyzeBtnText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 3,
    color: C.oxford,
  },
});
