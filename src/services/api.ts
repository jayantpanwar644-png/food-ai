import axios from "axios";
import type {
  Donation,
  DonationRequest,
  DonorDashboardData,
  FoodRequirement,
  MatchResult,
  NGODashboardData,
  NotificationItem,
  PublicImpactStats,
  TrackingRecord,
  UploadedImage,
  User,
} from "@/types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem("foodbridge_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem("foodbridge_token");
    }
    return Promise.reject(err);
  }
);

export const authApi = {
  register: (data: Record<string, unknown>) =>
    apiClient.post<{ access_token: string; user: User }>("/auth/register", data).then((r) => r.data),
  login: (data: { email: string; password: string }) =>
    apiClient.post<{ access_token: string; user: User }>("/auth/login", data).then((r) => r.data),
  logout: () => apiClient.post("/auth/logout").then((r) => r.data),
  me: () => apiClient.get<User>("/auth/me").then((r) => r.data),
  updateProfile: (data: Record<string, unknown>) =>
    apiClient.put<User>("/auth/profile", data).then((r) => r.data),
  forgotPassword: (email: string) =>
    apiClient.post<{ message: string; reset_token?: string | null }>("/auth/forgot-password", { email }).then((r) => r.data),
  resetPassword: (data: { token: string; new_password: string }) =>
    apiClient.post<{ message: string }>("/auth/reset-password", data).then((r) => r.data),
};

export const donationsApi = {
  list: (params?: Record<string, string | number | undefined>) =>
    apiClient.get<Donation[]>("/donations", { params }).then((r) => r.data),
  get: (id: number) => apiClient.get<Donation>(`/donations/${id}`).then((r) => r.data),
  create: (data: Record<string, unknown>) =>
    apiClient.post<Donation>("/donations", data).then((r) => r.data),
  update: (id: number, data: Record<string, unknown>) =>
    apiClient.put<Donation>(`/donations/${id}`, data).then((r) => r.data),
  remove: (id: number) => apiClient.delete(`/donations/${id}`).then((r) => r.data),
  uploadImages: (id: number, files: File[]) => {
    const formData = new FormData();
    files.forEach((f) => formData.append("files", f));
    return apiClient
      .post<UploadedImage[]>(`/donations/${id}/images`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },
};

export const requirementsApi = {
  list: (params?: Record<string, string | undefined>) =>
    apiClient.get<FoodRequirement[]>("/requirements", { params }).then((r) => r.data),
  create: (data: Record<string, unknown>) =>
    apiClient.post<FoodRequirement>("/requirements", data).then((r) => r.data),
  update: (id: number, data: Record<string, unknown>) =>
    apiClient.put<FoodRequirement>(`/requirements/${id}`, data).then((r) => r.data),
  remove: (id: number) => apiClient.delete(`/requirements/${id}`).then((r) => r.data),
};

export const matchesApi = {
  list: (params?: Record<string, string | number | boolean | undefined>) =>
    apiClient.get<MatchResult[]>("/matches", { params }).then((r) => r.data),
  get: (id: number) => apiClient.get<MatchResult>(`/matches/${id}`).then((r) => r.data),
  recalculate: () =>
    apiClient.post<{ recalculated_pairs: number; eligible_matches: number; message: string }>("/matches/recalculate").then((r) => r.data),
};

export const requestsApi = {
  list: (params?: { status?: string }) =>
    apiClient.get<DonationRequest[]>("/requests", { params }).then((r) => r.data),
  create: (data: {
    donation_id: number;
    requirement_id?: number;
    requested_quantity_kg?: number;
    proposed_pickup_time?: string;
    message?: string;
  }) => apiClient.post<DonationRequest>("/requests", data).then((r) => r.data),
  accept: (id: number, data?: Record<string, unknown>) =>
    apiClient.put<DonationRequest>(`/requests/${id}/accept`, data || {}).then((r) => r.data),
  reject: (id: number, data?: Record<string, unknown>) =>
    apiClient.put<DonationRequest>(`/requests/${id}/reject`, data || {}).then((r) => r.data),
};

export const trackingApi = {
  list: () => apiClient.get<TrackingRecord[]>("/tracking").then((r) => r.data),
  get: (donationId: number) =>
    apiClient.get<TrackingRecord>(`/tracking/${donationId}`).then((r) => r.data),
  updateStatus: (donationId: number, data: Record<string, unknown>) =>
    apiClient.put<TrackingRecord>(`/tracking/${donationId}/status`, data).then((r) => r.data),
};

export const dashboardApi = {
  publicStats: () => apiClient.get<PublicImpactStats>("/dashboard/public").then((r) => r.data),
  donor: () => apiClient.get<DonorDashboardData>("/dashboard/donor").then((r) => r.data),
  ngo: () => apiClient.get<NGODashboardData>("/dashboard/ngo").then((r) => r.data),
};

export const notificationsApi = {
  list: () =>
    apiClient
      .get<{ items: NotificationItem[]; unread_count: number }>("/notifications")
      .then((r) => r.data),
  markRead: (id: number) =>
    apiClient.put<NotificationItem>(`/notifications/${id}/read`).then((r) => r.data),
  markAllRead: () => apiClient.put("/notifications/read-all").then((r) => r.data),
};
