# PHASE 0.7 COST ANALYSIS

**Pricing snapshot:** public provider pricing pages checked 2026-12-27. USD, before tax, domain, professional support, implementation labor and provider credits. This is a planning model, not a quote. Actual regional pricing, service tiers and terms must be rechecked at purchase.

## Public price anchors

- **Supabase:** Pro starts at $25/month; includes first project, 8GB database disk, 100GB file storage, 250GB uncached and 250GB cached egress, daily backups retained seven days, and 7-day logs. Additional project starts at $10/month; extra DB disk is $0.125/GB; over-quota storage $0.0213/GB-month; egress overage $0.09/GB uncached and $0.03/GB cached. Compute sizing may add cost; PITR is an add-on. Free includes 500MB DB, 1GB storage, 5GB of each egress class and can pause after one week inactivity. Free is for development/demo, not durable production.
- **Render:** published web service 0.5 CPU/512MB starts at $7/month. Free web services sleep after 15 minutes idle; free Postgres expires after 30 days. Paid Render Postgres starts at published plan prices and includes PITR on paid tiers; this option comparison uses Supabase DB instead. Render region choice includes Singapore but not India.
- **Resend:** free tier lists 3,000 emails/month with 100/day; Pro lists $20/month for 50,000 emails. Confirm current transactional terms, support and data processing before use.
- **AWS:** Fargate is metered by requested CPU/memory/runtime; RDS by instance, storage, backup, transfer and HA selection; S3 includes storage, requests, retrieval, management and egress components; SQS has a published 1 million request/month free tier. Free-tier access is conditional/temporary for some services and credits do not substitute for production controls.

Sources: [Supabase pricing](https://supabase.com/pricing), [Supabase egress](https://supabase.com/docs/guides/platform/manage-your-usage/egress), [Supabase storage pricing](https://supabase.com/docs/guides/storage/pricing), [Render pricing](https://render.com/pricing), [Render app hosting FAQ](https://render.com/hosting/web-apps), [Render DB recovery](https://render.com/docs/postgresql-backups), [Resend pricing](https://resend.com/pricing), [AWS RDS](https://aws.amazon.com/rds/postgresql/pricing/), [AWS Fargate](https://aws.amazon.com/fargate/pricing/), [AWS S3](https://aws.amazon.com/s3/pricing/), [AWS SES](https://aws.amazon.com/ses/pricing/), [AWS SQS](https://aws.amazon.com/sqs/pricing/).

## Scenario assumptions

- **Development/testing:** 1 developer, low requests, synthetic data, no 24/7 uptime. Local services are preferred; hosted free tiers only for throwaway/non-sensitive experiments.
- **Hackathon demo:** intermittent use, small cohort, 1–3 days, no sensitive or real operational data. A paused/sleeping service may be acceptable only if warm-up and data-loss behavior are demonstrated.
- **Initial production:** one region, modest daily users, a few thousand images, limited transactional email, API and worker each one small paid instance, one managed PostgreSQL project, private storage, daily backups, no HA/replica, no high-volume egress. If real food handoffs rely on availability, owner must decide whether single-instance availability is acceptable.
- **Growing production:** roughly 10–50k monthly active users, larger API/database tiers, multiple API tasks, one or more workers, tens of GB object storage, 1–3TB combined egress, 50–250k email/month, operational logs retained 30 days, stronger recovery. These are sizing examples, not forecasts.

## Monthly scenario ranges

| Stage | Option A: AWS full | Option B: Render + Supabase + Resend | Main caveat |
|---|---:|---:|---|
| Development/testing | $0–$80 | $0–$35 | Local is near zero. Supabase/Render free can pause/expire; AWS free credits/eligibility vary and paid networking can outlive stopped compute. Persistent shared staging costs more. |
| Hackathon demo | $25–$120 | $0–$45 | B can use free allowances for a disposable demo or about $39/month for always-on small API + worker with Supabase Pro and free Resend. A still incurs load balancer/database/network components if deployed realistically. |
| Initial production, low traffic | **$100–$300** | **$40–$120** | A range assumes small ECS API/worker, ALB/networking, single-AZ RDS, baseline logs/backups and low S3/SES/SQS. B floor is about $25 Supabase Pro + $7 API + $7 worker = about $39 before any plan compute add-on, domain, egress/storage overage, email paid tier or monitoring. |
| Growing production | **$300–$1,500+** | **$100–$600+** | A rises with Multi-AZ RDS, multiple tasks, NAT/transfer, backups, logs and S3 egress. B rises with compute, DB size, egress, storage, extra projects, workers, paid email and PITR. A materially higher scale or uptime target needs a fresh capacity model. |

Ranges represent sensible scenario envelopes, not fixed provider quotes. For AWS, region and topology must be entered into Pricing Calculator. For B, Render’s service count and plan, Supabase compute add-ons/egress/PITR, and Resend paid tier must be checked in actual dashboards/pricing before approval.

### Example initial B baseline arithmetic

- Supabase Pro base: **$25**.
- Render small paid API service: **$7** published minimum; use more RAM/CPU if benchmarks require.
- Render small paid worker: **$7** planning minimum; can defer a separate worker only if durable outbox processing is still guaranteed and failure isolation is accepted.
- Resend: **$0** if within free tier and verified use is eligible; otherwise **$20** current listed Pro tier.
- Baseline: about **$39/month** before domain, any Supabase compute add-on, spend overages, logs/errors, paid plan requirements or taxes. This is not an SLA-backed production quote.

## AWS cost drivers and unexpected growth

1. ALB hourly and LCU charges plus cross-zone and data transfer; network/NAT gateway hourly and per-GB fees can be larger than small API compute.
2. RDS Multi-AZ can approximately add another DB instance’s compute cost; provisioned disk, snapshots beyond included backup allowance, PITR retention, I/O and cross-region copies add charges.
3. Fargate always-on task count, CPU/memory, worker retries and autoscaling can raise spend. Deploy overlap during releases can temporarily run extra tasks.
4. S3 image delivery egress and request volume; object versions, failed uploads, logging, transformation and replication add costs.
5. CloudWatch log ingestion/retention, metrics, alarms, trace sampling and data transfer; noisy application logs magnify cost and privacy risk.
6. SES plan/volume, attachments, dedicated IP/reputation features; Cognito MAU tier/advanced security/SMS; SQS requests are usually small but worker compute is separate.
7. Regional differences, taxes, support plan, currency conversion, and prices for AWS resources unavailable in the selected region.

## B cost drivers and unexpected growth

1. Supabase compute add-ons and database disk above included quota; additional projects cost extra. Pro’s stated backup retention is seven days; PITR is an add-on. Stronger support may require a plan change.
2. Uncached/cached egress overage (250GB each included on Pro per published page), storage above 100GB, image transformations and excessive public image distribution.
3. Render’s API and worker are separately billed; scaling instances, bandwidth, build minutes, workspace plan/seat needs and previews add cost. Free service sleep is unsuitable for reliable production.
4. Resend messages above 3k free allowance (paid package and overage), domain usage limits, support or enterprise requirements.
5. Provider-region mismatch can add latency and data transfer; Render currently lists Singapore, while Supabase has Mumbai and Singapore. Cross-region API-to-DB is a material technical and cost risk.
6. Sentry/other monitoring plan, long retention or high event volume. Start with existing platform logs/alerts and sample/redact data.

## Backup and recovery cost treatment

- Supabase Pro’s daily backup/7-day retention is included on the current pricing page. PITR is an add-on. Independent logical exports, extra retention and object recovery/versioning may incur storage/compute costs. Verify whether a chosen export covers Storage objects; database metadata backup is not object-byte backup.
- AWS RDS backup storage, manual snapshots and longer retention are separate cost components; RDS free-tier’s 20GB backup allowance is limited and temporary. S3 backup/versioning/replication has separate storage and retrieval/transfer charges.
- Render paid PostgreSQL (if selected instead of Supabase) offers PITR according to workspace tier; free plan does not create logical backups. It is not included in B baseline.
- Restore drills and staff time are costs too. Set numeric RPO/RTO and test before pricing is accepted.

## Migration cost and lock-in

| Move | Expected effort | Why |
|---|---|---|
| B Render → ECS/Fargate | Low-to-medium | Container and FastAPI are portable; replace deploy/secret/log/network integrations and configure VPC/ALB. |
| B Supabase Postgres → RDS | Medium | Standard PostgreSQL/PostGIS export/import is portable; validate extension availability, roles, large objects, RLS/policies, backups, DNS/cutover and downtime. |
| B Supabase Auth → Cognito or app-managed | Medium-to-high | Map auth user IDs to internal users and JWT claims; password hash portability is not guaranteed, so expect forced reset/reverification or a transitional login plan. |
| B Supabase Storage → S3 | Medium | Copy objects and metadata, replace signed URL semantics and verify access/retention; avoid public URL assumptions. |
| A AWS → another cloud | Medium-to-high | PostgreSQL/S3-compatible patterns and containers help, but IAM, Cognito, queues, logs and email integrations need replacements. |

## Conclusion

B materially lowers the floor for a real always-on pilot while preserving standard FastAPI and PostgreSQL/PostGIS. It does not remove production costs or security work. If a strict India data-locality requirement or contractual HA/SLA is set, its current Render region limitation or plan terms may disqualify it; Option A then has a stronger fit at higher cost. Final amounts require owner-approved traffic and recovery assumptions.
