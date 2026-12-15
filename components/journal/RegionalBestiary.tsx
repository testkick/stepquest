/**
 * ============================================================================
 * 🐉 REGIONAL BESTIARY — Parchment Catalog of Aetheric Entities
 * ============================================================================
 *
 * A scholarly parchment-style catalog documenting two classes of entity:
 *  • Shadow Entities — encountered at night
 *  • Solar Anomalies — encountered at noon
 *
 * Rendered with charcoal-sketch SVG illustrations.
 *
 * Palette: Oxford Blue / Aetheric Green / Burnished Brass
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, {
  Circle, Line, Path, Ellipse, Rect,
} from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  FadeIn, FadeInDown,
} from 'react-native-reanimated';

// ─── Design tokens ─────────────────────────────────────────────────────────
const Parchment = {
  bg: '#F5EDD3',
  bgDark: '#E8D9B0',
  bgDeep: '#D8C895',
  ink: '#2C1B0E',
  inkLight: '#5C3D1E',
  inkFaded: '#8B6914',
  inkGhost: 'rgba(44,27,14,0.3)',
  red: '#8B2500',
  redLight: '#B03A20',
  green: '#2C6B2F',
  shadow: 'rgba(44,27,14,0.08)',
} as const;

// ─── Entity types ─────────────────────────────────────────────────────────

export type EntityClass = 'shadow' | 'solar';

export interface BestiaryEntity {
  id: string;
  name: string;
  class: EntityClass;
  encounterCondition: string; // when encountered
  rarity: 'common' | 'uncommon' | 'rare' | 'legendary';
  threat: 0 | 1 | 2 | 3 | 4 | 5;
  shortDescription: string;
  fullDescription: string;
  aethericSignature: string; // unique Aetheric characteristic
  sketchKey: string; // which SVG sketch to use
  xpOnSighting: number;
}

// ─── Entity registry ──────────────────────────────────────────────────────

export const BESTIARY: BestiaryEntity[] = [
  // ─── SHADOW ENTITIES (night encounters) ────────────────────────────────
  {
    id: 'shadow_the_hollow_warden',
    name: 'The Hollow Warden',
    class: 'shadow',
    encounterCondition: 'Encountered after 10 PM in low-foot-traffic districts',
    rarity: 'uncommon',
    threat: 3,
    shortDescription: 'A tall, featureless silhouette that paces familiar streets.',
    fullDescription: 'The Hollow Warden appears as a figure of absolute darkness — no features, no reflection, no shadow of its own. It paces routes that walkers have trodden a thousand times, as if rehearsing some ancient patrol. Scholars believe it is the accumulated memory of a route, solidified by decades of footsteps into something that approaches consciousness. It does not pursue, but those who follow it find themselves walking much further than intended.',
    aethericSignature: 'Absorbs ambient Aetheric light. Detectable by sudden instrument dimming.',
    sketchKey: 'hollow_warden',
    xpOnSighting: 150,
  },
  {
    id: 'shadow_mist_swimmer',
    name: 'The Mist Swimmer',
    class: 'shadow',
    encounterCondition: 'Foggy nights, near bodies of water',
    rarity: 'common',
    threat: 1,
    shortDescription: 'A luminous eel-like form that navigates the fog as if swimming.',
    fullDescription: 'The Mist Swimmer is benign — one of the few Shadow Entities classified as non-threatening. It moves through dense fog in long, sinuous curves, leaving a faint trail of phosphorescent Aetheric residue that persists for several minutes. Field explorers have noted that following a Mist Swimmer\'s trail often leads to places of unusual beauty or historical significance. The entity appears to be drawn to meaning rather than mere geography.',
    aethericSignature: 'Emits low-frequency Aetheric bioluminescence. Phosphorescent trail detectable by spectroscope.',
    sketchKey: 'mist_swimmer',
    xpOnSighting: 80,
  },
  {
    id: 'shadow_the_cartographer',
    name: 'The Unmapped Cartographer',
    class: 'shadow',
    encounterCondition: 'Midnight, near old city centres or historic map archives',
    rarity: 'rare',
    threat: 2,
    shortDescription: 'A hunched figure perpetually drawing maps in the air with a finger of light.',
    fullDescription: 'Reported across dozens of cities since 1847, always in the same posture: stooped over an imaginary table, drawing vast invisible maps with a finger that leaves briefly glowing traces. The maps it draws do not correspond to any known cartography. Those who have studied the glowing lines report that they depict routes through the city as it will appear, not as it currently exists. The Cartographer never acknowledges observers.',
    aethericSignature: 'Temporal Aetheric displacement. Instruments read date-stamps from the future.',
    sketchKey: 'cartographer',
    xpOnSighting: 250,
  },
  {
    id: 'shadow_pressure_wraith',
    name: 'The Pressure Wraith',
    class: 'shadow',
    encounterCondition: 'Before storms, when barometric pressure drops rapidly',
    rarity: 'uncommon',
    threat: 4,
    shortDescription: 'A churning mass of compressed shadow that moves against the wind.',
    fullDescription: 'The Pressure Wraith forms when atmospheric conditions align with Aetheric flux — specifically when barometric pressure drops more than 12 hPa in an hour. It appears as a dense, rotating mass of absolute darkness, visible even in the darkest night because objects behind it seem slightly more distant than they should. The Wraith moves directly into the wind, its presence accompanying rapid pressure changes. Explorers report a sensation of deep unease in its proximity, and compass needles spin freely within 50 metres.',
    aethericSignature: 'Electrostatic Aetheric field. Compasses non-functional within 50m radius.',
    sketchKey: 'pressure_wraith',
    xpOnSighting: 200,
  },

  // ─── SOLAR ANOMALIES (noon encounters) ──────────────────────────────────
  {
    id: 'solar_brass_pilgrim',
    name: 'The Brass Pilgrim',
    class: 'solar',
    encounterCondition: 'Between 11 AM and 1 PM, in direct sunlight',
    rarity: 'common',
    threat: 0,
    shortDescription: 'A figure clad in shining brass-coloured light, walking purposefully.',
    fullDescription: 'The Brass Pilgrim appears as a humanoid outline filled with concentrated sunlight filtered through an Aetheric prism — producing a distinctive burnished gold quality. Unlike most Solar Anomalies, the Pilgrim has observable purpose: it walks specific routes at a precise pace, always completing them before the sun moves past its apex. Scholars theorise it is the echo of an explorer who completed a significant journey at noon and was somehow preserved in the Aetheric record of the route.',
    aethericSignature: 'Solar Aetheric amplification. Instruments read 3-4x normal Aetheric intensity.',
    sketchKey: 'brass_pilgrim',
    xpOnSighting: 90,
  },
  {
    id: 'solar_meridian_bloom',
    name: 'The Meridian Bloom',
    class: 'solar',
    encounterCondition: 'Exactly at solar noon, in open spaces',
    rarity: 'rare',
    threat: 0,
    shortDescription: 'A radiant flower-form of pure light that blooms and vanishes at noon.',
    fullDescription: 'The Meridian Bloom is perhaps the most beautiful phenomenon in the Explorer\'s Bestiary. At the precise moment of solar noon — when the sun reaches its highest point — a blooming structure of pure Aetheric light materialises in open areas. The "petals" are rays of Aetheric energy arranged in mathematically perfect spirals, visible to the unaided eye as distortions in the air above the centre point. The event lasts exactly 90 seconds, then fades. No two Blooms have identical petal configurations.',
    aethericSignature: 'Perfect Fibonacci spiral Aetheric geometry. Unique configuration every occurrence.',
    sketchKey: 'meridian_bloom',
    xpOnSighting: 300,
  },
  {
    id: 'solar_sun_tracer',
    name: 'The Sun Tracer',
    class: 'solar',
    encounterCondition: 'Midday, along east-west oriented streets',
    rarity: 'uncommon',
    threat: 0,
    shortDescription: 'Thin lines of light that trace building edges and pavement cracks.',
    fullDescription: 'The Sun Tracer is not a being so much as a phenomenon: at peak solar noon, Aetheric energy concentrates along architectural edges — the borders between light and shadow — and causes those lines to glow faintly gold. The effect spreads like a slow vine along building facades, pavement joints, and kerb edges, tracing the exact boundary between sunlit and shaded surfaces. Explorers who photograph the effect have noted that the traced lines correspond precisely to the city\'s original 18th-century street grid, not its current layout.',
    aethericSignature: 'Architectural Aetheric tracing. Reveals historical street geometry.',
    sketchKey: 'sun_tracer',
    xpOnSighting: 120,
  },
  {
    id: 'solar_noon_giant',
    name: 'The Noon Giant',
    class: 'solar',
    encounterCondition: 'Midsummer solstice only, between 12:00 and 12:15',
    rarity: 'legendary',
    threat: 0,
    shortDescription: 'A colossal solar figure visible only on the longest day.',
    fullDescription: 'The Noon Giant has been documented precisely forty-seven times since systematic Aetheric records began in 1843. It appears only during the summer solstice, within a fifteen-minute window around solar noon. Its form is that of an immense human outline drawn entirely in solar Aetheric radiation — so bright that observers report temporary blindness if they look directly at its core. The Giant performs no action and acknowledges no observers. It stands, it blazes, and then it is gone. Every recorded sighting has occurred within 200 metres of a significant geographic or historical axis point.',
    aethericSignature: 'Maximum solar Aetheric saturation. Full instrument scale deflection at 500m range.',
    sketchKey: 'noon_giant',
    xpOnSighting: 1000,
  },
];

// ─── Charcoal-sketch SVG components ────────────────────────────────────────

function EntitySketch({ sketchKey, size = 80 }: { sketchKey: string; size?: number }) {
  const ink = Parchment.ink;
  const faded = Parchment.inkFaded;

  switch (sketchKey) {
    case 'hollow_warden':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          {/* Tall featureless silhouette */}
          <Path d="M36,68 L36,36 Q38,26 40,22 Q42,26 44,36 L44,68 Z" stroke={ink} strokeWidth="1.5" fill="none" strokeLinejoin="round" />
          {/* Head */}
          <Ellipse cx="40" cy="17" rx="7" ry="8" stroke={ink} strokeWidth="1.5" fill="none" />
          {/* Arms */}
          <Path d="M36,44 Q28,46 24,52" stroke={ink} strokeWidth="1.5" fill="none" />
          <Path d="M44,44 Q52,46 56,52" stroke={ink} strokeWidth="1.5" fill="none" />
          {/* Sketchy hatching on body */}
          <Line x1="37" y1="42" x2="43" y2="43" stroke={faded} strokeWidth="0.7" />
          <Line x1="37" y1="48" x2="43" y2="49" stroke={faded} strokeWidth="0.7" />
          <Line x1="37" y1="54" x2="43" y2="55" stroke={faded} strokeWidth="0.7" />
          <Line x1="37" y1="60" x2="43" y2="61" stroke={faded} strokeWidth="0.7" />
          {/* Shadow on ground */}
          <Ellipse cx="40" cy="71" rx="10" ry="3" stroke={ink} strokeWidth="0.8" fill="none" strokeDasharray="3,2" />
        </Svg>
      );

    case 'mist_swimmer':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          {/* Sinuous eel body */}
          <Path d="M12,40 Q20,28 28,40 Q36,52 44,40 Q52,28 60,40 Q66,48 70,42"
            stroke={ink} strokeWidth="2" fill="none" strokeLinecap="round" />
          {/* Fins */}
          <Path d="M24,35 Q26,26 28,28" stroke={ink} strokeWidth="1" fill="none" />
          <Path d="M44,35 Q46,26 48,28" stroke={ink} strokeWidth="1" fill="none" />
          {/* Head */}
          <Circle cx="70" cy="40" r="6" stroke={ink} strokeWidth="1.5" fill="none" />
          {/* Eye */}
          <Circle cx="72" cy="38" r="1.5" fill={ink} />
          {/* Phosphorescent trail */}
          <Path d="M12,43 Q20,47 28,43 Q36,39 44,43"
            stroke={faded} strokeWidth="1" fill="none" strokeDasharray="3,2" />
        </Svg>
      );

    case 'cartographer':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          {/* Hunched figure */}
          <Path d="M40,60 Q38,50 36,46 Q34,38 36,32 Q38,28 42,26 Q46,24 48,28 Q50,34 48,42 Q46,50 44,60 Z"
            stroke={ink} strokeWidth="1.5" fill="none" />
          {/* Head — bent over */}
          <Ellipse cx="44" cy="20" rx="6" ry="7" stroke={ink} strokeWidth="1.5" fill="none" />
          {/* Drawing arm */}
          <Path d="M48,38 Q58,36 65,30" stroke={ink} strokeWidth="1.5" fill="none" strokeLinecap="round" />
          {/* Finger */}
          <Circle cx="66" cy="29" r="2" stroke={ink} strokeWidth="1" fill="none" />
          {/* Glowing map lines from finger */}
          <Path d="M66,29 L72,22 L68,16 L60,18" stroke={faded} strokeWidth="1" fill="none" strokeDasharray="2,2" />
          <Path d="M66,29 L72,34 L70,40" stroke={faded} strokeWidth="1" fill="none" strokeDasharray="2,2" />
          {/* Legs */}
          <Path d="M40,60 Q38,66 36,72" stroke={ink} strokeWidth="1.5" fill="none" />
          <Path d="M44,60 Q44,66 46,72" stroke={ink} strokeWidth="1.5" fill="none" />
        </Svg>
      );

    case 'pressure_wraith':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          {/* Churning dark mass */}
          <Path d="M20,50 Q12,42 16,30 Q20,18 30,16 Q40,14 50,20 Q60,26 62,38 Q64,50 56,58 Q48,66 36,64 Q24,62 20,50 Z"
            stroke={ink} strokeWidth="1.5" fill="none" />
          {/* Inner turbulence */}
          <Path d="M28,44 Q32,36 36,38 Q40,40 42,34 Q44,28 48,32"
            stroke={ink} strokeWidth="1" fill="none" />
          <Path d="M24,38 Q30,30 34,32"
            stroke={faded} strokeWidth="0.8" fill="none" />
          <Path d="M44,46 Q50,40 54,44"
            stroke={faded} strokeWidth="0.8" fill="none" />
          {/* Spinning compass indicator */}
          <Circle cx="40" cy="40" r="8" stroke={faded} strokeWidth="0.8" fill="none" strokeDasharray="2,2" />
          <Line x1="40" y1="33" x2="40" y2="36" stroke={ink} strokeWidth="1" />
          <Line x1="47" y1="40" x2="44" y2="40" stroke={ink} strokeWidth="1" />
        </Svg>
      );

    case 'brass_pilgrim':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          {/* Walking figure, upright */}
          <Ellipse cx="40" cy="18" rx="7" ry="8" stroke={ink} strokeWidth="1.5" fill="none" />
          <Path d="M40,26 L40,50" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          {/* Arms — mid stride */}
          <Path d="M40,36 L30,42" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
          <Path d="M40,36 L52,30" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
          {/* Legs — striding */}
          <Path d="M40,50 L32,66" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
          <Path d="M40,50 L50,64" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
          {/* Aetheric glow rays */}
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, i) => {
            const rad = (angle * Math.PI) / 180;
            const x1 = 40 + Math.cos(rad) * 12;
            const y1 = 40 + Math.sin(rad) * 12;
            const x2 = 40 + Math.cos(rad) * 18;
            const y2 = 40 + Math.sin(rad) * 18;
            return <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={faded} strokeWidth="0.8" />;
          })}
        </Svg>
      );

    case 'meridian_bloom':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          {/* Fibonacci spiral petals */}
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((angle, i) => {
            const rad = (angle * Math.PI) / 180;
            const r = 12 + (i % 4) * 4;
            const x1 = 40 + Math.cos(rad) * 8;
            const y1 = 40 + Math.sin(rad) * 8;
            const x2 = 40 + Math.cos(rad) * r;
            const y2 = 40 + Math.sin(rad) * r;
            return <Path key={i} d={`M${x1},${y1} Q${(x1+x2)/2+6},${(y1+y2)/2-6} ${x2},${y2}`}
              stroke={i % 3 === 0 ? ink : faded} strokeWidth={i % 3 === 0 ? "1.2" : "0.8"} fill="none" />;
          })}
          {/* Core */}
          <Circle cx="40" cy="40" r="6" stroke={ink} strokeWidth="1.5" fill="none" />
          <Circle cx="40" cy="40" r="3" fill={ink} />
        </Svg>
      );

    case 'sun_tracer':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          {/* Building outline */}
          <Rect x="15" y="25" width="30" height="45" stroke={ink} strokeWidth="1.5" fill="none" />
          <Rect x="50" y="35" width="20" height="35" stroke={ink} strokeWidth="1.5" fill="none" />
          {/* Glowing traced edges */}
          <Line x1="15" y1="25" x2="45" y2="25" stroke={faded} strokeWidth="2" strokeDasharray="3,2" />
          <Line x1="45" y1="25" x2="50" y2="35" stroke={faded} strokeWidth="2" strokeDasharray="3,2" />
          <Line x1="50" y1="35" x2="70" y2="35" stroke={faded} strokeWidth="2" strokeDasharray="3,2" />
          {/* Ground */}
          <Line x1="10" y1="70" x2="72" y2="70" stroke={ink} strokeWidth="1.5" />
          {/* Sun at apex */}
          <Circle cx="40" cy="12" r="6" stroke={ink} strokeWidth="1.5" fill="none" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle, i) => {
            const rad = (angle * Math.PI) / 180;
            return <Line key={i} x1={40 + Math.cos(rad) * 8} y1={12 + Math.sin(rad) * 8}
              x2={40 + Math.cos(rad) * 12} y2={12 + Math.sin(rad) * 12}
              stroke={faded} strokeWidth="0.8" />;
          })}
        </Svg>
      );

    case 'noon_giant':
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          {/* Colossal silhouette dwarfing buildings */}
          <Ellipse cx="40" cy="10" rx="10" ry="12" stroke={ink} strokeWidth="2" fill="none" />
          <Path d="M40,22 L40,55" stroke={ink} strokeWidth="3" strokeLinecap="round" />
          <Path d="M40,34 L22,28" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <Path d="M40,34 L58,28" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <Path d="M40,55 L28,72" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          <Path d="M40,55 L52,72" stroke={ink} strokeWidth="2" strokeLinecap="round" />
          {/* Radiating immense energy */}
          {[0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220, 240, 260, 280, 300, 320, 340].map((angle, i) => {
            const rad = (angle * Math.PI) / 180;
            const r1 = 28;
            const r2 = 36;
            return <Line key={i} x1={40 + Math.cos(rad) * r1} y1={40 + Math.sin(rad) * r1}
              x2={40 + Math.cos(rad) * r2} y2={40 + Math.sin(rad) * r2}
              stroke={faded} strokeWidth="0.6" />;
          })}
          {/* Tiny city buildings for scale */}
          <Rect x="6" y="62" width="8" height="10" stroke={faded} strokeWidth="0.8" fill="none" />
          <Rect x="66" y="60" width="8" height="12" stroke={faded} strokeWidth="0.8" fill="none" />
        </Svg>
      );

    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Circle cx="40" cy="40" r="28" stroke={ink} strokeWidth="1.5" fill="none" strokeDasharray="4,3" />
          <Line x1="40" y1="14" x2="40" y2="66" stroke={faded} strokeWidth="1" />
          <Line x1="14" y1="40" x2="66" y2="40" stroke={faded} strokeWidth="1" />
        </Svg>
      );
  }
}

// ─── Rarity badge colours (on parchment) ─────────────────────────────────

const RARITY_COLORS: Record<string, string> = {
  common: Parchment.inkFaded,
  uncommon: Parchment.green,
  rare: '#1A4A8B',
  legendary: Parchment.red,
};

const THREAT_GLYPHS = ['—', '⚠', '⚠⚠', '⚠⚠⚠', '⚠⚠⚠⚠', '☠'];

// ─── Detail modal ─────────────────────────────────────────────────────────

function EntityDetailModal({
  entity,
  visible,
  onClose,
}: {
  entity: BestiaryEntity;
  visible: boolean;
  onClose: () => void;
}) {
  const rarityColor = RARITY_COLORS[entity.rarity] ?? Parchment.ink;

  return (
    <Modal transparent visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={detailStyles.overlay}>
        <Animated.View entering={FadeInDown.duration(300)} style={detailStyles.card}>
          <LinearGradient colors={[Parchment.bg, Parchment.bgDark]} style={StyleSheet.absoluteFill} />

          {/* Corner ornaments */}
          <View style={[detailStyles.corner, detailStyles.cTL]} />
          <View style={[detailStyles.corner, detailStyles.cTR]} />
          <View style={[detailStyles.corner, detailStyles.cBL]} />
          <View style={[detailStyles.corner, detailStyles.cBR]} />

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Classification strip */}
            <View style={[detailStyles.classStrip, entity.class === 'shadow' ? detailStyles.shadowStrip : detailStyles.solarStrip]}>
              <Text style={detailStyles.classStripText}>
                {entity.class === 'shadow' ? '🌙 SHADOW ENTITY' : '☀️ SOLAR ANOMALY'}
              </Text>
              <Text style={[detailStyles.rarityBadge, { color: rarityColor }]}>
                {entity.rarity.toUpperCase()}
              </Text>
            </View>

            {/* Sketch + name */}
            <View style={detailStyles.sketchArea}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={[detailStyles.paperLine, { top: 12 + i * 14 }]} />
              ))}
              <EntitySketch sketchKey={entity.sketchKey} size={80} />
            </View>

            <Text style={detailStyles.entityName}>{entity.name}</Text>
            <Text style={detailStyles.shortDesc}>{entity.shortDescription}</Text>

            {/* Stats row */}
            <View style={detailStyles.statsRow}>
              <View style={detailStyles.stat}>
                <Text style={detailStyles.statLabel}>THREAT</Text>
                <Text style={[detailStyles.statValue, { color: entity.threat >= 3 ? Parchment.red : Parchment.green }]}>
                  {THREAT_GLYPHS[entity.threat ?? 0]}
                </Text>
              </View>
              <View style={detailStyles.statDiv} />
              <View style={detailStyles.stat}>
                <Text style={detailStyles.statLabel}>SIGHTING XP</Text>
                <Text style={detailStyles.statValue}>+{entity.xpOnSighting}</Text>
              </View>
            </View>

            {/* Encounter condition */}
            <View style={detailStyles.conditionBox}>
              <Ionicons name="time-outline" size={12} color={Parchment.inkFaded} />
              <Text style={detailStyles.conditionText}>{entity.encounterCondition}</Text>
            </View>

            {/* Divider */}
            <View style={detailStyles.divider}>
              <View style={detailStyles.dividerLine} />
              <Text style={detailStyles.dividerGlyph}>§</Text>
              <View style={detailStyles.dividerLine} />
            </View>

            {/* Full description */}
            <Text style={detailStyles.fullDesc}>{entity.fullDescription}</Text>

            {/* Aetheric signature */}
            <View style={detailStyles.sigBox}>
              <Text style={detailStyles.sigLabel}>AETHERIC SIGNATURE</Text>
              <Text style={detailStyles.sigText}>{entity.aethericSignature}</Text>
            </View>
          </ScrollView>

          <TouchableOpacity style={detailStyles.closeBtn} onPress={onClose} activeOpacity={0.8}>
            <Text style={detailStyles.closeBtnText}>CLOSE ENTRY</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ─── Entity card ──────────────────────────────────────────────────────────

function EntityCard({
  entity,
  onPress,
}: {
  entity: BestiaryEntity;
  onPress: () => void;
}) {
  const rarityColor = RARITY_COLORS[entity.rarity] ?? Parchment.inkFaded;
  const classLabel = entity.class === 'shadow' ? '🌙 Shadow Entity' : '☀️ Solar Anomaly';

  return (
    <TouchableOpacity style={cardStyles.card} onPress={onPress} activeOpacity={0.82}>
      <LinearGradient colors={[Parchment.bg, Parchment.bgDark]} style={StyleSheet.absoluteFill} />

      <View style={cardStyles.sketchWrap}>
        <EntitySketch sketchKey={entity.sketchKey} size={52} />
      </View>

      <View style={cardStyles.info}>
        <View style={cardStyles.topRow}>
          <Text style={cardStyles.classLabel}>{classLabel}</Text>
          <Text style={[cardStyles.rarityTag, { color: rarityColor }]}>
            {entity.rarity.toUpperCase()}
          </Text>
        </View>
        <Text style={cardStyles.name} numberOfLines={1}>{entity.name}</Text>
        <Text style={cardStyles.shortDesc} numberOfLines={2}>{entity.shortDescription}</Text>
      </View>

      <Ionicons name="chevron-forward" size={14} color={Parchment.inkFaded} style={cardStyles.arrow} />
    </TouchableOpacity>
  );
}

// ─── Main component ────────────────────────────────────────────────────────

type BestiaryTab = 'shadow' | 'solar';

export function RegionalBestiary() {
  const [tab, setTab] = useState<BestiaryTab>('shadow');
  const [selected, setSelected] = useState<BestiaryEntity | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const filtered = BESTIARY.filter((e) => e.class === tab);

  const toggleSection = useCallback(() => {
    setIsExpanded((v) => !v);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, []);

  return (
    <View style={bestiaryStyles.container}>
      {/* Section header */}
      <TouchableOpacity
        style={bestiaryStyles.sectionHeader}
        onPress={toggleSection}
        activeOpacity={0.8}
      >
        <View style={bestiaryStyles.headerLeft}>
          <View style={bestiaryStyles.headerIconWrap}>
            <Text style={bestiaryStyles.headerIconText}>🐉</Text>
          </View>
          <View>
            <Text style={bestiaryStyles.sectionTitle}>REGIONAL BESTIARY</Text>
            <Text style={bestiaryStyles.sectionSub}>Field Catalog of Aetheric Entities</Text>
          </View>
        </View>
        <Ionicons
          name={isExpanded ? 'chevron-up' : 'chevron-down'}
          size={16}
          color="#C8A84E"
        />
      </TouchableOpacity>

      {isExpanded && (
        <Animated.View entering={FadeIn.duration(300)}>
          {/* Tab bar */}
          <View style={bestiaryStyles.tabBar}>
            {([
              { id: 'shadow', label: '🌙 SHADOW ENTITIES', sub: 'Encountered at night' },
              { id: 'solar', label: '☀️ SOLAR ANOMALIES', sub: 'Encountered at noon' },
            ] as const).map((t) => (
              <TouchableOpacity
                key={t.id}
                style={[bestiaryStyles.tab, tab === t.id && bestiaryStyles.tabActive]}
                onPress={() => {
                  setTab(t.id);
                  Haptics.selectionAsync();
                }}
                activeOpacity={0.8}
              >
                <Text style={[bestiaryStyles.tabText, tab === t.id && bestiaryStyles.tabTextActive]}>
                  {t.label}
                </Text>
                <Text style={bestiaryStyles.tabSub}>{t.sub}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Entity list */}
          <View style={bestiaryStyles.list}>
            {filtered.map((entity, i) => (
              <Animated.View key={entity.id} entering={FadeInDown.delay(i * 60).duration(300)}>
                <EntityCard
                  entity={entity}
                  onPress={() => {
                    setSelected(entity);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  }}
                />
              </Animated.View>
            ))}
          </View>

          {/* Catalog footer */}
          <View style={bestiaryStyles.footer}>
            <View style={bestiaryStyles.footerLine} />
            <Text style={bestiaryStyles.footerText}>
              {`${BESTIARY.length} entities catalogued · ${BESTIARY.filter(e => e.rarity === 'legendary').length} legendary`}
            </Text>
            <View style={bestiaryStyles.footerLine} />
          </View>
        </Animated.View>
      )}

      {/* Detail modal */}
      {selected ? (
        <EntityDetailModal
          entity={selected}
          visible={selected !== null}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </View>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────────

const bestiaryStyles = StyleSheet.create({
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
    borderTopColor: 'rgba(200,168,78,0.1)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(200,168,78,0.1)',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(200,168,78,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconText: {
    fontSize: 16,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: '#C8A84E',
  },
  sectionSub: {
    fontSize: 9,
    letterSpacing: 1,
    color: '#7A6B58',
    marginTop: 2,
  },
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(200,168,78,0.2)',
    overflow: 'hidden',
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(27,38,49,0.6)',
  },
  tabActive: {
    backgroundColor: 'rgba(200,168,78,0.1)',
    borderBottomWidth: 2,
    borderBottomColor: '#C8A84E',
  },
  tabText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: '#7A6B58',
  },
  tabTextActive: {
    color: '#C8A84E',
  },
  tabSub: {
    fontSize: 8,
    color: '#566573',
    marginTop: 2,
  },
  list: {
    paddingHorizontal: 16,
    gap: 10,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  footerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(200,168,78,0.15)',
  },
  footerText: {
    fontSize: 9,
    color: '#7A6B58',
    letterSpacing: 1,
    fontStyle: 'italic',
  },
});

const cardStyles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: `${Parchment.inkFaded}40`,
    overflow: 'hidden',
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 12,
  },
  sketchWrap: {
    width: 60,
    height: 60,
    borderRadius: 4,
    backgroundColor: Parchment.bgDark,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: `${Parchment.ink}20`,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  classLabel: {
    fontSize: 9,
    color: Parchment.inkFaded,
    letterSpacing: 0.5,
  },
  rarityTag: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1,
  },
  name: {
    fontSize: 13,
    fontWeight: '700',
    color: Parchment.ink,
  },
  shortDesc: {
    fontSize: 10.5,
    color: Parchment.inkLight,
    lineHeight: 15,
    fontStyle: 'italic',
  },
  arrow: {
    marginLeft: 4,
  },
});

const detailStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26,18,8,0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '88%',
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: `${Parchment.ink}40`,
    padding: 20,
    overflow: 'hidden',
  },
  corner: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderColor: Parchment.inkFaded,
  },
  cTL: { top: 6, left: 6, borderTopWidth: 1.5, borderLeftWidth: 1.5 },
  cTR: { top: 6, right: 6, borderTopWidth: 1.5, borderRightWidth: 1.5 },
  cBL: { bottom: 46, left: 6, borderBottomWidth: 1.5, borderLeftWidth: 1.5 },
  cBR: { bottom: 46, right: 6, borderBottomWidth: 1.5, borderRightWidth: 1.5 },
  classStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    marginBottom: 14,
  },
  shadowStrip: {
    backgroundColor: 'rgba(44,27,14,0.15)',
    borderWidth: 1,
    borderColor: `${Parchment.ink}25`,
  },
  solarStrip: {
    backgroundColor: 'rgba(200,168,78,0.15)',
    borderWidth: 1,
    borderColor: `${Parchment.inkFaded}40`,
  },
  classStripText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    color: Parchment.ink,
  },
  rarityBadge: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  sketchArea: {
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 10,
  },
  paperLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: `${Parchment.ink}10`,
  },
  entityName: {
    fontSize: 18,
    fontWeight: '800',
    color: Parchment.ink,
    textAlign: 'center',
    marginBottom: 4,
  },
  shortDesc: {
    fontSize: 12,
    color: Parchment.inkLight,
    textAlign: 'center',
    fontStyle: 'italic',
    marginBottom: 12,
    lineHeight: 18,
  },
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: `${Parchment.ink}20`,
    paddingVertical: 8,
    marginBottom: 10,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  statLabel: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 2,
    color: Parchment.inkFaded,
  },
  statValue: {
    fontSize: 14,
    fontWeight: '700',
    color: Parchment.ink,
  },
  statDiv: {
    width: 1,
    backgroundColor: `${Parchment.ink}20`,
    marginVertical: 4,
  },
  conditionBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 4,
    backgroundColor: `${Parchment.inkFaded}15`,
    marginBottom: 12,
  },
  conditionText: {
    fontSize: 10,
    color: Parchment.inkFaded,
    fontStyle: 'italic',
    flex: 1,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: `${Parchment.ink}20`,
  },
  dividerGlyph: {
    fontSize: 12,
    color: Parchment.inkFaded,
  },
  fullDesc: {
    fontSize: 12,
    lineHeight: 20,
    color: Parchment.inkLight,
    fontStyle: 'italic',
    marginBottom: 12,
  },
  sigBox: {
    padding: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: `${Parchment.ink}20`,
    borderStyle: 'dashed',
    gap: 4,
  },
  sigLabel: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 2,
    color: Parchment.inkFaded,
  },
  sigText: {
    fontSize: 11,
    color: Parchment.inkLight,
    lineHeight: 16,
  },
  closeBtn: {
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: `${Parchment.ink}30`,
    alignItems: 'center',
    backgroundColor: `${Parchment.ink}08`,
  },
  closeBtnText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 3,
    color: Parchment.inkLight,
  },
});
