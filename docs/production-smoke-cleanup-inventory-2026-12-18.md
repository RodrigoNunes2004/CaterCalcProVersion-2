# Production smoke cleanup inventory — 2026-12-18

Temporary organisations and users created during consolidation release verification on Neon production (`br-twilight-moon-a7h5el24`). Passwords are **not** stored in this document; local artefacts under `CaterCalcPro-Demo-Local\` hold credentials for operators only.

**Cleanup rule:** delete or deactivate these orgs/users (and their smoke recipes) in a dedicated maintenance window. Do not use them as long-lived demo tenants.

## Batch A — initial register smoke (`mxsmyopi`)

| Email | Organization ID | Notes |
|-------|-----------------|-------|
| `smoke.starter.mxsmyopi@localhost.test` | `cad36c0f-7ce0-43ad-a36c-642a9156e681` | left as starter/trialing |
| `smoke.pro.mxsmyopi@localhost.test` | `3255b532-3da5-4c10-9aeb-5eedf061e143` | plan later elevated to pro for probing |
| `smoke.ai.mxsmyopi@localhost.test` | `8804434f-a011-4a75-a61a-1a0ffc9316a4` | plan later elevated to ai |
| `smoke.enterprise.mxsmyopi@localhost.test` | `8b174f73-5b09-4fbf-ad80-fbf57d3df01f` | plan later elevated to enterprise |

Evidence: `CaterCalcPro-Demo-Local/prod-smoke-results.json`

## Batch B — entitlement + recipe workflow (`mxsn0tb9`)

| Email | Organization ID | Smoke recipe ID |
|-------|-----------------|-----------------|
| `entitlement.starter.mxsn0tb9@localhost.test` | `e4205043-6783-42b1-a8dc-4c175e0e802b` | `764c79ef-bc2d-46d3-92e3-1546fa62d6f2` |
| `entitlement.pro.mxsn0tb9@localhost.test` | `c6116b63-b5c0-4554-aea1-7348b9ba82b0` | `40428e0a-b929-4727-ac33-20fccc3bdfb3` |
| `entitlement.ai.mxsn0tb9@localhost.test` | `4a16ec74-0984-44a0-82db-2f10043afea8` | `64d81ea5-315f-47b9-990b-be75f6f4eead` |
| `entitlement.enterprise.mxsn0tb9@localhost.test` | `bf3a5517-8f18-4aaf-ba59-58303415c757` | `b3fb29de-bf10-4428-a5d8-267da22de315` |

Pro/AI/Enterprise orgs were set to `subscription_status = active` with matching `plan_tier` for gate verification. Evidence: `prod-smoke-entitlements.json`, `prod-smoke-creds.json` (local only).

## Batch C — preview/production entitlement matrix (`mxsn9pie`)

| Email | Organization ID |
|-------|-----------------|
| `preview.starter.mxsn9pie@localhost.test` | `f5d835f8-cc08-4f40-8d3d-32d82e55b6e4` |
| `preview.pro.mxsn9pie@localhost.test` | `d9e7d618-97bd-4630-aa3b-2374ffd468fe` |
| `preview.ai.mxsn9pie@localhost.test` | `347b94a1-b0e1-407d-9da5-7d0b5b8059fc` |
| `preview.enterprise.mxsn9pie@localhost.test` | `30c70b48-87ad-4214-b232-f09bc8c4bbed` |

Used for PR #8 preview + final production entitlement re-check (`allOk: true`). Evidence: `preview-smoke-creds.json` (local only; contains passwords).

## Suggested cleanup SQL sketch (run only when authorised)

```sql
-- Identify smoke orgs (read-only check first)
SELECT id, name, plan_tier, subscription_status, created_at
FROM organizations
WHERE id IN (
  'cad36c0f-7ce0-43ad-a36c-642a9156e681',
  '3255b532-3da5-4c10-9aeb-5eedf061e143',
  '8804434f-a011-4a75-a61a-1a0ffc9316a4',
  '8b174f73-5b09-4fbf-ad80-fbf57d3df01f',
  'e4205043-6783-42b1-a8dc-4c175e0e802b',
  'c6116b63-b5c0-4554-aea1-7348b9ba82b0',
  '4a16ec74-0984-44a0-82db-2f10043afea8',
  'bf3a5517-8f18-4aaf-ba59-58303415c757',
  'f5d835f8-cc08-4f40-8d3d-32d82e55b6e4',
  'd9e7d618-97bd-4630-aa3b-2374ffd468fe',
  '347b94a1-b0e1-407d-9da5-7d0b5b8059fc',
  '30c70b48-87ad-4214-b232-f09bc8c4bbed'
);
```

Deletion order and FK handling are left to the cleanup task; do not execute destructive deletes during release closure.
