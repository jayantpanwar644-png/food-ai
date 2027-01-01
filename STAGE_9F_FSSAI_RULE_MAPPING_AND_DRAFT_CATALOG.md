# FoodBridge AI — Stage 9F: FSSAI Rule Mapping and Draft Catalog

**Date:** 2026-12-30  
**Primary Legal Source:** *Food Safety and Standards (Recovery and Distribution of Surplus Food) Regulations, 2019* — Gazette Notification `F. No. REG/11/27/Surplus Food/FSSAI-2017` (notified July 26, 2019; published July 30, 2019; compliance extended to January 1, 2021).  
**Official URL:** `https://www.fssai.gov.in/upload/uploadfiles/files/Gazette_Notification_Surplus_Food_06_08_2019.pdf`  
**Status:** **Draft Catalog Only** — Zero rules inserted or activated in the live database. No legal approval claimed.

> **Legal Safeguard:** Software workflows and rule drafts do **not** make FoodBridge AI FSSAI-certified or legally compliant. No numerical temperature thresholds, shelf-life hours, or licensing exemptions have been invented. Missing or contradictory evidence remains in `human_review` or fails closed. Confirmed hazards (`confirmed_hazard = true`) can never be waived.

---

## 1. Separation of Regulatory Domains

1. **Donor Organization Eligibility (Reg 4, Reg 5(1), FSSAI 2011 Licensing/Registration):** Governed via `organization_capabilities` (`donor`, `fssai_license`) and `organization_verifications` (independent platform reviewer approval).
2. **SFDO / NGO Organization Eligibility (Reg 5(1)–(2), Schedule-I Infrastructure):** Governed via `organization_capabilities` (`recipient`, `registration_number`, `focus_area`) and `organization_verifications`.
3. **Food-Item Safety, Transport/Storage, Labeling, and Record-Keeping (Reg 4, Reg 5(3), Reg 6, Reg 7, Schedule I & II):** Governed via category-scoped `food_safety_rules` drafts + `food_safety_assessments` reviewed by independent platform reviewers.

---

## 2. Proposed Draft Rule Catalog (Uninserted, Unactivated)

### Draft 1 — `FSSAI-2019-COOKED-MEALS` (Version `1.0`)
- **Jurisdiction:** `IN` | **Food Category:** `Cooked Meals`
- **Source Revision:** `Gazette F. No. REG/11/27/Surplus Food/FSSAI-2017 (2019)`
- **Legal References:** Reg 4(1)–(4), Reg 6(2), Schedule-I (handling, hygiene, timely handover), Schedule-II (items 1–9).
- **Plain-Language Explanation:** Prepared/cooked meals must be safe for human consumption, handled under hygienic conditions, labeled with food name, donor source, preparation date/time, recommended last consumption date/time, and veg/non-veg declaration, and handed over well before spoilage.
- **Required Evidence:** `preparation_date`, `preparation_time`, `safe_consumption_deadline > now()`, `food_condition` not `'unsafe'`/`'spoiled'`, `storage_condition` not `'improper'`, donor attestation of veg/non-veg declaration and hygienic holding.
- **Actors & Automation:** Donor submits evidence; Automated DB guards block expired/`unsafe`/`spoiled`; Platform Reviewer performs final human judgment.
- **Missing/Contradictory Evidence:** Remains in `human_review` (or rejected if `confirmed_hazard = true`).

### Draft 2 — `FSSAI-2019-PACKAGED-FOOD` (Version `1.0`)
- **Jurisdiction:** `IN` | **Food Category:** `Packaged Food`
- **Source Revision:** `Gazette F. No. REG/11/27/Surplus Food/FSSAI-2017 (2019)`
- **Legal References:** Reg 4(1)–(4), Reg 5(3), Reg 6(1) & 6(3), Schedule-II (items 4–8).
- **Plain-Language Explanation:** Pre-packed surplus food must retain its complete, unaltered original manufacturer label (product name, manufacturer, ingredients, original expiry/best-before/use-by date) and must not be donated or distributed past expiry.
- **Required Evidence:** `expiry_date >= current date`, `safe_consumption_deadline > now()`, donor confirmation that original packaging/label is intact and unmasked (`safety_evidence` photo when scanning is configured).
- **Actors & Automation:** Donor provides label evidence; DB enforces expiry date; Platform Reviewer verifies intact labeling.
- **Missing/Contradictory Evidence:** Remains in `human_review`; masked/defaced labels or expired items must be rejected.

### Draft 3 — `FSSAI-2019-DAIRY-PERISHABLE` (Version `1.0`)
- **Jurisdiction:** `IN` | **Food Category:** `Dairy`
- **Source Revision:** `Gazette F. No. REG/11/27/Surplus Food/FSSAI-2017 (2019)`
- **Legal References:** Reg 4(1)–(4), Reg 5(2)–(3), Schedule-I (temperature-controlled storage/transport where applicable to perishable dairy), Schedule-II (item 9 handover temperature).
- **Plain-Language Explanation:** Perishable dairy items require verified cold-chain/refrigerated storage and transport suitability, documented handover condition/temperature observation, and sufficient remaining shelf life for safe distribution.
- **Required Evidence:** `storage_condition = 'refrigerated'` (or documented cold-chain evidence), `expiry_date`, `safe_consumption_deadline`, handover temperature observation in `evidence` JSONB, and SFDO refrigerated transport/storage capability.
- **Actors & Automation:** Donor & SFDO provide storage/transport evidence; Platform Reviewer assesses adequacy (human judgment; no invented numeric threshold).
- **Missing/Contradictory Evidence:** Fails closed in `human_review`; `'improper'` storage or `'unsafe'`/`'spoiled'` condition cannot pass.

### Draft 4 — `FSSAI-2019-VEG-NONVEG-SEGREGATION` (Version `1.0`)
- **Jurisdiction:** `IN` | **Food Category:** `Vegetarian` / `Non-Vegetarian` (separate category drafts `FSSAI-2019-VEG` and `FSSAI-2019-NONVEG` when authored)
- **Source Revision:** `Gazette F. No. REG/11/27/Surplus Food/FSSAI-2017 (2019)`
- **Legal References:** Reg 4(3), Reg 6(2), Schedule-I (segregation of surplus food and disposal containers).
- **Plain-Language Explanation:** Vegetarian and non-vegetarian surplus foods must be clearly declared, physically segregated during storage and handover, and kept separate from any unfit food marked "Food for Disposal".
- **Required Evidence:** Explicit category (`Vegetarian` or `Non-Vegetarian`), `storage_condition`, segregation confirmation in `evidence` JSONB.
- **Actors & Automation:** Donor declares & segregates; Platform Reviewer verifies consistency.
- **Missing/Contradictory Evidence:** Remains in `human_review`.

### Draft 5 — `FSSAI-2019-BAKERY-SNACKS` (Version `1.0`)
- **Jurisdiction:** `IN` | **Food Category:** `Bakery` / `Snacks` (separate category drafts `FSSAI-2019-BAKERY` and `FSSAI-2019-SNACKS` when authored)
- **Source Revision:** `Gazette F. No. REG/11/27/Surplus Food/FSSAI-2017 (2019)`
- **Legal References:** Reg 4(1)–(4), Reg 6(1)–(2), Schedule-I (clean ambient/protected handling).
- **Plain-Language Explanation:** Bakery and snack items must be free from spoilage/contamination, protected from contamination during ambient or refrigerated holding, and properly labeled (original label if pre-packed; prep/consumption details if freshly prepared).
- **Required Evidence:** `food_condition`, `storage_condition`, `preparation_date`, `expiry_date`, `safe_consumption_deadline`, packaging/label evidence.
- **Actors & Automation:** Donor submits; Platform Reviewer assesses.

### Draft 6 — `FSSAI-2019-PRODUCE` (Version `1.0`)
- **Jurisdiction:** `IN` | **Food Category:** `Fruits` / `Vegetables` (separate category drafts `FSSAI-2019-FRUITS` and `FSSAI-2019-VEGETABLES` when authored)
- **Source Revision:** `Gazette F. No. REG/11/27/Surplus Food/FSSAI-2017 (2019)`
- **Legal References:** Reg 4(1)–(4), Schedule-I (sorting/segregation of unfit produce).
- **Plain-Language Explanation:** Fresh fruits and vegetables must be sorted to exclude spoiled/rotten items ("Food for Disposal"), stored cleanly, and handed over with adequate remaining shelf life.
- **Required Evidence:** `food_condition`, `storage_condition`, `safe_consumption_deadline`, sorting/condition declaration.
- **Actors & Automation:** Donor sorts & declares; Platform Reviewer assesses.

---

## 3. Unresolved Legal Interpretation Questions (Requiring Human / Legal Review)

1. **SFDO FSSAI Registration vs. Licensing Thresholds (Reg 5(1)):** Whether small volunteer-run SFDOs in a given state require FSSAI Basic Registration vs. State License under the 2011 Regulations before `recipient` capability approval.
2. **Schedule-I Refrigeration Scope:** Which specific non-dairy/cooked items require refrigerated vs. hot-held vs. ambient clean transport for short-distance local redistribution.
3. **Schedule-II Handover Temperature & Batch Numbers:** Whether a numeric handover temperature (`handover_temperature_c`) and `batch_lot_number` should be added as formal columns on `donations`/`tracking_records` in a future schema migration, or remain structured fields in `food_safety_assessments.evidence`.
4. **Confirmed In-Transit Recall Disposition:** Operational procedure for disposing of or halting already-`confirmed` allocations when an admin triggers `safety_recall`.
