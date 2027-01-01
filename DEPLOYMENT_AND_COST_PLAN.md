# DEPLOYMENT AND COST PLAN

**State:** Planning estimate only. No account, domain, resource, budget or service has been approved or created. Cost is USD/month before tax, support, domain registration and one-time engineering. AWS regional pricing and free-tier/credit eligibility must be checked in the AWS Pricing Calculator for the selected region (likely Mumbai only if owner confirms India data locality and service availability).

## Deployment topology

- **Environments:** separate development, staging and production configuration/accounts or tightly isolated accounts. Production data never copied to developer laptops. Staging uses synthetic data.
- **Frontend:** retain current static React/Vite build; host on an owner-approved static hosting/CDN provider. If AWS is selected, S3/CloudFront or a managed static hosting option; avoid exposing private media bucket. Current Vite environment config should hold only public API origin/provider identifiers.
- **API/worker:** container image in ECR; ECS Fargate API service behind TLS Application Load Balancer. One API task for initial low-volume launch only if its availability limits are accepted; add a second task for production resilience and deploy health checks. Worker task shares application image but runs queue consumer separately.
- **Network:** API/worker in private subnets; DB private, not internet-addressable; ALB public; outbound traffic through controlled egress. NAT gateways have material recurring cost. Evaluate a secure managed egress design but do not expose DB publicly to save cost.
- **Database:** RDS PostgreSQL with PostGIS, encryption, automated backups/PITR, monitoring and connection limits. Runtime and migration credentials separate. Migrations run as reviewed deployment job, not startup side effect.
- **Storage/queue/email:** private S3; SQS standard queue + DLQ; SES verified domain and production sending access. IAM task roles; no long-lived cloud keys in environment files.
- **Operations:** CloudWatch structured logs, alarms, dashboards, deployment rollback, backup restore runbook, incident contacts and cost/budget alerts.

## Cost planning bands

| Cost center | Early low-traffic planning range | Notes |
|---|---:|---|
| API Fargate compute + load balancer/network | $45–$130 | Always-on API task plus ALB, logs and egress; two tasks, NAT, cross-zone/data transfer can raise it. Region and CPU/memory matter. |
| Managed PostgreSQL/PostGIS | $25–$100 | Single-AZ small instance/storage/backups; production HA/Multi-AZ and PITR increase significantly. A provider’s low introductory tier may not meet recovery/availability needs. |
| S3 media | $1–$25 | Depends mainly on image count/size, requests, egress, versioning and retention; internet data transfer may dominate storage. |
| SQS + worker | $0–$35 | Queue request volume may fall within current free allowance; worker compute is separate. Keep jobs small and retries bounded. |
| SES | $1–$20 | Depends on email volume, message size and new current pricing plan. DNS is additional if domain/DNS provider costs apply. |
| Logs, alarms, secrets, KMS, backups and transfer | $10–$70 | Data ingestion/retention, alarms, snapshots, keys, NAT and exports are variable; avoid verbose PII logging. |
| Static frontend/CDN/domain | $0–$30 | Existing frontend is static; estimate assumes low traffic and excludes domain purchase. |
| **Indicative total** | **$80–$410/month** | Planning envelope only. A likely small, single-region, non-HA initial configuration may land around **$120–$250/month**. Production Multi-AZ DB, multiple tasks, cross-AZ/NAT and heavier logs/media can exceed this. Not a commitment or quote. |

The wide band reflects unknown traffic, region, HA/RPO/RTO, database size, egress and image retention. AWS charges Fargate by requested CPU/memory/time and RDS by instance/storage/backup; S3 has storage, requests, retrieval and transfer components; SES is usage-based. Current official pricing pages: [Fargate](https://aws.amazon.com/fargate/pricing/), [RDS PostgreSQL](https://aws.amazon.com/rds/postgresql/pricing/), [S3](https://aws.amazon.com/s3/pricing/), [SES](https://aws.amazon.com/ses/pricing/), [SQS](https://aws.amazon.com/sqs/pricing/). SQS currently advertises one million monthly requests in its free tier; Cognito’s current pricing and eligibility are tier-specific and must be checked rather than assumed free. [SQS](https://aws.amazon.com/sqs/pricing/) · [Cognito](https://aws.amazon.com/cognito/pricing/).

Do not budget with a free tier as the production baseline. Set AWS Budgets alerts (for example 50/80/100% of owner-approved monthly ceiling), service quotas and anomaly alerts before rollout. Estimate using explicit request volumes and selected region, then get owner sign-off.

## Recovery and availability targets

- Product/infrastructure owners must set numeric **RPO** and **RTO**. Until then, architecture is not release-ready.
- Candidate starter target for owner review only: RPO ≤ 24 hours, RTO ≤ 8 hours for a non-critical pilot; this is a proposal, not an approval or guarantee. A managed PostgreSQL PITR window and snapshot schedule must satisfy the approved target.
- Encrypt backups; restrict restore/snapshot IAM; retain according to approved policy; document deletion/legal hold implications. Keep a second-region copy only if approved recovery objective and privacy/data-residency allow it.
- Conduct restore test before production and on a recurring schedule; verify rows, PostGIS extension, attachments/object references, application connectivity, and documented cutover. Monitor backup job success.
- S3 versioning/replication is not automatically required; choose based on deletion/restore objectives and cost. Queue events are retryable but not a substitute for DB backup.

## Owners and operational responsibilities

| Responsibility | Accountable owner |
|---|---|
| AWS payer, organization, billing, budget, region and service quotas | Infrastructure owner / finance owner |
| IAM, network, secrets, key policies, incident response | Infrastructure/security owner |
| Cognito user pool, email domain verification, abuse controls | Application/security owner; domain owner supplies DNS records |
| DB schema, migrations, query performance and restore validation | Backend/data owner; infrastructure owner manages RDS platform |
| S3 media access/retention, queue and worker alerts | Backend owner plus security/privacy owner |
| SES sender reputation, bounce/complaint handling and support mailbox | Product communications owner plus infrastructure owner |
| Product data lifecycle, verification, food safety and allocation policy | Product owner / designated operations or safety owner |
| Deploy approvals, rollback, monitoring rota | Named engineering/operations owner |

## Service outage and exit plan

- Each external provider requires a data/export and account recovery owner. Keep business data in portable PostgreSQL/S3 formats and document provider-specific export/restore steps.
- Cognito migration requires identity mapping/export strategy; never assume password hashes can migrate. Keep immutable identity-subject mapping and account recovery policy.
- If AWS region/service fails, pause writes safely or use documented recovery; no multi-region active-active design until demand/RTO warrants it.
- If SES fails, outbox retries; in-app persisted notification remains. If SQS fails, outbox accumulates and worker resumes after service recovery. If S3 fails, reject upload completion and retain metadata in recoverable pending state. If map/geocode provider fails, preserve manual entry.
- Establish provider contact/incident escalation and account recovery/MFA before production.

## Required before budget approval

Traffic estimates (active users, API requests, map views/searches, emails, images and egress), region/data residency, availability topology, RPO/RTO, support plan, domain ownership, tax/currency, and monthly ceiling. Use AWS Pricing Calculator and attach a dated estimate to approval; no credential values belong in project documents.
