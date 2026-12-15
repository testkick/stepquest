/**
 * StepQuest API client (Railway).
 *
 * Every data read/write and every Google Maps lookup goes through here.
 * Login is Clerk: we forward the Clerk session token and the API verifies it. Logged-out (guest) calls are scoped by the
 * anonymous device id, exactly like the old guest backups.
 */

import { getAccessToken } from '@/lib/authClient';
import { getAnonymousDeviceId } from '@/services/anonymousDeviceId';
import { getEnvVar } from '@/utils/envConfig';

const API_URL = (getEnvVar('EXPO_PUBLIC_API_URL') || '').replace(/\/+$/, '');
const TIMEOUT_MS = 15000;

export const isApiConfigured = !!API_URL;

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const token = await getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Guest / offline: fall through with device id only
  }
  try {
    headers['X-Device-Id'] = await getAnonymousDeviceId();
  } catch {
    // Device id unavailable; authenticated calls still work
  }
  return headers;
}

/** POST JSON to the API. Resolves with the parsed body (even for 4xx bodies). */
export async function apiRequest<T = any>(
  path: string,
  body?: unknown,
  method: 'GET' | 'POST' = 'POST'
): Promise<{ status: number; body: T }> {
  if (!API_URL) throw new ApiError('EXPO_PUBLIC_API_URL is not configured', 0, 'CONFIG');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method,
      headers: await authHeaders(),
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      signal: controller.signal,
    });
    let parsed: any = null;
    try {
      parsed = await res.json();
    } catch {
      parsed = null;
    }
    return { status: res.status, body: parsed as T };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'network error';
    throw new ApiError(msg, 0, 'NETWORK');
  } finally {
    clearTimeout(timer);
  }
}

/** Like apiRequest, but throws on non-2xx. */
export async function apiPost<T = any>(path: string, body?: unknown): Promise<T> {
  const { status, body: data } = await apiRequest<any>(path, body);
  if (status < 200 || status >= 300) {
    const message = data?.error?.message || data?.error || data?.detail || `HTTP ${status}`;
    throw new ApiError(String(message), status, data?.error?.code);
  }
  return data as T;
}

export async function apiGet<T = any>(path: string): Promise<T> {
  const { status, body } = await apiRequest<T>(path, undefined, 'GET');
  if (status < 200 || status >= 300) throw new ApiError(`HTTP ${status}`, status);
  return body;
}
