import { config } from '@/lib/config';
import { Session, User, WorkerProfile } from '@/types/auth';
import { apiRequest } from './apiClient';

const STORAGE_KEY = 'voicesakhi_auth_session';

/**
 * Supabase Auth Service using the verified REST interface.
 * Connects directly to the project's Supabase Auth endpoint without bloated client packages.
 */
export const authService = {
  /**
   * Genuine Supabase password authentication.
   */
  async signInWithPassword(email: string, password: string): Promise<Session> {
    if (!config.supabaseUrl || !config.supabaseAnonKey) {
      throw new Error(
        'Supabase authentication is not yet configured (missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY). Please add your Supabase anon key to environment variables.'
      );
    }

    const response = await fetch(`${config.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: config.supabaseAnonKey,
      },
      body: JSON.stringify({ email, password }),
    });

    const data = await response.json();

    if (!response.ok) {
      const errorMsg = data.error_description || data.msg || data.message || 'Authentication failed.';
      throw new Error(errorMsg);
    }

    const session: Session = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      user: {
        id: data.user.id,
        email: data.user.email,
      },
      expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
    };

    authService.saveSession(session);
    return session;
  },

  /**
   * Log out from Supabase and clear local state.
   */
  async signOut(token?: string): Promise<void> {
    try {
      if (token && config.supabaseUrl && config.supabaseAnonKey) {
        await fetch(`${config.supabaseUrl}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            apikey: config.supabaseAnonKey,
          },
        });
      }
    } catch (err) {
      console.warn('Supabase remote logout warning:', err);
    } finally {
      authService.clearSession();
    }
  },

  /**
   * Retrieve the current worker profile from the authenticated backend.
   */
  async getWorkerProfile(token: string): Promise<WorkerProfile> {
    const res = await apiRequest<{ status: string; data: WorkerProfile }>('/worker/me', { method: 'GET' }, token);
    return res.data;
  },

  /**
   * Save session to storage safely.
   */
  saveSession(session: Session): void {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      } catch (e) {
        console.error('Failed to save session to localStorage:', e);
      }
    }
  },

  /**
   * Retrieve saved session from storage.
   */
  getSavedSession(): Session | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Session;
      if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  },

  /**
   * Clear session.
   */
  clearSession(): void {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch (e) {
        console.error('Failed to clear session:', e);
      }
    }
  },
};
