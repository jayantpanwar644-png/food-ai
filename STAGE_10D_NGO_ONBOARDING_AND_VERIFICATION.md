# FoodBridge AI — Stage 10D: NGO Onboarding and Verification Readiness

**Current Live State:** `0` approved `recipient` verifications (`organization_capabilities`: `1` enabled `recipient` org, `organization_verifications`: `0` `recipient` submissions).  
**Security Posture:** Matching (`list_organization_matches`), eligibility (`create_allocation_eligibility_snapshot`), requests (`donation_requests`), and allocations (`donation_allocations`) all enforce `has_verified_organization_capability(org_id, 'recipient') = true` and `NOT is_organization_restricted(org_id)`.

---

## 1. What a Genuine NGO Must Provide to Onboard & Pass Verification

1. **Authenticated Account & Organization (`POST /api/organizations`):**
   - Organization `name`, `city`, `address`, `contact_phone`, geographic coordinates (`location` for distance/eligibility), and `recipient` capability (`registration_number`, `focus_area`).
2. **Verification Submission (`POST /api/organizations/{id}/capabilities/recipient/verifications` via `/profile`):**
   - Non-empty `submission_note` detailing NGO registration (Trust/Society/Section 8), FSSAI 2011 registration/license details where applicable under Reg 5(1), primary focus area, beneficiary capacity, and Schedule-I transport/storage/reheating capability.
3. **Independent Platform Reviewer Decision (`/platform/reviews`):**
   - Reviewer inspects immutable verification history (`submitted` → `needs_info` → resubmitted → `approved` or `rejected`).
   - Reviewers are blocked from deciding verifications for organizations they belong to (`42501`).

## 2. Matching Eligibility Conditions (Verified)

Even after `recipient` capability is `approved`, `list_organization_matches` (`0017`) only marks a donation eligible when **all** of the following hold simultaneously:
1. `donations.donation_status IN ('available', 'partially_allocated')` and `remaining_quantity_kg > 0`.
2. `safe_consumption_deadline > now()`, `expiry_date >= UTC date`, and `food_condition NOT IN ('unsafe', 'spoiled')`.
3. `public.is_donation_safety_passed(d.id) = true` (active or superseded non-recalled rule).
4. `NOT public.is_organization_restricted(ngo_id)`.
5. Food category, quantity (`exclusive` vs `partial`), geographic distance (`max_distance_km`), and delivery-time feasibility match the NGO's active `food_requirements` row.
