import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { authApi, notificationsApi } from "@/services/api";
import type { User } from "@/types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  unreadCount: number;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: Record<string, unknown>) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    const token = localStorage.getItem("foodbridge_token");
    if (!token) {
      setUnreadCount(0);
      return;
    }
    try {
      const data = await notificationsApi.list();
      setUnreadCount(data.unread_count);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem("foodbridge_token");
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await authApi.me();
      setUser(me);
      await refreshUnreadCount();
    } catch {
      localStorage.removeItem("foodbridge_token");
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [refreshUnreadCount]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    if (!user) return;
    const timer = setInterval(refreshUnreadCount, 15000);
    return () => clearInterval(timer);
  }, [user, refreshUnreadCount]);

  const login = async (email: string, password: string): Promise<User> => {
    const res = await authApi.login({ email, password });
    localStorage.setItem("foodbridge_token", res.access_token);
    setUser(res.user);
    await refreshUnreadCount();
    return res.user;
  };

  const register = async (payload: Record<string, unknown>): Promise<User> => {
    const res = await authApi.register(payload);
    localStorage.setItem("foodbridge_token", res.access_token);
    setUser(res.user);
    await refreshUnreadCount();
    return res.user;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore
    }
    localStorage.removeItem("foodbridge_token");
    setUser(null);
    setUnreadCount(0);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        unreadCount,
        login,
        register,
        logout,
        refreshUser,
        refreshUnreadCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
