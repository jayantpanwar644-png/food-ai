import type { Organization, OrganizationCreatePayload, User } from "@/types";

export interface RegistrationResult {
  status: "signed_in" | "confirmation_required";
  user: User | null;
  message?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateRegistrationInput(input: {
  email: string;
  password: string;
  fullName: string;
  organizationName: string;
}): string | null {
  const email = input.email.trim();
  if (!email || !EMAIL_PATTERN.test(email)) {
    return "Please enter a valid email address (for example, name@example.com).";
  }
  if (input.password.length < 6) {
    return "Password must be at least 6 characters long.";
  }
  if (!input.fullName.trim()) {
    return "Full name is required.";
  }
  if (!input.organizationName.trim()) {
    return "Organization name is required.";
  }
  return null;
}

export function mapAuthErrorMessage(err: unknown, fallback = "Something went wrong."): string {
  const e = err as {
    code?: string;
    status?: number;
    message?: string;
    response?: { status?: number; statusText?: string; data?: { detail?: unknown; message?: string } };
  };

  const code = (e?.code || "").toLowerCase();
  const msg = (e?.message || "").toLowerCase();
  const status = e?.status ?? e?.response?.status;

  if (code === "email_address_invalid" || msg.includes("email_address_invalid")) {
    return "Supabase Auth rejected this email address (email_address_invalid). Use a real, non-disposable email address or check your Supabase Auth email/SMTP settings.";
  }
  if (msg.includes("invalid email")) {
    return "The email address format is invalid. Please use a valid email address.";
  }
  if (code === "over_email_send_rate_limit" || msg.includes("over_email_send_rate_limit") || status === 429) {
    return "Too many confirmation emails were requested (over_email_send_rate_limit). Please wait before trying again.";
  }
  if (code === "user_already_exists" || msg.includes("already registered") || msg.includes("already exists")) {
    return "An account with this email already exists. Please sign in instead.";
  }
  if (code === "weak_password" || msg.includes("weak_password")) {
    return "Password is too weak. Use at least 6 characters with a mix of letters and numbers.";
  }
  if (code === "invalid_credentials" || msg.includes("invalid login credentials")) {
    return "Invalid email or password.";
  }
  if (code === "email_not_confirmed" || msg.includes("email not confirmed")) {
    return "Please confirm your email address using the link sent by Supabase before signing in.";
  }

  const detail = e?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) {
    if (detail === "Not Found") {
      return "Requested API endpoint was not found (404). Verify the backend server is running.";
    }
    if (detail === "operation_forbidden") {
      return "Permission denied: your organization must have an approved capability verification and required role to perform this action. Check your verification status on the Profile page.";
    }
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d: { msg?: string }) => d?.msg || JSON.stringify(d)).join("; ");
  }
  if (e?.response?.data?.message) return e.response.data.message;
  if (e?.message === "Not Found") {
    return "Requested endpoint was not found (404). Verify the backend server is running.";
  }
  return e?.message || fallback;
}

export function parseAuthCallbackParams(search: string, hash: string): {
  error: string | null;
  type: string | null;
} {
  const queryParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const hashParams = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const errorCode = hashParams.get("error_code") || queryParams.get("error_code");
  const errorDesc =
    hashParams.get("error_description") ||
    queryParams.get("error_description") ||
    hashParams.get("error") ||
    queryParams.get("error");
  const type = hashParams.get("type") || queryParams.get("type");

  if (errorCode || errorDesc) {
    return {
      error: mapAuthErrorMessage({ code: errorCode || undefined, message: errorDesc || undefined }),
      type,
    };
  }
  return { error: null, type };
}

export interface RegistrationDeps {
  signUp: (email: string, password: string) => Promise<{ session: unknown | null; error: unknown | null }>;
  listOrganizations: () => Promise<Organization[]>;
  createOrganization: (payload: OrganizationCreatePayload) => Promise<Organization>;
  fetchMe: () => Promise<User>;
  savePendingOrg: (payload: OrganizationCreatePayload) => void;
  clearPendingOrg: () => void;
  setActiveOrgId: (id: string) => void;
}

export async function executeRegistration(
  email: string,
  password: string,
  orgPayload: OrganizationCreatePayload,
  deps: RegistrationDeps
): Promise<RegistrationResult> {
  const { session, error } = await deps.signUp(email.trim().toLowerCase(), password);
  if (error) {
    throw error;
  }

  if (!session) {
    deps.savePendingOrg(orgPayload);
    return {
      status: "confirmation_required",
      user: null,
      message:
        "Account created! Please check your email and click the Supabase confirmation link before signing in.",
    };
  }

  const existingOrgs = await deps.listOrganizations();
  if (existingOrgs.length === 0) {
    const created = await deps.createOrganization(orgPayload);
    deps.setActiveOrgId(created.id);
  } else {
    deps.setActiveOrgId(existingOrgs[0].id);
  }
  deps.clearPendingOrg();

  const user = await deps.fetchMe();
  return { status: "signed_in", user };
}

export async function syncPendingOrganization(deps: {
  getPendingOrg: () => OrganizationCreatePayload | null;
  clearPendingOrg: () => void;
  listOrganizations: () => Promise<Organization[]>;
  createOrganization: (payload: OrganizationCreatePayload) => Promise<Organization>;
  setActiveOrgId: (id: string) => void;
}): Promise<void> {
  const pending = deps.getPendingOrg();
  if (!pending) return;

  const existingOrgs = await deps.listOrganizations();
  if (existingOrgs.length === 0) {
    const created = await deps.createOrganization(pending);
    deps.setActiveOrgId(created.id);
  } else {
    deps.setActiveOrgId(existingOrgs[0].id);
  }
  deps.clearPendingOrg();
}
