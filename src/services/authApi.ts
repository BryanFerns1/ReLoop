/**
 * Authentication driver.
 *
 * `dev` mode: the local API mints a short-lived development token
 * (`POST /api/v1/auth/dev-token`, available only when AUTH_MODE=dev).
 *
 * `supabase` mode: the browser talks to Supabase Auth directly with the public
 * anon key. No server secret is involved and the API only verifies the JWT it
 * receives.
 */
import { apiRequest } from './apiClient';
import { ApiError } from './http';
import { useSessionStore, type SessionIdentity } from './session';
import type { DevTokenResponse } from '@/types/api.generated';

export type AuthMode = 'dev' | 'supabase';

export const AUTH_MODE: AuthMode =
  import.meta.env.VITE_AUTH_MODE === 'supabase' ? 'supabase' : 'dev';

export interface SignInInput {
  email: string;
  password: string;
  fullName?: string;
}

export interface SignUpInput extends SignInInput {
  fullName: string;
}

export interface AuthResult {
  identity: SessionIdentity;
  /** Supabase can require email confirmation before a session exists. */
  needsEmailConfirmation?: boolean;
}

interface SupabaseSession {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  user?: { email?: string };
}

function supabaseConfig(): { url: string; anonKey: string } {
  const url = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  if (!url || !anonKey) {
    throw new ApiError(
      0,
      'AUTH_NOT_CONFIGURED',
      'Sign-in is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, or use VITE_AUTH_MODE=dev.'
    );
  }
  return { url, anonKey };
}

async function supabaseAuth(path: string, body: unknown): Promise<Response> {
  const { url, anonKey } = supabaseConfig();
  try {
    return await fetch(`${url}/auth/v1/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Supabase Auth could not be reached. Check your connection and try again.'
    );
  }
}

async function readSupabaseError(response: Response): Promise<never> {
  let payload: Record<string, unknown> = {};
  try {
    payload = await response.json();
  } catch {
    // Fall through to a generic message.
  }
  const message =
    (payload.error_description as string) ||
    (payload.msg as string) ||
    (payload.message as string) ||
    (response.status === 400 ? 'Those credentials were not accepted.' : 'Sign-in failed.');
  throw new ApiError(
    response.status,
    (payload.error_code as string) || (payload.error as string) || 'AUTH_ERROR',
    message
  );
}

function storeSupabaseSession(session: SupabaseSession, identity: SessionIdentity) {
  useSessionStore.getState().setSession(
    {
      accessToken: session.access_token,
      refreshToken: session.refresh_token ?? null,
      expiresAt: Date.now() + (session.expires_in ?? 3600) * 1000,
    },
    identity
  );
}

export async function signIn(input: SignInInput): Promise<AuthResult> {
  const email = input.email.trim().toLowerCase();
  if (AUTH_MODE === 'dev') {
    const token = await apiRequest<DevTokenResponse>({
      method: 'POST',
      path: '/api/v1/auth/dev-token',
      body: { email, full_name: input.fullName ?? null },
      auth: false,
    });
    const identity: SessionIdentity = { email, fullName: input.fullName };
    useSessionStore.getState().setSession(
      {
        accessToken: token.access_token,
        refreshToken: null,
        expiresAt: new Date(token.expires_at).getTime(),
      },
      identity
    );
    return { identity };
  }

  const response = await supabaseAuth('token?grant_type=password', {
    email,
    password: input.password,
  });
  if (!response.ok) await readSupabaseError(response);
  const session = (await response.json()) as SupabaseSession;
  const identity: SessionIdentity = { email: session.user?.email || email, fullName: input.fullName };
  storeSupabaseSession(session, identity);
  return { identity };
}

export async function signUp(input: SignUpInput): Promise<AuthResult> {
  if (AUTH_MODE === 'dev') {
    return signIn({ email: input.email, password: input.password, fullName: input.fullName });
  }
  const response = await supabaseAuth('signup', {
    email: input.email.trim().toLowerCase(),
    password: input.password,
    data: { full_name: input.fullName },
  });
  if (!response.ok) await readSupabaseError(response);
  const payload = (await response.json()) as SupabaseSession & { session?: SupabaseSession | null };
  const session = payload.session ?? (payload.access_token ? payload : null);
  const identity: SessionIdentity = { email: input.email.trim().toLowerCase(), fullName: input.fullName };
  if (!session) {
    return { identity, needsEmailConfirmation: true };
  }
  storeSupabaseSession(session, identity);
  return { identity };
}

/** Re-mint or refresh the access token. Returns false when the session is gone. */
export async function refreshSession(): Promise<boolean> {
  const state = useSessionStore.getState();
  if (!state.tokens || !state.identity) return false;

  if (AUTH_MODE === 'dev') {
    const token = await apiRequest<DevTokenResponse>({
      method: 'POST',
      path: '/api/v1/auth/dev-token',
      body: { email: state.identity.email, full_name: state.identity.fullName ?? null },
      auth: false,
    });
    state.updateTokens({
      accessToken: token.access_token,
      refreshToken: null,
      expiresAt: new Date(token.expires_at).getTime(),
    });
    return true;
  }

  if (!state.tokens.refreshToken) return false;
  const response = await supabaseAuth('token?grant_type=refresh_token', {
    refresh_token: state.tokens.refreshToken,
  });
  if (!response.ok) return false;
  const session = (await response.json()) as SupabaseSession;
  state.updateTokens({
    accessToken: session.access_token,
    refreshToken: session.refresh_token ?? state.tokens.refreshToken,
    expiresAt: Date.now() + (session.expires_in ?? 3600) * 1000,
  });
  return true;
}

export async function requestPasswordReset(email: string): Promise<'sent' | 'unavailable'> {
  if (AUTH_MODE === 'dev') {
    // Local development accounts are minted on demand and have no password.
    return 'unavailable';
  }
  const response = await supabaseAuth('recover', { email: email.trim().toLowerCase() });
  if (!response.ok) await readSupabaseError(response);
  return 'sent';
}

export async function signOut(): Promise<void> {
  const state = useSessionStore.getState();
  if (AUTH_MODE === 'supabase' && state.tokens?.accessToken) {
    try {
      const { url, anonKey } = supabaseConfig();
      await fetch(`${url}/auth/v1/logout`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${state.tokens.accessToken}`,
          apikey: anonKey,
        },
      });
    } catch {
      // Signing out locally is what matters; ignore network failures.
    }
  }
  state.clear();
}
