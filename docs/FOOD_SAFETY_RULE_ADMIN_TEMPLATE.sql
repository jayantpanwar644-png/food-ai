-- ============================================================================
-- FoodBridge AI — Administrator Food Safety Rule Configuration Template
-- ============================================================================
-- Purpose:
--   Documented SQL template for an authorized Supabase database administrator
--   (postgres / migration role) to create, approve, activate, and retire
--   records in public.food_safety_rules without weakening RLS or
--   foodbridge_runtime privileges.
--
-- IMPORTANT:
--   1. Do NOT invent safety rules, thresholds, or source references.
--   2. Replace every <PLACEHOLDER> with verified values from an authoritative
--      food-safety document (e.g., FSSAI) and an actual approving user UUID
--      present in public.users / auth.users.
--   3. Do NOT execute this template as-is.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- STEP 1: Create a DRAFT rule with full provenance (idempotent on rule_code+version)
-- ----------------------------------------------------------------------------
-- Supported food_category values (or NULL for all categories):
--   'Vegetarian', 'Non-Vegetarian', 'Snacks', 'Dairy', 'Bakery',
--   'Fruits', 'Vegetables', 'Cooked Meals', 'Packaged Food', 'Others'
INSERT INTO public.food_safety_rules (
    rule_code,
    version,
    jurisdiction,
    food_category,
    source_title,
    source_url,
    source_revision,
    rule_definition,
    rule_status
)
VALUES (
    '<RULE_CODE>',                 -- e.g., 'FSSAI-COOKED-HOT-HOLD'
    '<RULE_VERSION>',              -- e.g., '1.0.0'
    '<JURISDICTION>',              -- e.g., 'IN-FSSAI' or NULL
    NULL,                          -- or one of the 10 allowed food_category values
    '<AUTHORITATIVE_SOURCE_TITLE>',
    '<AUTHORITATIVE_SOURCE_URL>',
    '<SOURCE_REVISION_OR_DATE>',
    '{
      "source_basis": "<AUTHORITATIVE_SECTION_REF>",
      "required_checks": []
    }'::jsonb,
    'draft'
)
ON CONFLICT (rule_code, version) DO NOTHING;

-- ----------------------------------------------------------------------------
-- STEP 2: Activate the rule ONLY after legitimate authority sign-off
-- ----------------------------------------------------------------------------
-- Constraint enforced by table:
--   rule_status = 'active' requires approved_by_user_id IS NOT NULL
--   AND effective_at IS NOT NULL
--   AND (expires_at IS NULL OR expires_at > effective_at).
-- Ensure the approving user row exists in public.users first.
INSERT INTO public.users (id)
VALUES ('<APPROVING_USER_UUID>'::uuid)
ON CONFLICT (id) DO NOTHING;

UPDATE public.food_safety_rules
   SET rule_status         = 'active',
       approved_by_user_id = '<APPROVING_USER_UUID>'::uuid,
       effective_at        = COALESCE(effective_at, now()),
       expires_at          = NULL  -- or '<EXPIRES_AT_TIMESTAMPTZ>'::timestamptz (> effective_at)
 WHERE rule_code   = '<RULE_CODE>'
   AND version     = '<RULE_VERSION>'
   AND rule_status = 'draft';

-- ----------------------------------------------------------------------------
-- STEP 3 (Optional, for future rule lifecycle): Retire an active rule
-- ----------------------------------------------------------------------------
-- Note: Retiring a rule preserves historical food_safety_assessments rows
-- (ON DELETE RESTRICT + rule_version snapshot), but is_donation_safety_passed()
-- requires r.rule_status = 'active' and (r.expires_at IS NULL OR r.expires_at > now()).
-- Retiring/expiring a rule will immediately block publishing/discovery/allocation
-- of donations whose latest assessment references that retired/expired rule.
--
-- UPDATE public.food_safety_rules
--    SET rule_status = 'retired',
--        expires_at  = COALESCE(expires_at, now())
--  WHERE rule_code   = '<RULE_CODE>'
--    AND version     = '<RULE_VERSION>'
--    AND rule_status = 'active';

COMMIT;
