/**
 * Device Identity Service for Stepquest
 * Handles device identification only. IDFA/ATT logic removed.
 */

import { Platform } from 'react-native';

type PermissionStatus = 'granted' | 'denied' | 'undetermined' | 'restricted';

export interface DeviceInfo {
  deviceId: string;
  trackingStatus: PermissionStatus | null;
  platform: 'ios' | 'android' | 'web';
}

let applicationModule: {
  getIosIdForVendorAsync: () => Promise<string | null>;
  getAndroidId: () => string | null;
} | null = null;

let modulesLoaded = false;

const loadModules = (): boolean => {
  if (modulesLoaded) {
    return applicationModule !== null;
  }

  modulesLoaded = true;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    applicationModule = require('expo-application');
  } catch (error) {
    console.warn('expo-application not available:', error);
    applicationModule = null;
  }

  return applicationModule !== null;
};

/** Stub — ATT removed */
export const requestTrackingPermission = async (): Promise<PermissionStatus | null> => null;

/** Stub — ATT removed */
export const getTrackingStatus = async (): Promise<PermissionStatus | null> => null;

/**
 * Get the unique device identifier
 * - iOS: Uses IDFV (Identifier for Vendor)
 * - Android: Uses Android ID
 * - Web: Returns null
 */
export const getDeviceId = async (): Promise<string | null> => {
  loadModules();

  if (!applicationModule) {
    console.log('Application module not available, cannot get device ID');
    return null;
  }

  try {
    if (Platform.OS === 'ios') {
      const idfv = await applicationModule.getIosIdForVendorAsync();
      return idfv;
    } else if (Platform.OS === 'android') {
      const androidId = applicationModule.getAndroidId();
      return androidId;
    } else {
      return null;
    }
  } catch (error) {
    console.error('Error getting device ID:', error);
    return null;
  }
};

/** Returns device ID (IDFA no longer available) */
export const getAdvertisingId = async (): Promise<string | null> => {
  return getDeviceId();
};

export const getDeviceInfo = async (_requestPermission: boolean = false): Promise<DeviceInfo> => {
  const deviceId = await getDeviceId();

  return {
    deviceId: deviceId || 'unknown',
    trackingStatus: null,
    platform: Platform.OS as 'ios' | 'android' | 'web',
  };
};

export const initializeDeviceTracking = async (): Promise<DeviceInfo> => {
  const deviceInfo = await getDeviceInfo(false);

  console.log('Device info initialized:', {
    platform: deviceInfo.platform,
    hasDeviceId: deviceInfo.deviceId !== 'unknown',
  });

  return deviceInfo;
};
