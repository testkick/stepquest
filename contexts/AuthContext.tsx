/**
 * Authentication Context for Stepquest Explorer (Clerk)
 *
 * Sign-in methods:
 *   - Sign in with Apple (native)
 *   - Email one-time code (works for new and returning users; no passwords)
 *
 * The context keeps the same `user` / `session` / `isAuthenticated` shape the
 * rest of the app already reads, so screens and hooks are unchanged.
 *
 * ============================================================================
 * TELEMETRY DATA CAPTURED ON AUTH:
 * ============================================================================
 * - Anonymous Device UUID -> profiles.device_id + profiles.anonymous_device_id
 * - IP Address -> profiles.last_ip_address
 * - Session Start Timestamp -> profiles.updated_at
 * ============================================================================
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useAuth as useClerkAuth, useUser, useSignIn, useSignUp, useClerk } from '@clerk/expo';
import { useSignInWithApple } from '@clerk/expo/apple';
import { isAuthConfigured, toAppUser, getAccessToken, AppUser, AppSession } from '@/lib/authClient';
import { db } from '@/lib/db';
import { syncLocalDataToCloud, updateUserIPAddress, SyncProgress } from '@/services/storage';
import { claimAnonymousData, ClaimProgress } from '@/services/dataReconciliation';
import { getAnonymousDeviceId, initializeAnonymousDeviceId } from '@/services/anonymousDeviceId';
import { initializeIPCapture, getPublicIPAddress } from '@/services/ipService';
import { SyncOverlay } from '@/components/SyncOverlay';

interface AuthResult {
  error: (Error & { code?: string }) | null;
}

interface AuthContextType {
  user: AppUser | null;
  session: AppSession | null;
  isLoading: boolean;
  /** Step 1 of email sign-in: sends a 6-digit code. `isNewUser` is true for first-time emails. */
  sendEmailCode: (email: string) => Promise<AuthResult & { isNewUser?: boolean }>;
  /** Step 2 of email sign-in: verifies the code and signs the user in. */
  verifyEmailCode: (code: string) => Promise<AuthResult & { isNewUser?: boolean }>;
  /** Native Sign in with Apple (iOS). */
  signInWithApple: () => Promise<AuthResult & { isNewUser?: boolean; cancelled?: boolean }>;
  /** Step 1 of an email change: sends a code to the new address. */
  updateEmail: (newEmail: string) => Promise<AuthResult>;
  /** Step 2 of an email change: verifies the code and makes it the primary email. */
  confirmEmailUpdate: (code: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  isAuthenticated: boolean;
  lastSyncTimestamp: number | null; // Timestamp of last data sync completion
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const notConfigured = (): AuthResult => {
  const e = new Error('Sign-in is not configured in this build.') as Error & { code?: string };
  e.code = 'AUTH_NOT_CONFIGURED';
  return { error: e };
};

/** Normalise Clerk errors into Error objects with a code. */
const toError = (err: any, fallback = 'Something went wrong. Please try again.'): Error & { code?: string } => {
  const first = err?.errors?.[0];
  const e = new Error(first?.longMessage || first?.message || err?.longMessage || err?.message || fallback) as Error & { code?: string };
  e.code = first?.code || err?.code;
  return e;
};

/**
 * Sync device identifiers and IP address to user profile
 * Includes:
 * - Anonymous device ID (UUID-based, privacy-respecting)
 * - IP address (for security monitoring)
 * - Session start timestamp (for analytics)
 */
const syncDeviceIdentifiers = async (userId: string): Promise<{
  deviceId: string | null;
  ipAddress: string | null;
  sessionStartedAt: string;
}> => {
  if (__DEV__) { console.log('Device identifier sync starting for user:', userId.substring(0, 8) + '...'); }

  const sessionStartedAt = new Date().toISOString();
  let deviceId: string | null = null;
  let ipAddress: string | null = null;

  try {
    // ========================================================================
    // STEP 1: Sync Anonymous Device ID (UUID-based, always available)
    // ========================================================================
    if (__DEV__) { console.log('[1/3] Syncing Anonymous Device UUID...'); }
    deviceId = await getAnonymousDeviceId();
    if (deviceId) {
      const { error: deviceError } = await db
        .from('profiles')
        .update({
          device_id: deviceId,
          anonymous_device_id: deviceId,
          updated_at: sessionStartedAt,
        })
        .eq('id', userId);

      if (deviceError) {
        console.error('Device ID sync failed:', deviceError.message);
      } else {
        if (__DEV__) { console.log('Device UUID synced:', deviceId.substring(0, 8) + '...'); }
      }
    } else {
      if (__DEV__) { console.warn('Could not get device ID'); }
    }

    // ========================================================================
    // STEP 2: Sync IP Address
    // ========================================================================
    if (__DEV__) { console.log('[2/3] Capturing IP Address...'); }
    ipAddress = await getPublicIPAddress();
    if (ipAddress) {
      await updateUserIPAddress(userId, ipAddress);
      if (__DEV__) { console.log('IP Address captured'); }
    } else {
      if (__DEV__) { console.log('Could not capture IP address (network may be unavailable)'); }
    }

    // ========================================================================
    // STEP 3: Log Session Start Timestamp
    // ========================================================================
    if (__DEV__) {
      console.log('[3/3] Session timestamp recorded:', sessionStartedAt);
      console.log('Auth telemetry sync complete:', {
        deviceUUID: !!deviceId,
        ipAddress: !!ipAddress,
      });
    }

    return { deviceId, ipAddress, sessionStartedAt };
  } catch (error) {
    console.error('Device identifier sync encountered an error:', error);
    return { deviceId, ipAddress, sessionStartedAt };
  }
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, userId } = useClerkAuth();
  const { user: clerkUser } = useUser();
  const clerk = useClerk();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { startAppleAuthenticationFlow } = useSignInWithApple();

  const user = useMemo(() => (isSignedIn ? toAppUser(clerkUser) : null), [isSignedIn, clerkUser]);
  const [session, setSession] = useState<AppSession | null>(null);

  // Guest-to-Cloud Legacy Sync state
  const [syncProgress, setSyncProgress] = useState<SyncProgress | null>(null);
  const [showSyncOverlay, setShowSyncOverlay] = useState(false);
  const [lastSyncTimestamp, setLastSyncTimestamp] = useState<number | null>(null);

  // Which email flow is in progress ('signIn' for returning users, 'signUp' for new ones)
  const emailFlowRef = useRef<'signIn' | 'signUp' | null>(null);
  // Set by our own sign-in methods so the post-auth effect knows to claim guest data
  const pendingPostAuthRef = useRef(false);
  const lastUserIdRef = useRef<string | null>(null);
  const pendingEmailRef = useRef<any>(null);

  // Initialize anonymous device ID and IP capture on app startup
  useEffect(() => {
    initializeAnonymousDeviceId().catch((err) => {
      console.error('Failed to initialize anonymous device ID:', err);
    });
    initializeIPCapture().catch((err) => {
      console.error('Failed to initialize IP capture:', err);
    });
  }, []);

  // Keep a Supabase-shaped session object for screens that read session.access_token
  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setSession(null);
      return;
    }
    getAccessToken().then((token) => {
      if (!cancelled) setSession(token ? { access_token: token, user } : null);
    });
    return () => { cancelled = true; };
  }, [user]);

  // Guest data claim + device sync after sign-in (or plain device sync on restore)
  const runPostAuth = useCallback(async (uid: string) => {
    try {
      setShowSyncOverlay(true);
      if (__DEV__) { console.log('[post-auth 1/3] Claiming anonymous cloud data...'); }
      await claimAnonymousData(uid, (progress: ClaimProgress) => {
        setSyncProgress({
          stage: progress.stage as any,
          current: progress.current,
          total: progress.total,
          message: progress.message,
        });
      });
      if (__DEV__) { console.log('[post-auth 2/3] Syncing local data to cloud...'); }
      await syncLocalDataToCloud(uid, (progress) => setSyncProgress(progress));
      setTimeout(() => {
        setShowSyncOverlay(false);
        setSyncProgress(null);
        setLastSyncTimestamp(Date.now());
      }, 1500);
    } catch (syncError) {
      console.error('Sync failed after sign-in (guest data kept locally, will retry):', syncError);
      setShowSyncOverlay(false);
      setSyncProgress(null);
    }
    if (__DEV__) { console.log('[post-auth 3/3] Syncing device telemetry...'); }
    try {
      await syncDeviceIdentifiers(uid);
    } catch (deviceError) {
      if (__DEV__) { console.warn('Device identifier sync failed (non-critical):', deviceError); }
    }
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    const uid = isSignedIn ? userId ?? null : null;
    if (uid && uid !== lastUserIdRef.current) {
      if (pendingPostAuthRef.current) {
        pendingPostAuthRef.current = false;
        runPostAuth(uid);
      } else {
        // Restored session on app launch
        syncDeviceIdentifiers(uid);
      }
    }
    lastUserIdRef.current = uid;
  }, [isLoaded, isSignedIn, userId, runPostAuth]);

  // --------------------------------------------------------------------------
  // Email one-time code
  // --------------------------------------------------------------------------
  const sendEmailCode = useCallback(async (email: string) => {
    if (!isAuthConfigured || !signIn || !signUp) return notConfigured();
    const identifier = email.trim().toLowerCase();
    try {
      // Returning user?
      const created = await signIn.create({ identifier });
      if (!created.error) {
        const sent = await signIn.emailCode.sendCode({ emailAddress: identifier });
        if (sent.error) return { error: toError(sent.error) };
        emailFlowRef.current = 'signIn';
        return { error: null, isNewUser: false };
      }
      const code = (created.error as any)?.errors?.[0]?.code || (created.error as any)?.code;
      if (code !== 'form_identifier_not_found') return { error: toError(created.error) };

      // New user: create the account and send the verification code
      const su = await signUp.create({ emailAddress: identifier });
      if (su.error) return { error: toError(su.error) };
      const sent = await signUp.verifications.sendEmailCode();
      if (sent.error) return { error: toError(sent.error) };
      emailFlowRef.current = 'signUp';
      return { error: null, isNewUser: true };
    } catch (err) {
      return { error: toError(err) };
    }
  }, [signIn, signUp]);

  const verifyEmailCode = useCallback(async (code: string) => {
    if (!isAuthConfigured || !signIn || !signUp) return notConfigured();
    try {
      if (emailFlowRef.current === 'signUp') {
        const res = await signUp.verifications.verifyEmailCode({ code: code.trim() });
        if (res.error) return { error: toError(res.error) };
        if (signUp.status !== 'complete') {
          return { error: new Error(`Sign-up needs more information (${signUp.missingFields.join(', ') || signUp.status}). Check the Clerk dashboard settings.`) };
        }
        pendingPostAuthRef.current = true;
        const fin = await signUp.finalize();
        if (fin.error) {
          pendingPostAuthRef.current = false;
          return { error: toError(fin.error) };
        }
        emailFlowRef.current = null;
        return { error: null, isNewUser: true };
      }

      const res = await signIn.emailCode.verifyCode({ code: code.trim() });
      if (res.error) return { error: toError(res.error) };
      if (signIn.status !== 'complete') {
        return { error: new Error(`Additional verification required (${signIn.status}).`) };
      }
      pendingPostAuthRef.current = true;
      const fin = await signIn.finalize();
      if (fin.error) {
        pendingPostAuthRef.current = false;
        return { error: toError(fin.error) };
      }
      emailFlowRef.current = null;
      return { error: null, isNewUser: false };
    } catch (err) {
      pendingPostAuthRef.current = false;
      return { error: toError(err) };
    }
  }, [signIn, signUp]);

  // --------------------------------------------------------------------------
  // Sign in with Apple
  // --------------------------------------------------------------------------
  const signInWithApple = useCallback(async () => {
    if (!isAuthConfigured) return notConfigured();
    try {
      const { createdSessionId, setActive, signUp: appleSignUp } = await startAppleAuthenticationFlow();
      if (!createdSessionId || !setActive) {
        return { error: null, cancelled: true };
      }
      pendingPostAuthRef.current = true;
      await setActive({ session: createdSessionId });
      return { error: null, isNewUser: !!appleSignUp?.createdUserId };
    } catch (err: any) {
      pendingPostAuthRef.current = false;
      if (err?.code === 'ERR_REQUEST_CANCELED' || err?.code === 'ERR_CANCELED') {
        return { error: null, cancelled: true };
      }
      return { error: toError(err) };
    }
  }, [startAppleAuthenticationFlow]);

  // --------------------------------------------------------------------------
  // Email change (code-based)
  // --------------------------------------------------------------------------
  const updateEmail = useCallback(async (newEmail: string) => {
    if (!clerkUser) return { error: new Error('You need to be signed in.') };
    try {
      const address = await clerkUser.createEmailAddress({ email: newEmail.trim().toLowerCase() });
      await address.prepareVerification({ strategy: 'email_code' });
      pendingEmailRef.current = address;
      return { error: null };
    } catch (err) {
      return { error: toError(err) };
    }
  }, [clerkUser]);

  const confirmEmailUpdate = useCallback(async (code: string) => {
    const address = pendingEmailRef.current;
    if (!clerkUser || !address) return { error: new Error('Start the email change again.') };
    try {
      const verified = await address.attemptVerification({ code: code.trim() });
      if (verified.verification?.status !== 'verified') {
        return { error: new Error('That code did not verify. Please try again.') };
      }
      const previousId = clerkUser.primaryEmailAddressId;
      await clerkUser.update({ primaryEmailAddressId: verified.id });
      // Remove the old address so the account has a single email
      const old = clerkUser.emailAddresses.find((e: any) => e.id === previousId);
      if (old && old.id !== verified.id) {
        try { await old.destroy(); } catch { /* non-critical */ }
      }
      pendingEmailRef.current = null;
      await clerkUser.reload();
      return { error: null };
    } catch (err) {
      return { error: toError(err) };
    }
  }, [clerkUser]);

  const signOut = useCallback(async () => {
    try {
      await clerk.signOut();
    } catch (err) {
      console.error('Sign-out failed:', err);
    }
  }, [clerk]);

  const value: AuthContextType = {
    user,
    session,
    isLoading: !isLoaded,
    sendEmailCode,
    verifyEmailCode,
    signInWithApple,
    updateEmail,
    confirmEmailUpdate,
    signOut,
    isAuthenticated: !!user,
    lastSyncTimestamp,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
      <SyncOverlay visible={showSyncOverlay} progress={syncProgress} />
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
