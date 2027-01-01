# FoodBridge AI — Stage 10C: FSSAI Governance Readiness

**Primary Legal Source:** *Food Safety and Standards (Recovery and Distribution of Surplus Food) Regulations, 2019* — Gazette Notification `F. No. REG/11/27/Surplus Food/FSSAI-2017` (`https://www.fssai.gov.in/upload/uploadfiles/files/Gazette_Notification_Surplus_Food_06_08_2019.pdf`).  
**Catalog Reference:** [STAGE_9F_FSSAI_RULE_MAPPING_AND_DRAFT_CATALOG.md](file:///C:/Users/Deepak%20Panchal/Documents/food-ai/STAGE_9F_FSSAI_RULE_MAPPING_AND_DRAFT_CATALOG.md).  
**Status:** All rules remain **uninserted drafts**. Zero rules inserted or activated.

> **Disclaimer:** Platform administrator activation enables technical workflow gating only; it does **not** constitute legal certification or FSSAI compliance.

---

## 1. Separation of Responsibilities (Verified)
- **Donor (FBO):** Reg 4(1)–(4), Reg 6(1)–(3), Schedule-I handling/segregation, Schedule-II #1, #3–#9. Enforced via `donor` capability verification (`organization_verifications`) + `donations` + `food_safety_assessments`.
- **SFDO (NGO):** Reg 5(1)–(3), Schedule-I transport/storage/reheating/hygiene, Schedule-II #2, #10–#12. Enforced via `recipient` capability verification + `food_requirements` + `allocation_eligibility_reviews` + `tracking_records`.
- **Platform Reviewer:** Independent `food_safety_assessments` review against active `food_safety_rules` (`confirmed_hazard` cannot be waived).

## 2. Rule-by-Rule Pre-Activation Validation Checklist

| Rule Code | Category | Gazette Scope | Requires Legal / Food-Safety Expert Review Before Activation? |
| :--- | :--- | :--- | :--- |
| `FSSAI-2019-COOKED-MEALS` | `Cooked Meals` | Reg 4, Reg 6(2), Schedule-I, Schedule-II #1–9 | **Yes** — confirm veg/non-veg declaration evidence for `Cooked Meals` and local holding-time expectations. |
| `FSSAI-2019-PACKAGED-FOOD` | `Packaged Food` | Reg 4, Reg 5(3), Reg 6(1) & 6(3), Schedule-II #4–8 | **Yes** — confirm photo/attestation requirements for intact, unmasked original manufacturer labels. |
| `FSSAI-2019-DAIRY-PERISHABLE` | `Dairy` | Reg 4, Reg 5(2)–(3), Schedule-I, Schedule-II #9 | **Yes (High Priority)** — confirm cold-chain/refrigerated transport & handover temperature evidence (no numeric thresholds invented). |
| `FSSAI-2019-VEG` / `NONVEG` | `Vegetarian` / `Non-Vegetarian` | Reg 4(3), Reg 6(2), Schedule-I segregation | **Yes** — confirm physical segregation attestation & "Food for Disposal" handling. |
| `FSSAI-2019-BAKERY` / `SNACKS` | `Bakery` / `Snacks` | Reg 4, Reg 6(1)–(2), Schedule-I | **Yes** — distinguish pre-packed vs. freshly prepared labeling obligations. |
| `FSSAI-2019-FRUITS` / `VEGETABLES` | `Fruits` / `Vegetables` | Reg 4, Schedule-I sorting/segregation | **Yes** — confirm sorting/spoilage exclusion criteria. |
