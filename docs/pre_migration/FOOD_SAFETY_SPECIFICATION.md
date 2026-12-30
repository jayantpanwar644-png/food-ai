# Food safety specification

## Approved safety behavior

- Confirmed unsafe or expired food is rejected.
- Missing, uncertain, or contradictory safety evidence goes to human review.
- Only a `passed` safety assessment may enter automatic allocation.
- A reviewer cannot waive a confirmed genuine safety hazard.
- Persist the applied rule version, evidence, outcome, reasons, assessor and timestamps.
- Preserve previous assessments. Reassessment appends a new record linked to prior evidence; it does not rewrite history.

These are product decisions. No numeric temperature, hold-time, travel-time, expiry buffer, score or other threshold is supplied or invented by this specification.

## Authoritative source register to validate

The product appears India-oriented, but the supported operating jurisdiction is not formally fixed. The following are authoritative starting points for a food-safety specialist/legal reviewer, not a complete rule engine:

1. **Food Safety and Standards (Recovery and Distribution of Surplus Food) Regulations, 2019**, issued by FSSAI, for donor and surplus-food distribution responsibilities. [Official FSSAI Gazette PDF](https://www.fssai.gov.in/docs/food-law/regulations/Gazette_Notification_Surplus_Food_06_08_2019.pdf)
2. **Food Safety and Standards (Licensing and Registration of Food Businesses) Regulations, 2011**, including current amendments and applicable Schedule 4 sections for the relevant business activity. Use the current FSSAI [licensing/registration amendments index](https://fssai.gov.in/food-law/regulations/amendments/licensing-registration) and [official registration guidance](https://fssai.gov.in/business/registration).
3. Current FSSAI sector guidance/inspection requirements for catering, storage and transport, selected for the actual food and business category. FSSAI describes Schedule 4 hygiene requirements as sector-specific; the relevant part must be selected rather than applying one generic rule to every food.
4. Other applicable Indian/state/local requirements and any contractually required food-safety standards. Jurisdiction and legal applicability need confirmation before rules are activated.

FSSAI materials contain operational limits for particular food-handling contexts. Those values must not be copied into a universal donation deadline or database constraint without a qualified mapping to food category, preparation, packaging, cooling/hot-holding, pickup, transport and receiving conditions. Rule source links and revisions should be recorded in `food_safety_rules`.

## Assessment model

`food_safety_rules` stores immutable rule versions and authoritative source references. `food_safety_assessments` stores each assessment, including:

- donation and exact rule version;
- outcome: `passed`, `rejected`, or `human_review`;
- assessment method: automated or human;
- structured evidence references and relevant observed facts;
- controlled reason codes plus safe explanation;
- assessor identity for human decisions (null/system identity for automated decisions);
- assessment time and reassessment lineage.

The detailed evidence schema is not yet approved. Candidate evidence domains include food category and ingredients/allergens, preparation and donor-provided holding facts, packaging/condition, expiry/label facts, storage conditions, transfer/transport requirements and provenance. These are domains to validate, not a claim that the current UI collects them. Media evidence is private and referenced by ID; do not embed file bytes or signed URLs in JSON evidence.

Assessment results are append-only. A confirmed hazard creates `rejected`; a reviewer must not convert that same evidence into `passed`. New evidence or corrected facts require a new assessment against a versioned rule and preserve the earlier result. Reviewer identity, authority, separation-of-duties, appeal/correction process and what evidence is sufficient remain decisions.

## State gates

```text
unassessed / missing evidence  -> human_review (no allocation)
contradictory or uncertain     -> human_review (no allocation)
confirmed unsafe / expired    -> rejected (no allocation)
all approved checks pass      -> passed (may continue to logistics eligibility)
```

`passed` is necessary but not sufficient for allocation. The logistics gate must separately pass geography, safe window, storage, transport and organization restrictions. A later change in facts or rule version invalidates the assessment for automatic use until re-evaluated. The exact staleness policy is unresolved.

## Validation still required before automated rules

- Which food classes and donor/distribution models the system supports.
- Required evidence per class, including allergens and packaging/label facts.
- Which date/time values are donor assertions and which require evidence.
- Applicable regulatory source and revision for each rule, including local jurisdiction.
- Safe-holding and transport criteria by food category and storage condition.
- How route ETA and handling intervals interact with the safe-consumption deadline.
- What makes evidence missing, uncertain, contradictory, stale, or verifiable.
- Human reviewer qualification, authority, conflict handling, escalation and audit requirements.
- Whether an unsafe record is rejected before storage or retained as a non-allocatable audit record.
- How assessments are invalidated after a profile, donation, route, evidence or rule change.

Until these are answered and approved by a qualified food-safety authority, assessment rules remain inactive and automatic allocation is disabled. No “AI safety certification” claim is supported by the current frontend or backend.
