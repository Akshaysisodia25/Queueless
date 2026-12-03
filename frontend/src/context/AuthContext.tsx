import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, clearStoredTokens, getStoredTokens, setStoredTokens } from '../services/api';
import { User } from '../types';

interface SystemHealth {
  demoMode: boolean;
  llmProvider: string;
  llmConfigured: boolean;
  timezone: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  health: SystemHealth;
  darkMode: boolean;
  toggleDarkMode: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    preferredLocation?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('queueless_dark') === 'true');
  const [health, setHealth] = useState<SystemHealth>({
    demoMode: true,
    llmProvider: 'openai',
    llmConfigured: true,
    timezone: 'Asia/Kolkata'
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('queueless_dark', String(darkMode));
  }, [darkMode]);

  const refreshUser = async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setUser(null);
      return;
    }
    try {
      const me = await api.me();
      setUser(me);
    } catch {
      clearStoredTokens();
      setUser(null);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const h = await api.health();
        setHealth({
          demoMode: h.demoMode,
          llmProvider: h.llmProvider,
          llmConfigured: h.llmConfigured,
          timezone: h.timezone
        });
      } catch {
        // Keep defaults if health probe briefly fails
      }
      await refreshUser();
      setLoading(false);
    })();
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setStoredTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
  };

  const register = async (payload: {
    name: string;
    email: string;
    password: string;
    preferredLocation?: string;
  }) => {
    const res = await api.register(payload);
    setStoredTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
  };

  const logout = async () => {
    const { refreshToken } = getStoredTokens();
    try {
      await api.logout(refreshToken);
    } catch {
      // ignore network error on logout
    }
    clearStoredTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        health,
        darkMode,
        toggleDarkMode: () => setDarkMode((d) => !d),
        login,
        register,
        logout,
        refreshUser
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
