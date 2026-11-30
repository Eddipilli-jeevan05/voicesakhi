'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AuthState, Session, User, WorkerProfile } from '@/types/auth';
import { authService } from '@/services/auth';
import { getQueryClient } from '@/lib/queryClient';

interface AuthContextValue extends AuthState {
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AuthState>({
    session: null,
    user: null,
    worker: null,
    isLoading: true,
    error: null,
  });

  const loadProfile = useCallback(async (token: string, user: User) => {
    try {
      const worker = await authService.getWorkerProfile(token);
      setState({
        session: { accessToken: token, user },
        user,
        worker,
        isLoading: false,
        error: null,
      });
    } catch (err: any) {
      console.warn('Worker profile load error:', err.message);
      // Supabase user authenticated, but worker record not yet linked in Postgres
      setState({
        session: { accessToken: token, user },
        user,
        worker: null,
        isLoading: false,
        error:
          err.statusCode === 403
            ? 'Your Supabase Auth account is verified, but not yet linked to an active ASHA worker profile in the database.'
            : err.message || 'Failed to load worker profile.',
      });
    }
  }, []);

  // Initialize session on mount
  useEffect(() => {
    const saved = authService.getSavedSession();
    if (saved?.accessToken && saved.user) {
      loadProfile(saved.accessToken, saved.user);
    } else {
      setState((prev) => ({ ...prev, isLoading: false }));
    }
  }, [loadProfile]);

  const login = async (email: string, password: string) => {
    setState((prev) => ({ ...prev, isLoading: true, error: null }));
    try {
      // Clear any prior cached queries before establishing new session
      getQueryClient().clear();
      const session = await authService.signInWithPassword(email, password);
      await loadProfile(session.accessToken, session.user);
    } catch (err: any) {
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: err.message || 'Login failed.',
      }));
      throw err;
    }
  };

  const logout = async () => {
    setState((prev) => ({ ...prev, isLoading: true }));
    try {
      await authService.signOut(state.session?.accessToken);
    } finally {
      // Isolate cache: immediately purge all cached worker data on logout
      getQueryClient().clear();
      setState({
        session: null,
        user: null,
        worker: null,
        isLoading: false,
        error: null,
      });
    }
  };

  const refreshProfile = async () => {
    if (state.session?.accessToken && state.user) {
      await loadProfile(state.session.accessToken, state.user);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        ...state,
        login,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
