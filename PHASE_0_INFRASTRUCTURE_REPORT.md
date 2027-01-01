# Phase 0 Infrastructure Report

## Assessment scope

Project root verified as `C:\Users\Deepak Panchal\Documents\food-ai`; `src/` exists. This report combines the local read-only inventory with the prior five planning documents and Phase 0 reports. External cloud, DB, mail, storage, identity and deploy accounts were not accessible in this session. The conclusion “not configured here” must not be read as “does not exist.” No secrets or environment values were inspected or printed.

## What exists in the project

| Component | Verified evidence | Status and implication |
|---|---|---|
| Frontend | `package.json`; `src/App.tsx`; `src/pages/`; `src/components/` | React 18 + TypeScript + Vite SPA. React Router for routes, Axios service layer, Leaflet/react-leaflet maps, Recharts dashboards. No frontend test script. |
| API client | `src/services/api.ts`; `src/types/index.ts` | Defines REST requests and response types for auth, donations/images, requirements, matches, requests, tracking, dashboards and notifications. This is a client contract, not a running backend. |
| Local API/media URL | `.env.example` names `VITE_API_BASE_URL`; service defaults to `/api`; `vite.config.ts` proxies `/api` and `/uploads` to `127.0.0.1:8000`. | Local development expectation only. No production host/port known. |
| Environment config | `.env.example` only; variable name `VITE_API_BASE_URL`. | No server environment schema/config in repo. No `.env` file found. No private values queried. Any `VITE_*` variable is frontend-visible and must not contain server secrets. |
| Database | No backend DB driver, connection setting, schema, migration or DB package/config in this project. | No database provider can be verified from repo. A DB may exist outside this project; owner confirmation is required. |
| Auth/identity | `src/context/AuthContext.tsx`, `src/services/api.ts` use app-managed email/password endpoints and bearer token in localStorage. | No external auth SDK/config in repo. External identity provider status unknown. Server must enforce role and record ownership; SPA guard is not security. |
| File/image | `DonateFoodPage.tsx` previews local files then uploads repeated `files` multipart; API types include `file_url` and `storage_provider`. | No persistent provider/SDK/config in repo. Upload occurs after donation create. Server-side byte validation and storage/access policy needed. Browser `<img>` URLs do not carry Axios bearer headers. |
| Email | Forgot-password endpoint is called; no email provider integration/config. Contact form has no network call. | Existing provider unknown. Secure reset needs a delivery mechanism and frontend integration. Contact delivery/persistence is a product choice. |
| Notifications | Client reads/marks notifications and polls full `/notifications` list every 15 seconds. No WebSocket/SSE code. | Existing external notification provider unknown. Start with DB-backed in-app notifications; no realtime service requirement demonstrated. |
| Maps/geocoding | Leaflet tiles from `tile.openstreetmap.org`; browser calls public Nominatim search. | No organization map account/proxy configured. Public endpoints’ current policies and traffic suitability need owner review. OSM public Nominatim has an app-wide one request/second maximum and request-identification requirements; standard OSM raster tiles are best-effort and policy-bound. |
| Deployment/operations | No backend service, Docker, compose, IaC, CI, Procfile, server startup, monitoring, backup or deployment config. | Production host, region, TLS, recovery and operational owner remain unknown. |
| Git | Branch `main`, remote name `origin`, two visible commits dated 2026-12-27. Remote URL not read. | History contains frontend setup/change only. Git host/CI/branch policy and remote identity remain unverified. |

## Existing frontend-backend communication

Axios base URL is `VITE_API_BASE_URL || "/api"`; request interceptor reads `localStorage.foodbridge_token` and sends `Authorization: Bearer ...`. On 401 it removes the stored token, but does not immediately clear in-memory `AuthContext.user`. The dev proxy forwards `/api` and `/uploads` to port 8000. Most collections are bare arrays, while notifications uses `{items,unread_count}`. Errors are read from `detail` string or validation array. There is no current API version or pagination contract.

## Existing database schema evidence

No actual DB schema exists in this repo. `src/types/index.ts` is only a frontend type model. It implies:

- `User` with exactly one role and optional `DonorProfile` or `NGOProfile`.
- Donor profile -> many donations; NGO profile -> many requirements.
- Donation and requirement -> match results.
- Donation -> many requests; request can optionally reference requirement and match.
- Donation -> tracking record(s) -> ordered status history.
- User -> notifications.
- Donation -> uploaded images.

These relationships are inferred from IDs and nested payloads; constraints, cardinalities, cascades, allocation semantics and real columns are not verified. Prior architecture must not be treated as an existing schema.

## Reuse and creation decision

**Potentially reusable once confirmed:** database, identity/session service, object store, email sender, queue/worker, map provider, deployment/secret manager, logging/metrics/alerts and CI. Ask infrastructure owner; do not replace these by assumption.

**Functionality required regardless of provider:** server API matching safe client contract; server authorization/validation; durable transaction-backed domain state; secure reset delivery; image persistence/access; domain matching and safety behavior; notification event persistence; operational recovery. Contact persistence is conditional on product approval. PostGIS is optional: location/radius matching is demonstrated, but volume/SLO and current database capability are unknown. Haversine can work for bounded low-volume candidate sets; indexed spatial queries may justify PostGIS later.

## Readiness

- **Local project discovery:** complete within accessible project and tools.
- **External infrastructure discovery:** incomplete and owner confirmation required.
- **Database provider/schema:** unknown; no selection approved.
- **Authentication provider/session:** client behavior verified; server/provider unknown.
- **Hosting/storage/email:** unknown externally.
- **Secret values:** not read. Only env var name recorded.

Evidence detail is in `INFRASTRUCTURE_DISCOVERY.md` and `PHASE_0_DECISION_REGISTER.md`. Current provider policy sources: [Nominatim Usage Policy](https://operations.osmfoundation.org/policies/nominatim/) and [OSM Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/).
