# Next session instructions

Read `docs/MASTER_PROJECT_CHECKPOINT.md` and `docs/IMPLEMENTATION_STATUS.md` before making changes. Preserve all existing frontend styling/theme, RLS policies, `foodbridge_runtime` least-privilege role, and applied migrations (`0001`–`0013`).

## Current verified baseline (2026-12-29)

- Remote Supabase project `eklumezmhkegoszumjio` (`Food-BridgeAI`) has migrations `0001`–`0013` applied.
- Backend: `compileall` passes; `python -m unittest discover -s tests -v` runs 47 tests (36 passed, 11 skipped, 0 failed).
- Live Supabase workflow check (`foodbridge_runtime`): 12/12 passed (ordinary user 403, unverified donor 403 `operation_forbidden`, verification submission, active reviewer `/me=true` + queue, own-org reviewer block 403, external approval, approved donor `POST /api/donations` 201, cross-org isolation 404, revoked reviewer 403).
- Frontend: `node --test src/lib/authHelpers.test.mjs` (7/7 passed), `npx tsc --noEmit` (passed), `npm run build` (passed).

## Remaining manual / next steps

1. **Provision an independent platform reviewer** in Supabase SQL Editor using a dedicated reviewer account UUID (not `Daksh Hotel`'s owner), then sign in as that reviewer and approve `Daksh Hotel` at `/platform/reviews`.
2. **Optional browser E2E check**: Start backend (`uvicorn app.main:app --reload` in `backend/`) and frontend (`npm run dev`), then walk through Donor -> Reviewer -> NGO -> Allocation -> Tracking in the browser.
3. **Production readiness (when ready)**: Configure custom SMTP with a verified domain in Supabase Auth and integrate a malware scanner to transition media from `not_configured` to `clean`.
