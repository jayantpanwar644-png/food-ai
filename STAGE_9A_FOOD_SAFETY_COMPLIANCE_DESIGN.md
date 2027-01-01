# FoodBridge AI — Stage 9A: Governed Food Safety Rules & FSSAI Compliance Design

**Date:** 2026-12-30  
**Project Root:** `C:\Users\Deepak Panchal\Documents\food-ai`  
**Primary Regulatory Reference:** *Food Safety and Standards (Recovery and Distribution of Surplus Food) Regulations, 2019* (FSSAI Gazette Notification F. No. REG/11/27/Surplus Food/FSSAI-2017, dated July 26, 2019 / published July 30, 2019; compliance extended to January 1, 2021; anchored with *Food Safety and Standards (Licensing and Registration of Food Business) Regulations, 2011*).

> **Disclaimer:** Mapping or implementing regulatory fields and workflows in software does **not** make FoodBridge AI FSSAI-certified or legally compliant. Legal compliance requires valid FBO/SFDO licenses, physical food-safety practices, and human governance.

---

## 1. Regulatory Mapping: Regulations 4–7, Schedule I, and Schedule II

### A. Regulation 4 — Responsibilities of Food Business Operator (Donor)
| Sub-clause | Requirement | Existing Schema / Workflow | Check Type | Gap / Missing Capability |
| :--- | :--- | :--- | :--- | :--- |
| **Reg 4(1)–(2)** | Surplus food must be safe for human consumption; unsafe/spoiled/contaminated food must not be distributed. | `donations.food_condition`, `food_safety_assessments`, `review_food_safety_assessment` (blocks `'unsafe'`/`'spoiled'` and `confirmed_hazard = true` from passing). | Human judgement + DB guard | Zero active rules in `public.food_safety_rules`; no donation can pass assessment yet. |
| **Reg 4(3)** | Proper segregation & handling per **Schedule-I**. | `donations.food_category`, `storage_condition`, `additional_instructions`, `food_safety_assessments.evidence` (JSONB). | Evidence check + Human judgement | No structured segregation/disposal-bin attestation field. |
| **Reg 4(4)** | Handover well before spoilage/expiry so needy persons can consume within remaining shelf-life. | `donations.preparation_date`, `preparation_time`, `expiry_date`, `safe_consumption_deadline`. | Evidence check + DB guard | None at schema level (`safe_consumption_deadline > now()` and `expiry_date >= UTC date` enforced). |

### B. Regulation 5 — Responsibilities of Surplus Food Distribution Organization (SFDO / NGO)
| Sub-clause | Requirement | Existing Schema / Workflow | Check Type | Gap / Missing Capability |
| :--- | :--- | :--- | :--- | :--- |
| **Reg 5(1)** | SFDOs must be registered/licensed under FSSAI 2011 Regs and source only from reliable FBOs holding valid licenses/registrations. | `organization_capabilities` (`fssai_license`, `registration_number`), `organization_verifications`, `has_verified_organization_capability`. | Evidence check + Human review | Currently `0` approved `recipient` verifications in live DB; `recipient` capability form does not mandate `fssai_license`. |
| **Reg 5(2)** | Adequate infrastructure/facilities for **transport, storage, and reheating** complying with **Schedule-I**. | `organization_capabilities.focus_area`, `verification` `submission_note`. | Human judgement | Missing structured SFDO transport/cold-chain/storage/reheating infrastructure fields. |
| **Reg 5(3)** | No distribution of surplus food after expiration of shelf life. | `donations.safe_consumption_deadline > now()`, `expiry_date`, `is_donation_safety_passed`. | Automated DB guard | None at discovery/allocation; tracking completion should also warn/block if past `safe_consumption_deadline` if required. |

### C. Regulation 6 — Labeling Requirements of Donated Foods
| Sub-clause | Requirement | Existing Schema / Workflow | Check Type | Gap / Missing Capability |
| :--- | :--- | :--- | :--- | :--- |
| **Reg 6(1)** | Pre-packed food must retain complete original label (product name, manufacturer, ingredients, original expiry). | `donations.food_category = 'Packaged Food'`, `food_name`, `expiry_date`, `media` (`safety_evidence` / `donation_image`). | Evidence check (photo/declaration) + Human review | No structured `original_label_intact` boolean or manufacturer/ingredients fields; media reads fail-closed while scanning is `not_configured`. |
| **Reg 6(2)** | Prepared/cooked food label: food name, donor source, prep date/time, recommended last consumption date/time, **veg/non-veg declaration**. | `donations.food_name`, `donor_organization_id`, `preparation_date`, `preparation_time`, `safe_consumption_deadline`, `food_category` (`Vegetarian` / `Non-Vegetarian` / `Cooked Meals`). | Evidence check + Human review | `Cooked Meals` category does not separately capture veg vs. non-veg symbol/declaration when `food_category = 'Cooked Meals'`. |
| **Reg 6(3)** | Original labels must never be masked, defaced, or altered. | `food_safety_assessments.evidence` (JSONB). | Human judgement / attestation | No dedicated donor/reviewer attestation flag. |

### D. Regulation 7 & Schedule-I / Schedule-II — Handling & Mandatory 12-Field Record-Keeping
- **Schedule-I (Handling, Segregation, Hygiene, Infrastructure):**
  - Unfit food segregated in containers marked **"Food for Disposal"**: not modeled as a dedicated disposition record.
  - Personnel/volunteer health, personal hygiene, and **FoSTaC** training: not modeled (`tracking_records` only stores `volunteer_name`, `volunteer_phone`).
- **Schedule-II (12 Mandatory Log Fields):**
  1. Donor name & address → `organizations.name`, `donation_private_details.complete_address` (**Implemented**)
  2. SFDO name & address → `organizations.name`, `organizations.address` (**Implemented**)
  3. Date of donation → `donations.created_at` (**Implemented**)
  4. Name of food item → `donations.food_name` (**Implemented**)
  5. Batch / lot number → **Missing** (not a column on `donations`)
  6. Date of manufacture → `donations.preparation_date` (for prepared food; no separate `manufacture_date` for packaged) (**Partial**)
  7. Best Before / Use By / expiry date → `donations.expiry_date`, `safe_consumption_deadline` (**Implemented**)
  8. Quantity donated → `donations.available_quantity_kg` (**Implemented**)
  9. Temperature at handover → **Missing** as dedicated numeric column (`food_safety_assessments.evidence` JSONB only)
  10. Quantity distributed by SFDO → `donation_allocations.allocated_quantity_kg` (**Partial** — tracks allocated kg, not actual distributed kg at completion)
  11. Distribution location/area → **Missing** as structured field (free-text `tracking_events.notes` / NGO org address only)
  12. Date of distribution → `tracking_events.occurred_at` on `completed` (**Implemented**)

---

## 2. Donor (FBO) vs. SFDO (NGO) Responsibility Split

- **Donor (FBO) Responsibilities:** Holds valid FSSAI license/registration; ensures food is safe and unspoiled; segregates unfit food; declares accurate prep/expiry times, storage conditions, and labeling (veg/non-veg or intact original packaging); submits safety evidence; logs handover details.
- **SFDO (NGO) Responsibilities:** Holds valid registration/FSSAI compliance; maintains safe transport, cold/ambient storage, and reheating infrastructure; trains volunteers on hygiene; verifies food condition & temperature at pickup; distributes strictly before shelf-life expiry; logs distributed quantity, location, and date.
- **Platform Reviewer Responsibilities:** Independently verifies org capabilities (`organization_verifications`) and assesses donation safety evidence (`food_safety_assessments`) against **already-approved active rules** (`food_safety_rules`), without being able to invent, edit, or activate rules themselves.

---

## 3. Authorization Architecture Inspection & Missing Administrator Role

### Findings from Code & Database (`0002`, `0003`, `backend/app/authz/platform.py`)
1. **`public.platform_safety_reviewers`** (`0002`) is the **only** platform-level privilege table in the database (`user_id`, `reviewer_status IN ('active', 'revoked')`, `created_at`, `revoked_at`).
2. **`public.is_platform_safety_reviewer()`** is the **only** platform-level authorization function.
3. **`public.food_safety_rules`** (`0003`):
   - RLS is enabled (`ALTER TABLE public.food_safety_rules ENABLE ROW LEVEL SECURITY`).
   - All table privileges were revoked from `PUBLIC`, `anon`, `authenticated`, except `GRANT SELECT ON public.food_safety_rules TO authenticated` paired with `CREATE POLICY food_safety_rules_active_read ON public.food_safety_rules FOR SELECT TO authenticated USING (rule_status = 'active')`.
   - There are **no** `INSERT`, `UPDATE`, or `DELETE` policies, **no** `platform_administrators` (or `food_safety_rule_administrators`) table, **no** `is_platform_administrator()` SQL function, and **no** admin dependency in `backend/app/authz/platform.py`.

### Why Part B Cannot Be Implemented Without Stopping Here
Per Stage 9 security constraints:
- *"Do not treat platform reviewers as administrators by default."*
- *"Do not grant reviewer users administrator permissions automatically."*
- *"Do not create arbitrary administrator accounts."*
- ***"If no safe administrator authorization mechanism exists, stop and report the missing capability instead of bypassing it."***

Because **no separate platform administrator role or provisioning mechanism exists** in the database or backend, implementing client-facing or API-facing rule creation/approval/activation endpoints right now would require either reusing `platform_safety_reviewers` (explicitly forbidden) or inventing/seeding an unauthorized administrator role without owner approval.

---

## 4. Target Governed Rule Lifecycle Design (For Next Approved Migration)

Once the project owner authorizes a dedicated administrator registry (provisioned strictly by a trusted database operator in SQL, mirroring `0002`), the lifecycle should enforce:
1. **Separate Registry (`public.platform_administrators`):** `user_id uuid PRIMARY KEY REFERENCES auth.users(id)`, `admin_status IN ('active', 'revoked')`, `created_at`, `revoked_at`, RLS enabled with `REVOKE ALL` from `PUBLIC, anon, authenticated`, and `SECURITY DEFINER` `public.is_platform_administrator()`.
2. **Draft Creation (`create_food_safety_rule_draft`):** `SECURITY DEFINER`, requires `is_platform_administrator()`, inserts `rule_status = 'draft'` with mandatory `rule_code`, `version`, `jurisdiction`, `food_category`, `source_title`, `source_url`, `source_revision`, `rule_definition` (non-empty JSONB).
3. **Approval & Activation (`activate_food_safety_rule`):** `SECURITY DEFINER`, requires `is_platform_administrator()`, enforces `approved_by_user_id = auth.uid()` and `effective_at IS NOT NULL`, optionally separates creator vs. approver if two-person control is desired, transitions `'draft' -> 'active'` only.
4. **Retirement (`retire_food_safety_rule`):** `SECURITY DEFINER`, transitions `'active' -> 'retired'` without mutating `rule_definition` or `version`, preserving historical `food_safety_assessments.food_safety_rule_id` and `rule_version` integrity.
5. **Reviewer Separation:** Platform reviewers keep read-only `SELECT` on active rules (`food_safety_rules_active_read`) and `review_food_safety_assessment` — they cannot create, edit, approve, activate, or retire rules.
