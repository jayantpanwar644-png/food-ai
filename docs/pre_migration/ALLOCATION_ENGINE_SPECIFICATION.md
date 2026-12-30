# Allocation engine specification

## Purpose and non-negotiable outcomes

The engine evaluates a donation against candidate NGOs, rejects candidates that fail any mandatory gate, records a versioned eligibility snapshot, ranks only the eligible set, and creates allocation-specific tracking in the same transaction as the allocation. NGO reliability ratings are ranking factors only. They cannot make an unsafe, unverified, restricted, geographically unsuitable, or transport-unsafe candidate eligible.

No food-safety thresholds, delivery-radius threshold, travel-time cap, rating weight, rating minimum, or score cutoff is approved here. A missing policy version or missing evidence fails closed: no automatic allocation occurs.

## Required inputs

- Donation row and row version: lifecycle status, allocation mode, original/remaining quantity, category, preparation/expiry/deadline, storage condition and persisted pickup point.
- Latest applicable immutable `food_safety_assessments` row and its `food_safety_rules` version.
- Candidate organization and verification result; active membership is relevant for user-triggered operations.
- Organization service radius plus stored storage/transport capability facts. The proposed fields are `organizations.storage_capabilities` and `organizations.transport_capabilities`; their validation schema and evidence sources remain blockers.
- NGO requirement row when a request/requirement is part of the operation. Request `requirement_id` remains optional.
- PostGIS distance between donation pickup point and candidate destination/organization point.
- Routing ETA, route evidence, expected handling/transfer time, and transport/storage suitability facts required by the approved policy.
- Versioned eligibility and ranking policies. The ranking policy includes the approved reliability rating input and weights/order; none are assigned by this document.

## Deterministic candidate pipeline

Each step creates a stable reason code. A policy revision changes its version and is visible in the result snapshot.

1. **Validate donation state.** Reject missing, deleted, closed, expired, already unavailable, or otherwise non-allocatable donation state according to the approved lifecycle. Re-read and revalidate immediately before commit.
2. **Validate safety.** Read the latest applicable assessment. `rejected` means no allocation. `human_review`, no assessment, stale/unknown rule version, missing evidence, or contradictory evidence means hold for review. Only `passed` may continue to automatic allocation. A reviewer cannot waive a confirmed genuine hazard.
3. **Validate organization state.** Candidate must be an NGO-capable organization under the approved kind model, have the required current verification state, and have no active safety restriction/review that blocks allocation. Unverified or restricted candidates are excluded with explicit reasons.
4. **Validate category compatibility.** Apply an approved, versioned compatibility rule. Do not infer compatibility from free-text similarity alone.
5. **Apply NGO service-area preference.** PostGIS computes geographic distance. The candidate must satisfy the NGO's separate service-radius preference when present. This radius is not a global delivery threshold and does not prove safe delivery.
6. **Evaluate real route/time.** Obtain an ETA/route estimate from an approved routing source. Compare the estimate plus approved handling time with the remaining safe-delivery window. A straight-line PostGIS distance is useful for candidate filtering but cannot stand in for actual route time.
7. **Evaluate food and logistics suitability.** Compare category, remaining safe window, assessed storage requirements, NGO storage capability, transport conditions, and required evidence. Missing temperature/vehicle/route facts that the policy requires do not pass automatically.
8. **Persist all candidate outcomes.** Write one immutable `allocation_eligibility_results` row per candidate in the evaluation run, including policy and safety-assessment versions, distance, ETA when available, evidence snapshot, and reason codes. Ineligible reasons must be explicit; candidate-specific private facts are not exposed to other NGOs.
9. **Rank only eligible candidates.** Apply the approved versioned deterministic policy, with reliability rating only as a ranking input. Safety, verification, restrictions, geographic suitability, and transport suitability remain hard gates. Until weights, tie-breaking and rating input are approved, ranking/automatic selection is disabled.
10. **Select allocation quantity.** For exclusive mode, create no more than one active recipient allocation. For partial mode, quantity must be positive and no greater than currently unallocated quantity. Selection/quantity policy, whether one organization can have several active allocations, and automatic-allocation trigger remain decisions.
11. **Commit allocation, quantity, and tracking atomically.** Create allocation referencing an eligible snapshot, decrement remaining quantity, create exactly one tracking record for the allocation and an initial event. Any failed insert/update rolls back the entire transaction.

## Transaction and concurrency design

External route calls must not run while holding a database transaction or row lock. Use a two-phase evaluation/commit protocol:

1. Read donation and candidate facts with a version and policy versions; compute an evaluation outside the final write transaction. Do not allocate yet.
2. Start a short transaction, lock the donation row (`SELECT … FOR UPDATE`) and lock/revalidate the relevant allocation state. Check the donation version, current status, current safety assessment, policy version, candidate restrictions and remaining quantity again. If any changed since evaluation, discard/recompute the stale result.
3. Insert the final eligibility snapshots. A candidate that was excluded remains recorded as excluded for that run.
4. For each selected candidate, use a conditional quantity update or the locked row to ensure `remaining_quantity >= requested allocation quantity`, then decrement `remaining_quantity` and insert the allocation. Keep a consistency invariant: `remaining_quantity` is unallocated quantity; reserved/active allocations have already been subtracted; release adds quantity back; completion does not add it back.
5. Enforce exclusive mode under the donation lock. A partial unique index over active exclusive allocation snapshots is additional protection once exact active-status values are approved. For partial mode, all writers must take the same donation lock; application-level summed checks without serialization are unsafe.
6. Create the allocation-specific tracking record and initial tracking event in the same transaction. Commit only after every write succeeds.
7. Use an idempotency key/run identity so retries do not create a second allocation or tracking record. Exact idempotency scope and key retention are unresolved.

This design makes row locks/conditional writes—not an aggregate `CHECK`—the cross-row protection against over-allocation. The invariant is `remaining_quantity >= 0` after each committed operation and active allocation quantities cannot exceed the original quantity accounting. Tests must include competing concurrent transactions.

## Routing and missing evidence behavior

- **Routing service unavailable:** record an `ineligible` or `human_review` result with a route-unavailable reason according to the approved policy; do not substitute straight-line distance as proof of on-time safe delivery and do not allocate automatically. Keep the donation pending for retry/manual review; no worker is included initially, so a user/API-triggered retry or documented manual process is needed.
- **No transport evidence:** mark the candidate as not automatically eligible. A reviewer may request/verify more evidence, but cannot override a confirmed hazard or declare unknown facts safe without documented evidence.
- **Insufficient time evidence:** if the safe deadline, route ETA, timezone interpretation, or required handling interval cannot be computed, hold for review; do not guess an ETA or threshold.
- **PostGIS distance available but route unavailable:** retain the spatial distance snapshot for explanation, but the candidate remains non-allocatable when route feasibility is a required gate.
- **Rating service/data unavailable:** continue eligibility checks; omit rating from ranking or hold ranking if the approved policy requires it. Never convert a rating fallback into eligibility.

## API/result expectations

Each result snapshot needs `evaluation_run_id`, donation/candidate organization IDs, eligibility Boolean, explicit reason codes, exact safety assessment and policy versions, distance, ETA when available, storage/transport evidence snapshot, and ranking version/position only when ranking is approved. API projections must not expose another candidate's private data, reporter identity, raw safety evidence, or internal reviewer notes.

The current API has `POST /matches/recalculate` but no allocation-evaluation route or allocation response. A later API contract must decide whether an evaluation is donation-triggered, request-triggered, explicit, or administrator-triggered; define retries and status responses; and expose only scoped snapshots. This is a migration/API blocker for automatic allocation.
