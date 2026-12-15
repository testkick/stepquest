/**
 * Tracking Hook — STUB (IDFA/ATT removed)
 *
 * Returns a static "unavailable" state so existing consumers compile.
 */

export interface UseTrackingResult {
  status: 'unavailable';
  idfa: null;
  isChecking: false;
  isAuthorized: false;
  isModuleAvailable: false;
  error?: string;
  recheckTracking: () => Promise<void>;
}

export const useTracking = (): UseTrackingResult => ({
  status: 'unavailable',
  idfa: null,
  isChecking: false,
  isAuthorized: false,
  isModuleAvailable: false,
  recheckTracking: async () => {},
});

export default useTracking;
