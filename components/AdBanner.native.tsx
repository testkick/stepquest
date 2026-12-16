/**
 * Anchored adaptive AdMob banner. Renders nothing until consent/SDK start
 * succeed, when no production unit ID is configured, or if the ad fails to load.
 */

import React, { useEffect, useState } from 'react';
import { View, StyleProp, ViewStyle } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { initAds, BANNER_UNIT_ID } from '@/services/ads';

export function AdBanner({ style }: { style?: StyleProp<ViewStyle> }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    initAds().then((ok) => { if (alive) setReady(ok); });
    return () => { alive = false; };
  }, []);

  if (!BANNER_UNIT_ID || !ready || failed) return null;

  return (
    <View style={[{ alignItems: 'center', marginVertical: 12 }, style]} accessibilityLabel="Advertisement">
      <BannerAd
        unitId={BANNER_UNIT_ID}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        onAdFailedToLoad={() => setFailed(true)}
      />
    </View>
  );
}
