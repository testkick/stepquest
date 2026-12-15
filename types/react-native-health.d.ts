/**
 * Type definitions for react-native-health
 */

declare module 'react-native-health' {
  export interface HealthKitPermissions {
    permissions: {
      read: string[];
      write: string[];
    };
  }

  export interface HealthValue {
    value: number;
    startDate?: string;
    endDate?: string;
  }

  export interface HealthInputOptions {
    startDate: string;
    endDate: string;
    ascending?: boolean;
    limit?: number;
  }

  export interface HealthSampleInput {
    type: string;
    value: number;
    startDate?: string;
    endDate?: string;
    unit?: string;
  }

  export interface AppleHealthKit {
    Constants: {
      Permissions: {
        Steps: string;
        DistanceWalkingRunning: string;
        ActiveEnergyBurned: string;
        Height: string;
        Weight: string;
        HeartRate: string;
        BloodGlucose: string;
        BloodPressureDiastolic: string;
        BloodPressureSystolic: string;
      };
    };

    initHealthKit(
      permissions: HealthKitPermissions,
      callback: (error: string | null) => void
    ): void;

    isAvailable(callback: (error: string, available: boolean) => void): void;

    /**
     * Checks whether HealthKit is available on the current device/OS.
     * Returns true for real iPhones running iOS 8+; false on iPads (some),
     * simulators (depending on OS version), and all non-iOS platforms.
     * Use this as a bridge-readiness probe before calling initHealthKit.
     */
    isHealthDataAvailable(callback: (error: string, available: boolean) => void): void;

    getStepCount(
      options: HealthInputOptions,
      callback: (error: string, results: HealthValue) => void
    ): void;

    getDistanceWalkingRunning(
      options: HealthInputOptions,
      callback: (error: string, results: HealthValue) => void
    ): void;

    getActiveEnergyBurned(
      options: HealthInputOptions,
      callback: (error: string, results: HealthValue) => void
    ): void;

    /**
     * Saves a health sample to the HealthKit store.
     * Used to write data like steps, weight, etc.
     * Writing at least one sample forces iOS to register the app as a
     * valid data source in Health → Data Access & Devices → Apps.
     */
    saveSteps(
      options: { value: number; startDate: string; endDate: string },
      callback: (error: string, result: boolean) => void
    ): void;

    /**
     * Saves a weight sample to HealthKit.
     */
    saveWeight(
      options: { value: number; unit?: string; startDate?: string },
      callback: (error: string, result: boolean) => void
    ): void;

    /**
     * Queries the current request status for authorization.
     * Uses HKHealthStore.getRequestStatusForAuthorization to determine
     * whether calling requestAuthorization would prompt the user.
     *
     * Returns:
     *  - 0: Unknown
     *  - 1: shouldRequest — calling requestAuthorization will prompt the user
     *  - 2: unnecessary — permissions were already resolved (granted or denied)
     *
     * This is distinct from getAuthorizationStatus which only checks write status.
     * getRequestStatusForAuthorization checks BOTH read and write types and tells
     * you definitively whether the OS will show a prompt on the next request call.
     */
    getRequestStatusForAuthorization(
      permissions: HealthKitPermissions,
      callback: (error: string, result: { status: number }) => void
    ): void;
  }

  const AppleHealthKit: AppleHealthKit;
  export default AppleHealthKit;
}
