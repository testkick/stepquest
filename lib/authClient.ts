/**
 * Auth client (Clerk).
 *
 * Login moved from Supabase Auth to Clerk. This module gives non-React code
 * (services, the API client) a small, Supabase-shaped surface so existing
 * calls like `getUser()` / `getSession()` keep working unchanged.
 */

import { getClerkInstance } from '@clerk/expo';
import { getEnvVar } from '@/utils/envConfig';

export const CLERK_PUBLISHABLE_KEY = getEnvVar('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY') || '';
export const isAuthConfigured = !!CLERK_PUBLISHABLE_KEY;

if (!isAuthConfigured) {
  console.error('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is missing: sign-in is disabled in this build.');
}

/** The user shape the app already consumes (Supabase field names kept). */
export interface AppUser {
  id: string;
  email: string | undefined;
  email_confirmed_at: string | null;
  created_at: string | null;
}

export interface AppSession {
  access_token: string;
  user: AppUser;
}

type ClerkLike = ReturnType<typeof getClerkInstance>;

function clerk(): ClerkLike | null {
  if (!isAuthConfigured) return null;
  try {
    return getClerkInstance({ publishableKey: CLERK_PUBLISHABLE_KEY });
  } catch {
    return null;
  }
}

/** Wait (briefly) for Clerk to finish restoring the session on cold start. */
async function loadedClerk(timeoutMs = 5000): Promise<ClerkLike | null> {
  const c = clerk();
  if (!c) return null;
  const start = Date.now();
  while (!c.loaded && Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 50));
  }
  return c;
}

export function toAppUser(u: any | null | undefined): AppUser | null {
  if (!u) return null;
  const primary = u.primaryEmailAddress;
  const verified = primary?.verification?.status === 'verified';
  const createdAt: Date | null = u.createdAt ?? null;
  return {
    id: u.id,
    email: primary?.emailAddress ?? undefined,
    // Clerk only signs users in after the email code (or Apple) succeeds,
    // so a signed-in user's primary email is verified.
    email_confirmed_at: verified ? (createdAt ? createdAt.toISOString() : new Date().toISOString()) : null,
    created_at: createdAt ? createdAt.toISOString() : null,
  };
}

/** Short-lived session token for the StepQuest API, or null when signed out. */
export async function getAccessToken(): Promise<string | null> {
  const c = await loadedClerk();
  try {
    return (await c?.session?.getToken()) ?? null;
  } catch {
    return null;
  }
}

export const authClient = {
  async getUser(): Promise<{ data: { user: AppUser | null }; error: Error | null }> {
    const c = await loadedClerk();
    return { data: { user: toAppUser(c?.user) }, error: null };
  },

  async getSession(): Promise<{ data: { session: AppSession | null }; error: Error | null }> {
    const c = await loadedClerk();
    const user = toAppUser(c?.user);
    const token = user ? await getAccessToken() : null;
    return { data: { session: user && token ? { access_token: token, user } : null }, error: null };
  },

  async signOut(): Promise<{ error: Error | null }> {
    try {
      await clerk()?.signOut();
      return { error: null };
    } catch (e) {
      return { error: e as Error };
    }
  },
};
