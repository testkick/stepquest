/**
 * ============================================================================
 * 🛡️ MAP ERROR BOUNDARY — Crash Isolation for Map & Carousel
 * ============================================================================
 *
 * Prevents uncaught render-phase exceptions from crashing the entire app
 * during rapid carousel swiping, map transitions, or polyline stress.
 *
 * ARCHITECTURE:
 * - Wraps the MapView + carousel overlay as a single isolation zone.
 * - On error: renders a lightweight recovery UI instead of a white screen.
 * - Auto-recovery: attempts to re-mount children after a brief cooldown,
 *   giving the native bridge time to drain its command queue.
 * - Error details are logged for diagnostics but never block the user.
 *
 * USAGE:
 *   <MapErrorBoundary>
 *     <MapView ... />
 *     <HorizontalQuestCarousel ... />
 *   </MapErrorBoundary>
 */

import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';

interface MapErrorBoundaryProps {
  children: ReactNode;
  /** Optional fallback component. Receives reset callback. */
  fallback?: (props: { error: Error; resetError: () => void }) => ReactNode;
}

interface MapErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorCount: number;
  isAutoRecovering: boolean;
}

// Maximum auto-recovery attempts before requiring manual tap
const MAX_AUTO_RECOVERIES = 3;
// Cooldown before auto-recovery attempt (ms) — gives native bridge time to drain
const AUTO_RECOVERY_DELAY_MS = 1500;

export class MapErrorBoundary extends Component<MapErrorBoundaryProps, MapErrorBoundaryState> {
  private autoRecoveryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(props: MapErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorCount: 0,
      isAutoRecovering: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<MapErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Log full error for diagnostics
    console.error(
      `🛡️ MAP ERROR BOUNDARY: Caught render error (#${this.state.errorCount + 1})`,
      {
        message: error.message,
        stack: error.stack?.split('\n').slice(0, 5).join('\n'),
        componentStack: errorInfo.componentStack?.split('\n').slice(0, 8).join('\n'),
        platform: Platform.OS,
      }
    );

    this.setState(
      (prev) => ({ errorCount: prev.errorCount + 1 }),
      () => {
        // Attempt auto-recovery if under the limit
        if (this.state.errorCount <= MAX_AUTO_RECOVERIES) {
          this.scheduleAutoRecovery();
        }
      }
    );
  }

  componentWillUnmount(): void {
    if (this.autoRecoveryTimer) {
      clearTimeout(this.autoRecoveryTimer);
      this.autoRecoveryTimer = null;
    }
  }

  private scheduleAutoRecovery = (): void => {
    if (this.autoRecoveryTimer) {
      clearTimeout(this.autoRecoveryTimer);
    }
    this.setState({ isAutoRecovering: true });
    this.autoRecoveryTimer = setTimeout(() => {
      this.autoRecoveryTimer = null;
      this.setState({
        hasError: false,
        error: null,
        isAutoRecovering: false,
      });
      if (__DEV__) {
        console.log('🛡️ MAP ERROR BOUNDARY: Auto-recovery attempted');
      }
    }, AUTO_RECOVERY_DELAY_MS);
  };

  private handleManualReset = (): void => {
    if (this.autoRecoveryTimer) {
      clearTimeout(this.autoRecoveryTimer);
      this.autoRecoveryTimer = null;
    }
    this.setState({
      hasError: false,
      error: null,
      errorCount: 0,
      isAutoRecovering: false,
    });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      // Use custom fallback if provided
      if (this.props.fallback && this.state.error) {
        return this.props.fallback({
          error: this.state.error,
          resetError: this.handleManualReset,
        });
      }

      // Default recovery UI
      return (
        <View style={boundaryStyles.container}>
          <View style={boundaryStyles.card}>
            {this.state.isAutoRecovering ? (
              <>
                <Text style={boundaryStyles.icon}>🔄</Text>
                <Text style={boundaryStyles.title}>Recovering...</Text>
                <Text style={boundaryStyles.subtitle}>
                  Map is resetting. One moment.
                </Text>
              </>
            ) : (
              <>
                <Text style={boundaryStyles.icon}>🗺️</Text>
                <Text style={boundaryStyles.title}>Map Interrupted</Text>
                <Text style={boundaryStyles.subtitle}>
                  Something went wrong with the map display.
                </Text>
                <TouchableOpacity
                  style={boundaryStyles.button}
                  onPress={this.handleManualReset}
                  activeOpacity={0.7}
                >
                  <Text style={boundaryStyles.buttonText}>Tap to Reload Map</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

const boundaryStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
    marginHorizontal: 32,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  icon: {
    fontSize: 48,
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#fff',
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.6)',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  button: {
    backgroundColor: 'rgba(99, 102, 241, 0.9)',
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 14,
    shadowColor: '#6366F1',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
    letterSpacing: -0.2,
  },
});
