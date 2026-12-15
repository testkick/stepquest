/**
 * Virtual Expedition Context
 *
 * Manages the "Virtual Expedition" (The San Francisco Simulation) feature.
 * When active, the app uses simulated GPS coordinates centered on San Francisco
 * instead of real device location — presenting the experience as a curated
 * exploration mode rather than a developer demo.
 *
 * Persisted to AsyncStorage so the simulation state survives app restarts.
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { virtualExpeditionStore } from '@/services/virtualExpeditionStore';

const STORAGE_KEY = '@stepquest:virtual_expedition_active';

// ============================================================================
// Context type
// ============================================================================
interface VirtualExpeditionContextType {
  /** Whether "The San Francisco Simulation" is currently active */
  isVirtualExpeditionActive: boolean;
  /** Toggle the simulation on or off */
  toggleVirtualExpedition: () => void;
  /** Conclude (deactivate) the simulation — maps to "Conclude Simulation" CTA */
  concludeSimulation: () => void;
  /** True while initial AsyncStorage load is in progress */
  isLoading: boolean;
}

const VirtualExpeditionContext = createContext<VirtualExpeditionContextType>({
  isVirtualExpeditionActive: false,
  toggleVirtualExpedition: () => {},
  concludeSimulation: () => {},
  isLoading: true,
});

// ============================================================================
// Provider
// ============================================================================
export function VirtualExpeditionProvider({ children }: { children: ReactNode }) {
  const [isActive, setIsActive] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Rehydrate from AsyncStorage on mount
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        const active = stored === 'true';
        setIsActive(active);
        virtualExpeditionStore.setActive(active);
      })
      .catch(() => {
        // Default to inactive on storage failure
        virtualExpeditionStore.setActive(false);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const persist = useCallback((active: boolean) => {
    setIsActive(active);
    virtualExpeditionStore.setActive(active);
    AsyncStorage.setItem(STORAGE_KEY, active ? 'true' : 'false').catch(() => {});
  }, []);

  const toggleVirtualExpedition = useCallback(() => {
    persist(!isActive);
  }, [isActive, persist]);

  const concludeSimulation = useCallback(() => {
    persist(false);
  }, [persist]);

  return (
    <VirtualExpeditionContext.Provider
      value={{
        isVirtualExpeditionActive: isActive,
        toggleVirtualExpedition,
        concludeSimulation,
        isLoading,
      }}
    >
      {children}
    </VirtualExpeditionContext.Provider>
  );
}

// ============================================================================
// Hook
// ============================================================================
export function useVirtualExpedition(): VirtualExpeditionContextType {
  return useContext(VirtualExpeditionContext);
}

export default VirtualExpeditionContext;
