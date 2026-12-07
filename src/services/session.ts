import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Browser session state.
 *
 * The access token is a short-lived bearer token. In `dev` mode it is minted by
 * the local API; in `supabase` mode it comes from Supabase Auth. It is kept in
 * localStorage so a reload keeps the session (the same trade-off Supabase's own
 * browser client makes); no server secret is ever stored here.
 */
export interface SessionIdentity {
  email: string;
  fullName?: string;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken?: string | null;
  /** Epoch milliseconds. */
  expiresAt: number;
}

interface SessionState {
  tokens: SessionTokens | null;
  identity: SessionIdentity | null;
  activeOrganisationId: string | null;
  setSession: (tokens: SessionTokens, identity: SessionIdentity) => void;
  updateTokens: (tokens: SessionTokens) => void;
  setActiveOrganisationId: (organisationId: string | null) => void;
  clear: () => void;
}

export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      tokens: null,
      identity: null,
      activeOrganisationId: null,
      setSession: (tokens, identity) => set({ tokens, identity }),
      updateTokens: (tokens) => set({ tokens }),
      setActiveOrganisationId: (activeOrganisationId) => set({ activeOrganisationId }),
      clear: () => set({ tokens: null, identity: null, activeOrganisationId: null }),
    }),
    {
      name: 'reloop-session',
      partialize: (state) => ({
        tokens: state.tokens,
        identity: state.identity,
        activeOrganisationId: state.activeOrganisationId,
      }),
    }
  )
);

export function getAccessToken(): string | null {
  return useSessionStore.getState().tokens?.accessToken ?? null;
}

export function getActiveOrganisationId(): string | null {
  return useSessionStore.getState().activeOrganisationId;
}

/** True when the token is missing or expires within the safety window. */
export function tokenNeedsRefresh(leewayMs = 60_000): boolean {
  const tokens = useSessionStore.getState().tokens;
  if (!tokens) return true;
  return tokens.expiresAt - leewayMs <= Date.now();
}

/** Set when the API confirms the session cannot be recovered; read once by the sign-in page. */
let sessionExpiredNotice = false;

export function markSessionExpired(): void {
  sessionExpiredNotice = true;
}

export function consumeSessionExpired(): boolean {
  const expired = sessionExpiredNotice;
  sessionExpiredNotice = false;
  return expired;
}

export function isSignedIn(): boolean {
  const tokens = useSessionStore.getState().tokens;
  return Boolean(tokens?.accessToken) && tokens!.expiresAt > Date.now();
}
