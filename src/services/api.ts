import axios from "axios";
import { supabase } from "@/lib/supabase";
import type {
  Allocation,
  AllocationEligibilityResult,
  AllocationEligibilityReview,
  AllocationEligibilityReviewDetails,
  CapabilityVerification,
  CategoryStat,
  Donation,
  DonationRequest,
  DonorDashboardData,
  FoodRequirement,
  FoodSafetyAssessment,
  FoodSafetyOutcome,
  FoodSafetyReviewDetails,
  FoodSafetyRule,
  MatchResult,
  NGODashboardData,
  NotificationItem,
  Organization,
  OrganizationCreatePayload,
  PublicImpactStats,
  TrackingRecord,
  UploadedImage,
  User,
  VerificationReviewQueueItem,
} from "@/types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";
export const ACTIVE_ORG_STORAGE_KEY = "foodbridge_active_org_id";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use(async (config) => {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshSessionPromise: Promise<string | null> | null = null;

async function refreshAccessTokenOnce(): Promise<string | null> {
  if (!refreshSessionPromise) {
    refreshSessionPromise = (async () => {
      try {
        const { data, error } = await supabase.auth.refreshSession();
        if (!error && data.session?.access_token) {
          return data.session.access_token;
        }
        await supabase.auth.signOut({ scope: "local" });
        return null;
      } catch {
        await supabase.auth.signOut({ scope: "local" });
        return null;
      } finally {
        refreshSessionPromise = null;
      }
    })();
  }
  return refreshSessionPromise;
}

apiClient.interceptors.response.use(
  (res) => res,
  async (err) => {
    const originalRequest = err.config as (typeof err.config & { _retry?: boolean }) | undefined;
    if (err.response?.status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      const sentAuth =
        typeof originalRequest.headers?.Authorization === "string"
          ? originalRequest.headers.Authorization
          : undefined;
      const { data: current } = await supabase.auth.getSession();
      const currentToken = current.session?.access_token;
      if (currentToken && sentAuth && sentAuth !== `Bearer ${currentToken}`) {
        originalRequest.headers.Authorization = `Bearer ${currentToken}`;
        return apiClient(originalRequest);
      }

      const refreshedToken = await refreshAccessTokenOnce();
      if (refreshedToken) {
        originalRequest.headers.Authorization = `Bearer ${refreshedToken}`;
        return apiClient(originalRequest);
      }
    }
    return Promise.reject(err);
  }
);

function getActiveOrganizationId(): string | null {
  return localStorage.getItem(ACTIVE_ORG_STORAGE_KEY);
}

function buildCategoryBreakdown(
  items: Array<{ food_category?: string; available_quantity_kg?: number; required_quantity_kg?: number }>
): CategoryStat[] {
  const map = new Map<string, { count: number; quantity_kg: number }>();
  for (const item of items) {
    const cat = item.food_category || "Others";
    const qty = Number(item.available_quantity_kg ?? item.required_quantity_kg ?? 0);
    const existing = map.get(cat) || { count: 0, quantity_kg: 0 };
    map.set(cat, { count: existing.count + 1, quantity_kg: existing.quantity_kg + qty });
  }
  return Array.from(map.entries()).map(([category, val]) => ({
    category,
    count: val.count,
    quantity_kg: Number(val.quantity_kg.toFixed(2)),
  }));
}

export const authApi = {
  identity: () =>
    apiClient.get<{ id: string; email: string | null }>("/auth/identity").then((r) => r.data),
  me: async (): Promise<User> => {
    const [ident, orgs, sessionRes] = await Promise.all([
      apiClient.get<{ id: string; email: string | null }>("/auth/identity").then((r) => r.data),
      apiClient.get<Organization[]>("/organizations").then((r) => r.data),
      supabase.auth.getSession(),
    ]);
    const sessionUser = sessionRes.data.session?.user;
    const meta = (sessionUser?.user_metadata || {}) as Record<string, string | undefined>;
    const savedOrgId = getActiveOrganizationId();
    const activeOrg = orgs.find((o) => o.id === savedOrgId) || orgs[0] || null;
    if (activeOrg) {
      localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, activeOrg.id);
    }
    const donorCap = activeOrg?.capabilities.find((c) => c.capability === "donor" && c.is_enabled);
    const recipientCap = activeOrg?.capabilities.find(
      (c) => c.capability === "recipient" && c.is_enabled
    );
    const role = recipientCap && !donorCap ? "ngo" : "donor";

    return {
      id: ident.id,
      email: ident.email || sessionUser?.email || "",
      role,
      full_name: meta.full_name || activeOrg?.contact_person || ident.email || "FoodBridge User",
      phone: meta.phone || activeOrg?.contact_phone || "",
      is_active: true,
      created_at: sessionUser?.created_at || new Date().toISOString(),
      active_organization_id: activeOrg?.id || null,
      organizations: orgs,
      donor_profile:
        activeOrg && donorCap
          ? {
              id: activeOrg.id,
              organization_name: activeOrg.name,
              organization_type: donorCap.organization_type || "Donor",
              address: activeOrg.address || "",
              city: activeOrg.city || "",
              latitude: activeOrg.latitude ?? null,
              longitude: activeOrg.longitude ?? null,
              contact_person: activeOrg.contact_person || "",
              contact_phone: activeOrg.contact_phone || "",
              fssai_license: donorCap.fssai_license ?? null,
              verified: donorCap.verification_status === "approved",
            }
          : null,
      ngo_profile:
        activeOrg && recipientCap
          ? {
              id: activeOrg.id,
              organization_name: activeOrg.name,
              registration_number: recipientCap.registration_number ?? null,
              focus_area: recipientCap.focus_area || "Community Food Relief",
              address: activeOrg.address || "",
              city: activeOrg.city || "",
              latitude: activeOrg.latitude ?? null,
              longitude: activeOrg.longitude ?? null,
              contact_person: activeOrg.contact_person || "",
              contact_phone: activeOrg.contact_phone || "",
              service_radius_km: recipientCap.service_radius_km ?? 25,
              beneficiary_capacity: recipientCap.beneficiary_capacity ?? 100,
              verified: recipientCap.verification_status === "approved",
            }
          : null,
    };
  },
  updateProfile: async (data: Record<string, unknown>) => {
    const activeOrgId = getActiveOrganizationId();
    if (!activeOrgId) {
      throw new Error("No active organization selected. Create an organization first.");
    }
    const payload: Record<string, unknown> = {};
    for (const key of [
      "name",
      "address",
      "city",
      "contact_person",
      "contact_phone",
      "latitude",
      "longitude",
    ]) {
      if (data[key] !== undefined) payload[key] = data[key];
    }
    if (data.organization_name && !payload.name) {
      payload.name = data.organization_name;
    }
    return apiClient
      .patch<Organization>(`/organizations/${activeOrgId}`, payload)
      .then((r) => r.data);
  },
  forgotPassword: async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) throw error;
    return {
      message: "Password reset email sent. Check your inbox for the Supabase recovery link.",
      reset_token: null as string | null,
    };
  },
  resetPassword: async (data: { token?: string; new_password: string }) => {
    const { error } = await supabase.auth.updateUser({ password: data.new_password });
    if (error) throw error;
    return { message: "Password updated successfully." };
  },
};

export const organizationsApi = {
  list: () => apiClient.get<Organization[]>("/organizations").then((r) => r.data),
  get: (id: string) => apiClient.get<Organization>(`/organizations/${id}`).then((r) => r.data),
  create: (data: OrganizationCreatePayload) =>
    apiClient.post<Organization>("/organizations", data).then((r) => r.data),
  update: (id: string, data: Record<string, unknown>) =>
    apiClient.patch<Organization>(`/organizations/${id}`, data).then((r) => r.data),
  getVerifications: (id: string, capability: "donor" | "recipient") =>
    apiClient
      .get<CapabilityVerification[]>(`/organizations/${id}/capabilities/${capability}/verifications`)
      .then((r) => r.data),
  submitVerification: (
    id: string,
    capability: "donor" | "recipient",
    data: { submission_note?: string | null }
  ) =>
    apiClient
      .post<CapabilityVerification>(`/organizations/${id}/capabilities/${capability}/verifications`, {
        submission_note: data.submission_note?.trim() || null,
      })
      .then((r) => r.data),
};

function normalizeDonation(raw: Record<string, unknown>): Donation {
  const d = raw as unknown as Donation & { donation_status?: string };
  return {
    ...d,
    status: d.status || d.donation_status || "draft",
    available_quantity_kg: Number(d.available_quantity_kg || 0),
    remaining_quantity_kg: Number(d.remaining_quantity_kg || 0),
    images: Array.isArray(d.images) ? d.images : [],
  };
}

function normalizeRequirement(raw: Record<string, unknown>): FoodRequirement {
  const r = raw as unknown as FoodRequirement & { requirement_status?: string };
  return {
    ...r,
    status: r.status || r.requirement_status || "open",
    required_quantity_kg: Number(r.required_quantity_kg || 0),
    max_distance_km: Number(r.max_distance_km || 0),
  };
}

function normalizeRequest(raw: Record<string, unknown>): DonationRequest {
  const req = raw as unknown as DonationRequest & { request_status?: string };
  return {
    ...req,
    status: (req.status || req.request_status || "pending") as DonationRequest["status"],
    requested_quantity_kg: Number(req.requested_quantity_kg || 0),
  };
}

function normalizeAllocation(raw: Record<string, unknown>): Allocation {
  const a = raw as unknown as Allocation & {
    allocation_status?: string;
    allocated_quantity_kg?: number | string;
  };
  return {
    ...a,
    status: a.status || a.allocation_status || "reserved",
    quantity_kg: Number(a.quantity_kg ?? a.allocated_quantity_kg ?? 0),
  };
}

function normalizeTracking(
  raw: Record<string, unknown>,
  allocation?: Allocation
): TrackingRecord {
  const wrapped = raw as {
    tracking?: Record<string, unknown>;
    events?: Array<Record<string, unknown>>;
  };
  const tr = (wrapped.tracking || raw) as Record<string, unknown>;
  const events = Array.isArray(wrapped.events) ? wrapped.events : [];
  return {
    id: String(tr.id || allocation?.id || ""),
    allocation_id: String(tr.allocation_id || allocation?.id || ""),
    allocation_status: tr.allocation_status
      ? String(tr.allocation_status)
      : allocation?.status
      ? String(allocation.status)
      : undefined,
    allocation_mode: tr.allocation_mode ? String(tr.allocation_mode) : undefined,
    unit: tr.unit ? String(tr.unit) : "kg",
    donation_id: String(tr.donation_id || allocation?.donation_id || tr.allocation_id || ""),
    donation_code: tr.donation_code ? String(tr.donation_code) : undefined,
    food_name: tr.food_name ? String(tr.food_name) : undefined,
    food_category: tr.food_category ? String(tr.food_category) : undefined,
    quantity_kg: Number(tr.allocated_quantity_kg ?? tr.quantity_kg ?? allocation?.quantity_kg ?? 0),
    estimated_people_served:
      tr.estimated_people_served != null ? Number(tr.estimated_people_served) : undefined,
    safe_consumption_deadline: tr.safe_consumption_deadline
      ? String(tr.safe_consumption_deadline)
      : null,
    pickup_location: tr.pickup_location ? String(tr.pickup_location) : null,
    donor_id: tr.donor_organization_id
      ? String(tr.donor_organization_id)
      : allocation?.donor_organization_id
      ? String(allocation.donor_organization_id)
      : undefined,
    donor_organization: tr.donor_organization_name
      ? String(tr.donor_organization_name)
      : undefined,
    donor_address: tr.donor_address ? String(tr.donor_address) : null,
    donor_phone: tr.donor_phone ? String(tr.donor_phone) : null,
    ngo_id: tr.recipient_organization_id
      ? String(tr.recipient_organization_id)
      : allocation?.recipient_organization_id
      ? String(allocation.recipient_organization_id)
      : null,
    ngo_organization: tr.recipient_organization_name
      ? String(tr.recipient_organization_name)
      : null,
    ngo_address: tr.ngo_address ? String(tr.ngo_address) : null,
    ngo_phone: tr.ngo_phone ? String(tr.ngo_phone) : null,
    current_status: String(tr.current_status || "Donation Accepted"),
    history: events.map((ev) => ({
      id: String(ev.id || ""),
      status: String(ev.new_status || ev.status || ""),
      previous_status: ev.previous_status ? String(ev.previous_status) : null,
      changed_by_user_id: ev.actor_user_id ? String(ev.actor_user_id) : null,
      notes: ev.notes ? String(ev.notes) : null,
      created_at: String(ev.occurred_at || ev.created_at || ""),
    })),
    created_at: String(tr.created_at || ""),
    updated_at: String(tr.updated_at || ""),
  };
}

export const donationsApi = {
  list: (params?: Record<string, string | number | undefined>) =>
    apiClient.get<Record<string, unknown>[]>("/donations", { params }).then((r) => r.data.map(normalizeDonation)),
  get: (id: string) => apiClient.get<Record<string, unknown>>(`/donations/${id}`).then((r) => normalizeDonation(r.data)),
  create: (data: Record<string, unknown>) => {
    const donorOrgId = (data.donor_organization_id as string) || getActiveOrganizationId();
    if (!donorOrgId) {
      throw new Error("Please select or create a donor organization before creating a donation.");
    }
    return apiClient
      .post<Record<string, unknown>>("/donations", {
        allocation_mode: "partial",
        ...data,
        donor_organization_id: donorOrgId,
      })
      .then((r) => normalizeDonation(r.data));
  },
  update: (id: string, data: Record<string, unknown>) =>
    apiClient.patch<Record<string, unknown>>(`/donations/${id}`, data).then((r) => normalizeDonation(r.data)),
  publish: (id: string) =>
    apiClient.post<Record<string, unknown>>(`/donations/${id}/publish`).then((r) => normalizeDonation(r.data)),
  remove: (id: string, reason = "Cancelled by donor") =>
    apiClient.post(`/donations/${id}/cancel`, { reason }).then((r) => r.data),
  uploadImages: (id: string, files: File[]) => {
    const formData = new FormData();
    files.forEach((f) => formData.append("files", f));
    return apiClient
      .post<UploadedImage[]>(`/donations/${id}/images`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },
  submitSafetyAssessment: (
    id: string,
    payload: { evidence: Record<string, unknown>; reason_codes?: string[] }
  ) =>
    apiClient
      .post<FoodSafetyAssessment>(`/donations/${id}/safety-assessments`, {
        evidence: payload.evidence,
        reason_codes: payload.reason_codes ?? [],
      })
      .then((r) => r.data),
  getSafetyAssessments: (id: string) =>
    apiClient
      .get<FoodSafetyAssessment[]>(`/donations/${id}/safety-assessments`)
      .then((r) => r.data),
};

export const requirementsApi = {
  list: (params?: Record<string, string | undefined>) =>
    apiClient.get<Record<string, unknown>[]>("/requirements", { params }).then((r) => r.data.map(normalizeRequirement)),
  create: (data: Record<string, unknown>) => {
    const recipientOrgId =
      (data.recipient_organization_id as string) || getActiveOrganizationId();
    if (!recipientOrgId) {
      throw new Error("Please select or create an NGO organization before creating a requirement.");
    }
    return apiClient
      .post<Record<string, unknown>>("/requirements", {
        ...data,
        recipient_organization_id: recipientOrgId,
      })
      .then((r) => normalizeRequirement(r.data));
  },
  update: (id: string, data: Record<string, unknown>) =>
    apiClient.patch<Record<string, unknown>>(`/requirements/${id}`, data).then((r) => normalizeRequirement(r.data)),
  remove: (id: string) =>
    apiClient.post(`/requirements/${id}/close`).then((r) => r.data),
};

export const allocationsApi = {
  list: () => apiClient.get<Record<string, unknown>[]>("/allocations").then((r) => r.data.map(normalizeAllocation)),
  get: (id: string) => apiClient.get<Record<string, unknown>>(`/allocations/${id}`).then((r) => normalizeAllocation(r.data)),
  listEligibility: (params?: {
    donation_id?: string;
    request_id?: string;
    review_status?: string;
    allocation_status?: string;
    limit?: number;
  }) =>
    apiClient
      .get<AllocationEligibilityResult[]>("/allocations/eligibility", { params })
      .then((r) => r.data),
  checkEligibility: (data: {
    donation_id: string;
    candidate_organization_id: string;
    requirement_id?: string | null;
  }) => apiClient.post("/allocations/eligibility", data).then((r) => r.data),
  confirm: (id: string) =>
    apiClient.post<Record<string, unknown>>(`/allocations/${id}/confirm`).then((r) => normalizeAllocation(r.data)),
  release: (id: string, reason: string) =>
    apiClient.post(`/allocations/${id}/release`, { reason }).then((r) => r.data),
  cancel: (id: string, reason: string) =>
    apiClient.post(`/allocations/${id}/cancel`, { reason }).then((r) => r.data),
};

export const requestsApi = {
  list: (params?: { status?: string }) =>
    apiClient.get<Record<string, unknown>[]>("/requests", { params }).then((r) => r.data.map(normalizeRequest)),
  create: (data: {
    donation_id: string;
    requirement_id?: string | null;
    requesting_organization_id?: string;
    requested_quantity_kg: number;
    proposed_pickup_time?: string | null;
    message?: string | null;
  }) => {
    const requestingOrgId = data.requesting_organization_id || getActiveOrganizationId();
    if (!requestingOrgId) {
      throw new Error("Please select or create an NGO organization before requesting food.");
    }
    return apiClient
      .post<Record<string, unknown>>("/requests", {
        ...data,
        requesting_organization_id: requestingOrgId,
      })
      .then((r) => normalizeRequest(r.data));
  },
  accept: (id: string, data?: { eligibility_result_id?: string; notes?: string }) => {
    if (!data?.eligibility_result_id) {
      return Promise.reject(
        new Error(
          "Accepting a request requires an approved eligibility_result_id from logistics review."
        )
      );
    }
    return apiClient
      .post<Record<string, unknown>>(`/requests/${id}/accept`, {
        eligibility_result_id: data.eligibility_result_id,
      })
      .then((r) => normalizeRequest(r.data));
  },
  reject: (id: string, data?: { notes?: string }) =>
    apiClient
      .post<Record<string, unknown>>(`/requests/${id}/reject`, { notes: data?.notes ?? null })
      .then((r) => normalizeRequest(r.data)),
  cancel: (id: string, reason: string) =>
    apiClient.post(`/requests/${id}/cancel`, { reason }).then((r) => r.data),
};

export const trackingApi = {
  list: async (): Promise<TrackingRecord[]> => {
    const allocations = await allocationsApi.list();
    const results = await Promise.allSettled(
      allocations.map(async (alloc) => {
        const res = await apiClient
          .get<Record<string, unknown>>(`/allocations/${alloc.id}/tracking`)
          .then((r) => r.data);
        return normalizeTracking(res, alloc);
      })
    );
    return results
      .filter((r): r is PromiseFulfilledResult<TrackingRecord> => r.status === "fulfilled")
      .map((r) => r.value);
  },
  get: (allocationId: string) =>
    apiClient
      .get<Record<string, unknown>>(`/allocations/${allocationId}/tracking`)
      .then((r) => normalizeTracking(r.data)),
  updateStatus: async (allocationId: string, data: Record<string, unknown>) => {
    await apiClient.post(`/allocations/${allocationId}/tracking/events`, data);
    return trackingApi.get(allocationId);
  },
};

export const mediaApi = {
  getMetadata: (mediaId: string) =>
    apiClient.get<UploadedImage>(`/media/${mediaId}`).then((r) => r.data),
  getSignedAccessUrl: (mediaId: string) =>
    apiClient.get<{ signed_url: string; expires_in: number }>(`/media/${mediaId}/access`).then((r) => r.data),
  withdraw: (mediaId: string, reason: string) =>
    apiClient.post(`/media/${mediaId}/withdraw`, { reason }).then((r) => r.data),
};

export const matchesApi = {
  list: async (params?: Record<string, string | number | boolean | undefined>): Promise<MatchResult[]> => {
    const orgId = getActiveOrganizationId();
    const res = await apiClient.get<MatchResult[]>("/matches", {
      params: {
        organization_id: orgId || undefined,
        ...params,
      },
    });
    return res.data;
  },
  get: async (id: string): Promise<MatchResult> => {
    const list = await matchesApi.list({ include_ineligible: true });
    const found = list.find((m) => m.id === id);
    if (!found) {
      throw new Error("Match recommendation not found.");
    }
    return found;
  },
  recalculate: async () => {
    const orgId = getActiveOrganizationId();
    const res = await apiClient.post<{
      recalculated_pairs: number;
      eligible_matches: number;
      message: string;
    }>("/matches/recalculate", null, {
      params: { organization_id: orgId || undefined },
    });
    return res.data;
  },
};

function computeDonorStats(
  donations: Donation[],
  requests: DonationRequest[],
  allocations: Allocation[]
): DonorDashboardData {
  const totalDonated = donations.reduce(
    (sum, d) => sum + Number(d.available_quantity_kg || 0),
    0
  );
  const activeCount = donations.filter((d) =>
    ["available", "published", "draft", "partially_allocated"].includes(d.status)
  ).length;
  const completedCount = donations.filter((d) => d.status === "completed").length;
  const peopleFed = donations.reduce(
    (sum, d) => sum + Number(d.estimated_people_served || 0),
    0
  );
  return {
    total_food_donated_kg: Number(totalDonated.toFixed(2)),
    active_donations: activeCount,
    successful_matches: allocations.length,
    pending_requests: requests.filter((r) => r.status === "pending").length,
    completed_donations: completedCount,
    total_people_fed: peopleFed,
    food_saved_from_wastage_kg: Number(
      allocations.reduce((sum, a) => sum + Number(a.quantity_kg || 0), 0).toFixed(2)
    ),
    unread_notifications: 0,
    category_breakdown: buildCategoryBreakdown(donations),
    monthly_trends: [],
  };
}

function computeNgoStats(
  donations: Donation[],
  requirements: FoodRequirement[],
  requests: DonationRequest[],
  allocations: Allocation[]
): NGODashboardData {
  const totalReceived = allocations.reduce(
    (sum, a) => sum + Number(a.quantity_kg || 0),
    0
  );
  return {
    total_food_received_kg: Number(totalReceived.toFixed(2)),
    active_food_requests: requirements.filter((r) => r.status !== "closed").length,
    available_nearby_donations: donations.length,
    successful_matches: allocations.length,
    pending_requests: requests.filter((r) => r.status === "pending").length,
    people_helped: requirements.reduce(
      (sum, r) => sum + Number(r.people_to_feed || 0),
      0
    ),
    unread_notifications: 0,
    category_breakdown: buildCategoryBreakdown(requirements),
    monthly_trends: [],
  };
}

export const dashboardApi = {
  publicStats: async (): Promise<PublicImpactStats> => publicApi.impactStats(),
  computeDonorStats,
  computeNgoStats,
  donor: async (): Promise<DonorDashboardData> => {
    const [donations, requests, allocations] = await Promise.all([
      donationsApi.list().catch(() => [] as Donation[]),
      requestsApi.list().catch(() => [] as DonationRequest[]),
      allocationsApi.list().catch(() => [] as Allocation[]),
    ]);
    return computeDonorStats(donations, requests, allocations);
  },
  ngo: async (): Promise<NGODashboardData> => {
    const [donations, requirements, requests, allocations] = await Promise.all([
      donationsApi.list().catch(() => [] as Donation[]),
      requirementsApi.list().catch(() => [] as FoodRequirement[]),
      requestsApi.list().catch(() => [] as DonationRequest[]),
      allocationsApi.list().catch(() => [] as Allocation[]),
    ]);
    return computeNgoStats(donations, requirements, requests, allocations);
  },
};

export const notificationsApi = {
  list: async (): Promise<{ items: NotificationItem[]; unread_count: number }> => ({
    items: [],
    unread_count: 0,
  }),
  markRead: async (_id: string) => ({ ok: true }),
  markAllRead: async () => ({ ok: true }),
};

export const publicApi = {
  impactStats: async (): Promise<PublicImpactStats> => ({
    total_food_saved_kg: 0,
    total_meals_served: 0,
    total_donations_count: 0,
    completed_donations_count: 0,
    active_donors_count: 0,
    active_ngos_count: 0,
    successful_matches_count: 0,
  }),
};

export const platformReviewsApi = {
  me: async (): Promise<{ is_reviewer: boolean }> => {
    const res = await apiClient.get<{ is_reviewer: boolean }>("/platform/reviews/me");
    return res.data;
  },
  listOrganizationVerifications: async (
    limit = 50
  ): Promise<VerificationReviewQueueItem[]> => {
    const res = await apiClient.get<VerificationReviewQueueItem[]>(
      "/platform/reviews/organization-verifications",
      { params: { limit } }
    );
    return res.data;
  },
  getOrganizationVerificationHistory: async (
    organizationId: string,
    capability: "donor" | "recipient"
  ): Promise<CapabilityVerification[]> => {
    const res = await apiClient.get<CapabilityVerification[]>(
      `/platform/reviews/organizations/${organizationId}/capabilities/${capability}/verifications`
    );
    return res.data;
  },
  decideOrganizationVerification: async (
    verificationId: string,
    payload: {
      status: "approved" | "rejected" | "needs_info";
      decision_reason: string;
    }
  ): Promise<CapabilityVerification> => {
    const res = await apiClient.patch<CapabilityVerification>(
      `/platform/reviews/organization-verifications/${verificationId}`,
      payload
    );
    return res.data;
  },
  listFoodSafetyQueue: async (limit = 50): Promise<FoodSafetyAssessment[]> => {
    const res = await apiClient.get<FoodSafetyAssessment[]>(
      "/platform/reviews/food-safety-assessments",
      { params: { limit } }
    );
    return res.data;
  },
  getFoodSafetyDetails: async (
    donationId: string
  ): Promise<FoodSafetyReviewDetails> => {
    const res = await apiClient.get<FoodSafetyReviewDetails>(
      `/platform/reviews/food-safety-assessments/${donationId}`
    );
    return res.data;
  },
  listFoodSafetyRules: async (): Promise<FoodSafetyRule[]> => {
    const res = await apiClient.get<FoodSafetyRule[]>(
      "/platform/reviews/food-safety-rules"
    );
    return res.data;
  },
  decideFoodSafety: async (
    donationId: string,
    payload: {
      outcome: FoodSafetyOutcome;
      rule_id?: string | null;
      evidence: Record<string, unknown>;
      reason_codes?: string[];
      decision_reason: string;
      confirmed_hazard?: boolean;
    }
  ): Promise<FoodSafetyAssessment> => {
    const res = await apiClient.post<FoodSafetyAssessment>(
      `/platform/reviews/food-safety-assessments/${donationId}/decision`,
      {
        outcome: payload.outcome,
        rule_id: payload.rule_id ?? null,
        evidence: payload.evidence,
        reason_codes: payload.reason_codes ?? [],
        decision_reason: payload.decision_reason,
        confirmed_hazard: Boolean(payload.confirmed_hazard),
      }
    );
    return res.data;
  },
  listEligibilityQueue: async (
    limit = 50
  ): Promise<AllocationEligibilityResult[]> => {
    const res = await apiClient.get<AllocationEligibilityResult[]>(
      "/platform/reviews/allocation-eligibility",
      { params: { limit } }
    );
    return res.data;
  },
  getEligibilityDetails: async (
    resultId: string
  ): Promise<AllocationEligibilityReviewDetails> => {
    const res = await apiClient.get<AllocationEligibilityReviewDetails>(
      `/platform/reviews/allocation-eligibility/${resultId}`
    );
    return res.data;
  },
  getEligibilityHistory: async (
    resultId: string
  ): Promise<AllocationEligibilityReview[]> => {
    const res = await apiClient.get<AllocationEligibilityReview[]>(
      `/platform/reviews/allocation-eligibility/${resultId}/history`
    );
    return res.data;
  },
  decideEligibility: async (
    resultId: string,
    payload: {
      decision: "approved" | "rejected" | "needs_info";
      suitability_evidence: Record<string, unknown>;
      decision_reason: string;
    }
  ): Promise<AllocationEligibilityReview> => {
    const res = await apiClient.post<AllocationEligibilityReview>(
      `/platform/reviews/allocation-eligibility/${resultId}/decision`,
      payload
    );
    return res.data;
  },
};
