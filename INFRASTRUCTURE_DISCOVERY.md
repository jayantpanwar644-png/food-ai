# Infrastructure Discovery

## Executive finding

The accessible project is a frontend-only Vite/React Git repository. It contains local development connection conventions but no backend process or configured database, identity provider, storage bucket, email provider, production deployment, monitoring or backup setup. This is repository-scoped. External infrastructure is **unknown**, not absent: this session has no cloud, database, Git hosting, email, deployment or account-inspection connector, and no production credentials were queried or printed.

## Discovery scope and safety

- Working directory and Git root: `C:\Users\Deepak Panchal\Documents\food-ai`.
- Inspected visible project file inventory, frontend package/config/service/type/context/page/map files, safe environment-variable names, Git branch/status/history, and available tools.
- `.env.example` was checked for names only. No `.env` file is present in project root. No private environment value was queried. Do not place server secrets in `VITE_*` because Vite variables are browser-bundled.
- Git remote alias `origin` exists; remote URL was intentionally not read to avoid accidentally exposing credentials or private repository location.
- Current branch `main`; two visible commits dated 2026-12-27. First adds frontend; second changes landing components and dist. No backend history is visible locally.
- `git diff -- src` is empty. The five previous planning documents are untracked. No frontend or infrastructure was changed in this discovery.

## Existing application architecture

| Area | Verified evidence | Meaning |
|---|---|---|
| Frontend | `package.json`: React 18, TypeScript, Vite; React Router, Axios, Leaflet/react-leaflet, Recharts, Framer Motion. Scripts: `dev`, `build`, `preview`; no test script. | SPA only. No server runtime can be inferred as installed or operational. |
| API | `src/services/api.ts`; `VITE_API_BASE_URL` default `/api`; `.env.example` key only. | Client contracts exist; no API server here. |
| Local proxy | `vite.config.ts` forwards `/api` and `/uploads` to `127.0.0.1:8000`. | Development expectation only, not production topology. |
| Database | No DB driver, URL or migration config. Types imply entities/IDs only. | No configured DB is evidenced. Existing provider must be checked with owner. |
| Authentication | Client context calls auth endpoints; token stored in localStorage. | No identity SDK/config in source; external provider may exist elsewhere. |
| Images | Local previews, then multipart `files`; type includes `storage_provider` and `file_url`. | No storage SDK/provider/config. Persistent storage and access policy needed, via existing service if available. Browser `<img>` does not carry Axios bearer header. |
| Email | Forgot-password API call only; no email SDK/provider config. Contact does not submit. | Safe reset requires a delivery service; external sender/provider unknown. Contact alert optional after product decision. |
| Notifications | In-app list/read API; polling every 15 seconds. No push client. | Backend state/event producers needed; no WS/SSE required today. |
| Maps/geocoding | Leaflet requests standard OSM tiles; search directly calls public Nominatim. | Browser external integration. Verify current use policy/traffic before production. Nominatim policy has max 1 request/second per application and requires identifying Referer/User-Agent. Standard tile service is best-effort with no SLA. |
| Hosting/deploy | No Docker, compose, CI, IaC, Procfile, backend server or deployment manifest. | Hosting, region, TLS, scale, backup and owner are unknown. |
| Observability/security operations | No backend logger, metrics, alerts, secret manager or backup config. | Must be provided by existing platform or added in deployment design. |
| Git | Local branch `main`, remote alias `origin`, two visible commits. URL not inspected. | Host, CI permissions, protected-branch rules and PR gates unverified. |

## Environment variable names only

Only `VITE_API_BASE_URL` is found. No production values are recorded. No server secret variable names are inferable because there is no backend config. Never use `VITE_*` for secret material.

## Available vs unconfigured here vs unverified externally

| Component | Available locally | Not configured in this repository | External status |
|---|---|---|---|
| React frontend/REST client | Yes | N/A | Verified source. |
| API backend | Client paths and proxy only | Server/runtime | Deployment unknown. |
| Database | No driver/config | DB server/migrations | Provider unknown. |
| Authentication | Client flows only | Server auth/provider configuration | Identity service unknown. |
| Image storage | Preview/upload API call | Persistent provider/policy | Object storage unknown. |
| Email | Reset endpoint expectation | Sender/provider configuration | Email service unknown. |
| Notifications | Client list/read/poll | Persistence/event producers | Service unknown. |
| Maps/geocoding | Direct OSM tile/Nominatim requests | Organization provider/proxy | Account/volume/policy verification required. |
| Deployment/operations | Vite development proxy/build | Backend host, TLS, secrets, monitoring, backups | Platform unknown. |

## Components genuinely needed, subject to reuse

1. A server implementing the service routes in `API_CONTRACT.md`; localhost port 8000 is only a development convention.
2. Durable persistence for users/roles, profiles, donations, requirements, requests, tracking/history, matches, notifications. Relational behavior and atomic allocation are demonstrated; database vendor remains owner-confirmed.
3. Server authentication, authorization, password hashes, token/session policy and safe reset. Frontend reset UX must change for a secure non-disclosing email reset flow.
4. Persistent media storage, byte-level validation, access model and orphan cleanup. Provider decision depends on existing service inventory.
5. Safe email delivery for reset; durable async delivery for email/outbox only if needed. No queue technology is justified yet.
6. Food safety and match logic after product rules; neither exists in frontend source.
7. Contact persistence only if approved; current handler is simulated and needs frontend integration.
8. Production deploy, monitoring, backup/restore and secrets only after platform owner confirms current services and standards.

## Technology and reuse position

- **FastAPI/Python:** compatible with typed JSON, `detail` error parsing and port-8000 local convention. Not evidence of current server standard; confirm owner/team before selection.
- **Pydantic:** good request/response validation if Python/FastAPI is chosen; keep models separate from persistence and specify null/omitted fields.
- **PostgreSQL:** a strong default for relational integrity and transactional allocation only if no suitable existing DB is available.
- **SQLAlchemy/Alembic:** reasonable together under Python; migrations require review and operational ownership. Reuse existing ORM/migration standard if present.
- **Geospatial:** radius/distance matching is demonstrated. Haversine is explicitly named in `DonateFoodPage.tsx`; PostGIS is optional, not automatically required. At low volume use bounded candidates and Haversine; evaluate PostGIS when query volume/SLO warrants spatial indexes. PostGIS `ST_DWithin` can exploit a spatial index for radius filtering.
- **Background work:** no specific queue. Reset email and retryable notifications/cleanup require durable delivery; reuse existing job system or transactional outbox + existing worker.
- **Realtime:** not justified by current UI, which polls every 15 seconds and has no event-stream client.

## Evidence and limitations

Local: `package.json`, `.env.example`, `vite.config.ts`, `src/services/api.ts`, `src/context/AuthContext.tsx`, `src/types/index.ts`, `src/App.tsx`, relevant `src/pages/*`, `src/components/maps/*`, `src/lib/utils.ts`, Git status/log. No cloud account, production DB, email service, storage provider or deploy console was accessible. Current external policy references: [Nominatim Usage Policy](https://operations.osmfoundation.org/policies/nominatim/), [OSM Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/), [PostGIS radius filtering](https://postgis.net/documentation/tips/st-dwithin/).
