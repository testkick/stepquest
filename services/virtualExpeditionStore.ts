/**
 * Virtual Expedition Store
 *
 * Module-level singleton store for the "Virtual Expedition" (San Francisco Simulation)
 * mode. Using a store pattern (vs. context-only) allows hooks like useLocation to
 * subscribe and react without prop-drilling or circular context imports.
 */

// San Francisco Simulation coordinates — the heart of the Virtual Expedition
export const SF_SIMULATION_COORDS = {
  latitude: 37.78825,
  longitude: -122.4324,
};

type Listener = (active: boolean) => void;

class VirtualExpeditionStoreClass {
  private _isActive = false;
  private _listeners: Set<Listener> = new Set();

  get isActive(): boolean {
    return this._isActive;
  }

  setActive(active: boolean) {
    if (this._isActive === active) return;
    this._isActive = active;
    this._listeners.forEach((l) => {
      try { l(active); } catch { /* ignore listener errors */ }
    });
  }

  subscribe(listener: Listener): () => void {
    this._listeners.add(listener);
    return () => { this._listeners.delete(listener); };
  }
}

export const virtualExpeditionStore = new VirtualExpeditionStoreClass();
export default virtualExpeditionStore;
