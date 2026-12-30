export type UserRole = "donor" | "ngo";
export type CapabilityName = "donor" | "recipient";
export type MembershipRole = "owner" | "admin" | "operator" | "viewer";

export const FOOD_CATEGORIES = [
  "Vegetarian",
  "Non-Vegetarian",
  "Snacks",
  "Dairy",
  "Bakery",
  "Fruits",
  "Vegetables",
  "Cooked Meals",
  "Packaged Food",
  "Others",
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export type FoodCondition =
  | "freshly_cooked"
  | "refrigerated"
  | "packaged_sealed"
  | "room_temp_safe"
  | "unsafe"
  | "spoiled";

export type StorageCondition =
  | "hot_held"
  | "refrigerated"
  | "ambient_clean"
  | "improper";

export type VerificationStatus =
  | "unsubmitted"
  | "submitted"
  | "approved"
  | "rejected"
  | "needs_info"
  | "withdrawn";

export interface CapabilityVerification {
  id: string;
  organization_id: string;
  capability: CapabilityName;
  status: Exclude<VerificationStatus, "unsubmitted">;
  submitted_by_user_id: string;
  reviewer_user_id?: string | null;
  submission_note?: string | null;
  decision_reason?: string | null;
  submitted_at: string;
  decided_at?: string | null;
}

export interface OrganizationCapability {
  capability: CapabilityName;
  is_enabled: boolean;
  verification_status: VerificationStatus;
  organization_type?: string | null;
  focus_area?: string | null;
  registration_number?: string | null;
  fssai_license?: string | null;
  service_radius_km?: number | null;
  beneficiary_capacity?: number | null;
}

export interface Organization {
  id: string;
  name: string;
  address?: string | null;
  city?: string | null;
  contact_person?: string | null;
  contact_phone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  created_by_user_id: string;
  created_at: string;
  updated_at: string;
  capabilities: OrganizationCapability[];
}

export interface OrganizationCreatePayload {
  name: string;
  address?: string | null;
  city?: string | null;
  contact_person?: string | null;
  contact_phone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  onboarding_key?: string | null;
  capabilities: Array<{
    capability: CapabilityName;
    organization_type?: string | null;
    focus_area?: string | null;
    registration_number?: string | null;
    fssai_license?: string | null;
    service_radius_km?: number | null;
    beneficiary_capacity?: number | null;
  }>;
}

export interface DonorProfile {
  id: string;
  organization_name: string;
  organization_type: string;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  contact_person: string;
  contact_phone: string;
  fssai_license?: string | null;
  bio?: string | null;
  verified: boolean;
}

export interface NGOProfile {
  id: string;
  organization_name: string;
  registration_number?: string | null;
  focus_area: string;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  contact_person: string;
  contact_phone: string;
  service_radius_km: number;
  beneficiary_capacity: number;
  bio?: string | null;
  verified: boolean;
}

export interface User {
  id: string;
  email: string;
  role: UserRole;
  full_name: string;
  phone: string;
  is_active: boolean;
  created_at: string;
  active_organization_id?: string | null;
  organizations?: Organization[];
  donor_profile?: DonorProfile | null;
  ngo_profile?: NGOProfile | null;
}

export interface UploadedImage {
  id: string;
  file_name?: string;
  file_url?: string;
  signed_url?: string;
  storage_provider?: string;
  content_type?: string;
  scan_status?: string;
  file_size_bytes?: number;
  is_primary?: boolean;
  created_at: string;
}

export interface Donation {
  id: string;
  donation_code?: string;
  donor_organization_id?: string;
  donor_id?: string;
  food_name: string;
  food_category: FoodCategory;
  food_description: string;
  available_quantity_kg: number;
  remaining_quantity_kg: number;
  preparation_date: string;
  preparation_time: string;
  expiry_date: string;
  safe_consumption_deadline: string;
  food_condition: FoodCondition;
  storage_condition: StorageCondition;
  estimated_people_served: number;
  pickup_location: string;
  complete_address?: string;
  latitude?: number;
  longitude?: number;
  contact_number?: string;
  additional_instructions?: string | null;
  allocation_mode?: "exclusive" | "partial";
  is_safe_for_donation?: boolean;
  safety_notes?: string | null;
  status: string;
  images: UploadedImage[];
  donor_summary?: {
    id: string;
    full_name: string;
    organization_name: string;
    organization_type: string;
    phone: string;
    city: string;
  } | null;
  distance_km?: number | null;
  created_at: string;
  updated_at: string;
}

export interface FoodRequirement {
  id: string;
  requirement_code?: string;
  recipient_organization_id?: string;
  ngo_id?: string;
  required_food_name: string;
  food_category: FoodCategory;
  required_quantity_kg: number;
  people_to_feed: number;
  preferred_pickup_location: string;
  complete_address?: string;
  latitude?: number;
  longitude?: number;
  max_distance_km: number;
  required_delivery_time: string;
  additional_requirements?: string | null;
  status: string;
  ngo_summary?: {
    id: string;
    full_name: string;
    organization_name: string;
    focus_area: string;
    phone: string;
    city: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface MatchResult {
  id: string;
  donation_id: string;
  requirement_id: string;
  ngo_id: string;
  donor_id: string;
  overall_score: number;
  match_label: "Excellent Match" | "Good Match" | "Moderate Match" | "Low Match";
  category_score: number;
  quantity_score: number;
  distance_score: number;
  freshness_score: number;
  pickup_feasibility_score: number;
  distance_km: number;
  remaining_safe_hours: number;
  explanation: string;
  score_breakdown: {
    weights?: Record<string, number>;
    scores?: Record<string, number>;
    reasons?: Record<string, string>;
    rejection_reasons?: string[];
  };
  is_eligible: boolean;
  donation?: Donation | null;
  requirement?: FoodRequirement | null;
  donor_organization?: string | null;
  ngo_organization?: string | null;
  existing_request_status?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DonationRequest {
  id: string;
  donation_id: string;
  requirement_id?: string | null;
  requesting_organization_id?: string;
  ngo_id?: string;
  donor_id?: string;
  match_result_id?: string | null;
  eligibility_result_id?: string | null;
  requested_quantity_kg: number;
  proposed_pickup_time?: string | null;
  message?: string | null;
  initiated_by?: "ngo" | "donor";
  status: "pending" | "accepted" | "rejected" | "cancelled";
  responded_at?: string | null;
  created_at: string;
  updated_at: string;
  donation_code?: string | null;
  food_name?: string | null;
  food_category?: string | null;
  donor_organization?: string | null;
  ngo_organization?: string | null;
  pickup_location?: string | null;
  safe_consumption_deadline?: string | null;
  match_score?: number | null;
}

export interface Allocation {
  id: string;
  donation_id: string;
  donor_organization_id: string;
  recipient_organization_id: string;
  request_id?: string | null;
  eligibility_result_id?: string | null;
  quantity_kg: number;
  status: string;
  confirmed_at?: string | null;
  released_at?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StatusHistoryItem {
  id: string;
  status: string;
  previous_status?: string | null;
  changed_by_user_id?: string | null;
  changed_by_name?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface TrackingRecord {
  id: string;
  allocation_id?: string;
  allocation_status?: string;
  allocation_mode?: string;
  unit?: string;
  donation_id: string;
  donation_code?: string;
  food_name?: string;
  food_category?: string;
  quantity_kg: number;
  estimated_people_served?: number;
  safe_consumption_deadline?: string | null;
  pickup_location?: string | null;
  donor_id?: string;
  donor_name?: string;
  donor_organization?: string;
  donor_phone?: string | null;
  donor_address?: string | null;
  donor_latitude?: number;
  donor_longitude?: number;
  ngo_id?: string | null;
  ngo_name?: string | null;
  ngo_organization?: string | null;
  ngo_phone?: string | null;
  ngo_address?: string | null;
  ngo_latitude?: number | null;
  ngo_longitude?: number | null;
  current_status: string;
  pickup_scheduled_at?: string | null;
  collected_at?: string | null;
  delivered_at?: string | null;
  completed_at?: string | null;
  pickup_notes?: string | null;
  delivery_notes?: string | null;
  volunteer_name?: string | null;
  volunteer_phone?: string | null;
  history: StatusHistoryItem[];
  created_at: string;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  notification_type: string;
  related_entity_type?: string | null;
  related_entity_id?: string | null;
  link_url?: string | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

export interface PublicImpactStats {
  total_food_saved_kg: number;
  total_meals_served: number;
  total_donations_count: number;
  completed_donations_count: number;
  active_donors_count: number;
  active_ngos_count: number;
  successful_matches_count: number;
}

export interface CategoryStat {
  category: string;
  count: number;
  quantity_kg: number;
}

export interface TrendPoint {
  label: string;
  donations: number;
  quantity_kg: number;
  people_fed: number;
}

export interface DonorDashboardData {
  total_food_donated_kg: number;
  active_donations: number;
  successful_matches: number;
  pending_requests: number;
  completed_donations: number;
  total_people_fed: number;
  food_saved_from_wastage_kg: number;
  unread_notifications: number;
  category_breakdown: CategoryStat[];
  monthly_trends: TrendPoint[];
}

export interface NGODashboardData {
  total_food_received_kg: number;
  active_food_requests: number;
  available_nearby_donations: number;
  successful_matches: number;
  pending_requests: number;
  people_helped: number;
  unread_notifications: number;
  category_breakdown: CategoryStat[];
  monthly_trends: TrendPoint[];
}

export interface VerificationReviewQueueItem {
  id: string;
  organization_id: string;
  organization_name: string;
  organization_type?: string | null;
  focus_area?: string | null;
  city?: string | null;
  fssai_license?: string | null;
  registration_number?: string | null;
  capability: "donor" | "recipient";
  submitted_by_user_id: string;
  submission_note?: string | null;
  submitted_at: string;
}

export type FoodSafetyOutcome = "passed" | "rejected" | "human_review";

export interface FoodSafetyAssessment {
  id: string;
  donation_id: string;
  food_safety_rule_id?: string | null;
  rule_version: string;
  assessment_method: string;
  outcome: FoodSafetyOutcome;
  evidence: Record<string, unknown>;
  reason_codes: string[];
  decision_reason: string;
  confirmed_hazard: boolean;
  assessor_user_id: string;
  assessed_at: string;
  supersedes_assessment_id?: string | null;
}

export interface FoodSafetyRule {
  id: string;
  version: string;
  food_category?: string | null;
  rule_status: string;
  effective_at: string;
  expires_at?: string | null;
}

export interface FoodSafetyReviewDetails {
  donation: {
    id: string;
    donor_organization_id: string;
    food_name: string;
    food_category: string;
    food_description: string;
    available_quantity_kg: number;
    remaining_quantity_kg: number;
    preparation_date: string;
    preparation_time: string;
    expiry_date: string;
    safe_consumption_deadline: string;
    food_condition: string;
    storage_condition: string;
    estimated_people_served: number;
    pickup_location: string;
    additional_instructions?: string | null;
    donation_status: string;
    allocation_mode: string;
    version: number;
  };
  assessment: FoodSafetyAssessment | null;
}

export interface AllocationEligibilityResult {
  id: string;
  evaluation_run_id: string;
  donation_id: string;
  donation_code: string;
  food_name: string;
  donation_status: string;
  allocation_mode: string;
  remaining_quantity_kg: number;
  safe_consumption_deadline: string;
  expiry_date: string;
  current_donation_version: number;
  candidate_organization_id: string;
  candidate_organization_name: string;
  requirement_id?: string | null;
  donation_version: number;
  safety_assessment_id?: string | null;
  result_status: "ineligible" | "review_required";
  reason_codes: string[];
  straight_line_distance_km?: number | null;
  estimated_travel_seconds?: number | null;
  route_provider?: string | null;
  ranking_policy_version?: string | null;
  ranking_score?: number | null;
  rank_position?: number | null;
  evaluated_at: string;
  review_status: "pending" | "approved" | "rejected" | "needs_info" | "ineligible";
  review_decision_reason?: string | null;
  review_decided_at?: string | null;
  allocation_id?: string | null;
  allocation_status: "unallocated" | "reserved" | "confirmed" | "released" | "cancelled";
  allocated_quantity_kg?: number | null;
  is_stale: boolean;
}

export interface AllocationEligibilityReview {
  id: string;
  eligibility_result_id: string;
  reviewer_user_id: string;
  decision: "approved" | "rejected" | "needs_info";
  suitability_evidence: Record<string, unknown>;
  decision_reason: string;
  decided_at: string;
}

export interface AllocationEligibilityReviewDetails {
  eligibility_result_id: string;
  donation_latitude?: number | null;
  donation_longitude?: number | null;
  recipient_latitude?: number | null;
  recipient_longitude?: number | null;
  straight_line_distance_km?: number | null;
  route_provider?: string | null;
  ranking_policy_version?: string | null;
}
