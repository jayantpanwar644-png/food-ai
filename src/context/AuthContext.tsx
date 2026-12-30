import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  ACTIVE_ORG_STORAGE_KEY,
  authApi,
  notificationsApi,
  organizationsApi,
} from "@/services/api";
import {
  executeRegistration,
  syncPendingOrganization,
  type RegistrationResult,
} from "@/lib/authHelpers";
import type { Organization, OrganizationCreatePayload, User } from "@/types";

const PENDING_ORG_STORAGE_KEY = "foodbridge_pending_org";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  unreadCount: number;
  organizations: Organization[];
  activeOrganization: Organization | null;
  setActiveOrganizationId: (organizationId: string) => Promise<void>;
  createOrganization: (payload: OrganizationCreatePayload) => Promise<Organization>;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: Record<string, unknown>) => Promise<RegistrationResult>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function buildOrganizationPayload(payload: Record<string, unknown>): OrganizationCreatePayload {
  const role = payload.role === "ngo" ? "recipient" : "donor";
  return {
    name: String(payload.organization_name || payload.full_name || "FoodBridge Organization"),
    address: payload.address ? String(payload.address) : null,
    city: payload.city ? String(payload.city) : null,
    contact_person: payload.full_name ? String(payload.full_name) : null,
    contact_phone: payload.phone ? String(payload.phone) : null,
    latitude: typeof payload.latitude === "number" ? payload.latitude : null,
    longitude: typeof payload.longitude === "number" ? payload.longitude : null,
    onboarding_key: "initial-onboarding",
    capabilities: [
      role === "donor"
        ? {
            capability: "donor",
            organization_type: payload.organization_type
              ? String(payload.organization_type)
              : "Donor",
            fssai_license: payload.fssai_license ? String(payload.fssai_license) : null,
          }
        : {
            capability: "recipient",
            focus_area: payload.focus_area ? String(payload.focus_area) : "Community Relief",
            registration_number: payload.registration_number
              ? String(payload.registration_number)
              : null,
            service_radius_km:
              typeof payload.service_radius_km === "number" ? payload.service_radius_km : 25,
            beneficiary_capacity:
              typeof payload.beneficiary_capacity === "number"
                ? payload.beneficiary_capacity
                : 100,
          },
    ],
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const registeringRef = useRef(false);
  const registerInFlightRef = useRef<Promise<RegistrationResult> | null>(null);
  const pendingSyncInFlightRef = useRef<Promise<void> | null>(null);
  const refreshUserInFlightRef = useRef<Promise<void> | null>(null);

  const runPendingOrgSync = useCallback(async () => {
    if (pendingSyncInFlightRef.current) {
      return pendingSyncInFlightRef.current;
    }
    const task = syncPendingOrganization({
      getPendingOrg: () => {
        const raw = localStorage.getItem(PENDING_ORG_STORAGE_KEY);
        if (!raw) return null;
        try {
          return JSON.parse(raw) as OrganizationCreatePayload;
        } catch {
          localStorage.removeItem(PENDING_ORG_STORAGE_KEY);
          return null;
        }
      },
      clearPendingOrg: () => localStorage.removeItem(PENDING_ORG_STORAGE_KEY),
      listOrganizations: () => organizationsApi.list(),
      createOrganization: (p) => organizationsApi.create(p),
      setActiveOrgId: (id) => localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, id),
    }).finally(() => {
      pendingSyncInFlightRef.current = null;
    });
    pendingSyncInFlightRef.current = task;
    return task;
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const data = await notificationsApi.list();
      setUnreadCount(data.unread_count);
    } catch {
      // Ignore transient errors
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (refreshUserInFlightRef.current) {
      return refreshUserInFlightRef.current;
    }
    const task = (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setUser(null);
        setOrganizations([]);
        setLoading(false);
        return;
      }

      try {
        try {
          await runPendingOrgSync();
        } catch {
          // Keep pending payload if backend is temporarily unreachable
        }

        const me = await authApi.me();
        setUser(me);
        setOrganizations(me.organizations || []);
        await refreshUnreadCount();
      } catch {
        setUser(null);
        setOrganizations([]);
      } finally {
        setLoading(false);
      }
    })().finally(() => {
      refreshUserInFlightRef.current = null;
    });
    refreshUserInFlightRef.current = task;
    return task;
  }, [refreshUnreadCount, runPendingOrgSync]);

  useEffect(() => {
    refreshUser();
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (registeringRef.current) return;
      if (event === "TOKEN_REFRESHED") return;
      if (!session || event === "SIGNED_OUT") {
        setUser(null);
        setOrganizations([]);
        setUnreadCount(0);
        setLoading(false);
      } else if (event === "SIGNED_IN") {
        refreshUser();
      }
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, [refreshUser]);

  const activeOrganization =
    organizations.find((o) => o.id === user?.active_organization_id) || organizations[0] || null;

  const setActiveOrganizationId = async (organizationId: string) => {
    localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, organizationId);
    await refreshUser();
  };

  const createOrganization = async (payload: OrganizationCreatePayload): Promise<Organization> => {
    const created = await organizationsApi.create(payload);
    localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, created.id);
    await refreshUser();
    return created;
  };

  const login = async (email: string, password: string): Promise<User> => {
    registeringRef.current = true;
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) throw error;
      try {
        await runPendingOrgSync();
      } catch {
        // Keep pending payload if backend is temporarily unreachable
      }
      const me = await authApi.me();
      setUser(me);
      setOrganizations(me.organizations || []);
      await refreshUnreadCount();
      return me;
    } finally {
      registeringRef.current = false;
    }
  };

  const register = async (payload: Record<string, unknown>): Promise<RegistrationResult> => {
    if (registerInFlightRef.current) {
      return registerInFlightRef.current;
    }

    const run = (async (): Promise<RegistrationResult> => {
      registeringRef.current = true;
      try {
        const email = String(payload.email || "").trim().toLowerCase();
        const password = String(payload.password || "");
        const orgPayload = buildOrganizationPayload(payload);

        const result = await executeRegistration(email, password, orgPayload, {
          signUp: async (cleanEmail, cleanPassword) => {
            const { data, error } = await supabase.auth.signUp({
              email: cleanEmail,
              password: cleanPassword,
              options: {
                emailRedirectTo: `${window.location.origin}/login`,
                data: {
                  full_name: payload.full_name ? String(payload.full_name).trim() : "",
                  phone: payload.phone ? String(payload.phone).trim() : "",
                  role: payload.role === "ngo" ? "ngo" : "donor",
                },
              },
            });
            return { session: data.session, error };
          },
          listOrganizations: () => organizationsApi.list(),
          createOrganization: (p) => organizationsApi.create(p),
          fetchMe: () => authApi.me(),
          savePendingOrg: (p) => localStorage.setItem(PENDING_ORG_STORAGE_KEY, JSON.stringify(p)),
          clearPendingOrg: () => localStorage.removeItem(PENDING_ORG_STORAGE_KEY),
          setActiveOrgId: (id) => localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, id),
        });

        if (result.status === "signed_in" && result.user) {
          setUser(result.user);
          setOrganizations(result.user.organizations || []);
          await refreshUnreadCount();
        }
        return result;
      } finally {
        registeringRef.current = false;
        registerInFlightRef.current = null;
      }
    })();

    registerInFlightRef.current = run;
    return run;
  };

  const logout = async () => {
    await supabase.auth.signOut();
    localStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
    setUser(null);
    setOrganizations([]);
    setUnreadCount(0);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        unreadCount,
        organizations,
        activeOrganization,
        setActiveOrganizationId,
        createOrganization,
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
