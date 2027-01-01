# PHASE 0.7 FINAL RECOMMENDATION

**Status: Proposed recommendation only. Architecture freeze is not approved.** The owner has not approved costs, service accounts, data location, recovery targets or business rules. No infrastructure was provisioned.

## Recommendation

Use **Option B as the preferred architecture for the first low-to-moderate traffic production release**, subject to explicit approval of its geography, recovery and support limitations:

- **API and worker:** FastAPI containers on Render, with API and background worker as separate services.
- **Database:** Supabase Pro PostgreSQL with PostGIS. Keep domain data, role/ownership checks and transactions in the API/database contract; use standard PostgreSQL/PostGIS features and SQLAlchemy/Alembic for portability.
- **Identity:** Supabase Auth; API validates signed JWTs and maps the external subject to an internal user, role and organization. The API can preserve the frontend’s auth facade where possible. Do not place a Supabase service-role secret in the browser.
- **Files:** private Supabase Storage; API-authorized upload/read paths and short-lived signed URLs. Enforce server-side file validation and access checks.
- **Async work:** PostgreSQL transactional outbox consumed by a Render worker with retries and idempotency. Do not add SQS/Redis until measured load, backlog or recovery requirements justify it.
- **Email:** Resend for transactional reset/verification and only approved notification events, subject to sender-domain, privacy and delivery review.
- **Monitoring:** Render and Supabase operational logs/metrics/alerts initially. Add an error tracker only if operationally needed; redact personal data and tokens.
- **Recovery:** Supabase Pro daily database backups with seven-day retention, plus approved encrypted off-provider logical exports and recurring restore tests. Add PITR if the approved RPO requires it. Back up/recover file objects separately from database metadata.

This removes ALB, VPC/NAT, ECS, Cognito, S3, SQS, SES and CloudWatch as separately operated services while retaining the existing planned FastAPI and PostgreSQL/PostGIS stack. It has a lower operational burden and a lower expected starting cost. Supabase’s pricing page currently lists Pro at $25/month, with 7-day daily backups, 100GB file storage, 250GB each of cached/uncached egress, and additional usage charges; Render lists small paid web services from $7/month; Resend currently lists a 3,000-email free tier and a $20 Pro plan. These are public list prices, not a quote or entitlement. [Supabase pricing](https://supabase.com/pricing) · [Render hosting/pricing](https://render.com/hosting/web-apps) · [Resend pricing](https://resend.com/pricing)

## Why Option B is preferable for the current project

1. **Reliability without excessive service count:** managed PostgreSQL, provider-managed identity and object storage reduce patching and account-policy work. The application still needs outbox retries, health checks, monitoring and proven restores.
2. **Security:** credentials remain with a managed identity service; private storage and short-lived signed URLs are supported. API JWT verification, business authorization, server-side validation, RLS policy review and secret handling remain mandatory.
3. **Lower operational complexity:** a small team operates three service vendors rather than a broad AWS footprint with networking, load balancer, task roles, queue, IAM policies and multiple monitoring/backup controls.
4. **Affordable starting point:** approximate baseline is $39/month ($25 Supabase Pro + one $7 API service + one $7 worker), before plan/compute additions, taxes, domain, monitoring, usage overages and email upgrades. A reasonable low-traffic production envelope is $40–$120/month pending an actual usage estimate. Cost assumptions are detailed in PHASE_0_7_COST_ANALYSIS.md.
5. **Future migration:** API containers and standard PostgreSQL/PostGIS preserve a path to ECS/RDS. Supabase Auth and Storage create moderate-to-high migration work, but keeping them behind API abstractions and maintaining internal identity/media records reduces coupling.

## Conditions that would change the recommendation

Choose **Option A (AWS)** instead if any of the following become mandatory:

- API and all personal/organization data must remain in India, and the selected Render region cannot meet that requirement. Render’s current published regions include Singapore but not India; Supabase lists Mumbai and Singapore. A split Mumbai/Singapore deployment introduces cross-region traffic and latency. [Render regions](https://render.com/docs/regions) · [Supabase regions](https://supabase.com/docs/guides/platform/regions)
- A signed contractual uptime/support commitment, higher availability topology, private DB networking or RPO/RTO cannot be met by the selected Option B plans.
- The organization already has AWS operations expertise and governance that lowers AWS complexity enough to outweigh the service count and cost.
- A threat/privacy review requires AWS-native IAM/VPC/key controls or customer-managed network boundaries unavailable in B.

Option A provides more control and configurable HA/DR, but it is not automatically more reliable: it requires correct configuration, funded Multi-AZ/replicas, monitoring, incident response and restore exercises. A low-cost single-AZ AWS setup is not inherently more reliable than a properly operated managed platform.

## Final unresolved decisions

### Product owner

- Account vs organization activation and verification; whether pending users can transact.
- Food safety fields, cutoffs, eligibility and rejection/draft behavior.
- Match eligibility, ranking/scoring, tie-breaks and manual override.
- Exclusive vs partial allocation; reservation expiry and quantity rules.
- Donor-originated offer response workflow.
- Cancellation actors and transitions.
- Tracking stages, actor matrix, lifecycle unit and proof requirements.
- Exact/coarse address, phone and coordinate visibility.
- Notification events/channels/retention; contact persistence and retention.
- Image visibility, accepted formats, retention and deletion.
- Data deletion/anonymization and audit retention.
- Dashboard formulas and reporting timezone.
- Required API contract changes and frontend work.

### Infrastructure/security owners

- Whether Singapore or Mumbai is acceptable; data-residency and privacy requirements.
- Organization-owned account ownership, billing contact, MFA, provider administrator and operational owners.
- Monthly budget, traffic assumptions, domain ownership and support expectations.
- Numeric RPO/RTO, backup retention, independent export target and restore-test owner.
- Whether the proposed plans’ availability/support terms are acceptable for real food-transfer workflows.
- Email sender domain, privacy/DPA review and transactional email volumes.
- Location/maps provider, usage estimates, attribution and precise-coordinate disclosure policy.

## Next steps

1. Owner selects Option A or B provisionally and approves region/data-location constraints.
2. Infrastructure and product owners complete the open decisions above, plus signed RPO/RTO and monthly cost ceiling.
3. Produce a dated provider calculator estimate from approved traffic, image, email and availability assumptions; confirm any plan SLA and support terms directly with providers.
4. Security owner approves identity/session/reset, file access, data retention, logging and restore design; frontend/API owner accepts required client changes.
5. Update the existing architecture, database proposal and implementation roadmap as a reviewed delta. Only then decide whether to freeze the architecture.

**Current decision:** Option B is recommended conditionally; owner approval is still required. Do not begin backend implementation or declare architecture freeze approved from this document alone.
