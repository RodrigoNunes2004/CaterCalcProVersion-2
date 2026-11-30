# Enterprise Item 14 Staging Runbook

This runbook covers sandbox-safe setup and verification for:

- supplier purchase-order dispatch,
- unknown dispatch reconciliation,
- pilot invoice upload parsing (`bidfood_nz_v1`),
- duplicate invoice dedupe,
- receipt idempotency (no double stock posting).

All endpoints below are protected by auth + billing + enterprise plan middleware and organization scoping.

---

## 1) Environment Setup

Set the following in `.env` for staging/local verification:

```env
PO_DISPATCH_PROVIDER=sandbox
```

Current dispatch providers:

- `sandbox` (implemented, deterministic fixture behavior)
- any other value -> unresolved `unknown` outcome (safe default, no false success)

Notes:

- No supplier credentials are required for `sandbox`.
- Do not expose secret credentials in client code or logs.

---

## 2) Pre-Conditions

Use an authenticated enterprise user (`owner` or `manager`) and an org with:

- at least one active location,
- low-stock inventory items for PO suggestions, or draft/line payloads provided manually.

Optional auth header:

```http
Authorization: Bearer <token>
```

---

## 3) Ordered Verification Flow

Base URL: `http://localhost:3000/api`

### Step A - Create PO from approved draft

`POST /enterprise/purchase-orders/from-draft`

```json
{
  "supplierName": "Bidfood New Zealand",
  "locationId": "<location-id>",
  "draftNumber": "DRAFT-ITEM14-001",
  "expectedDelivery": "2026-11-27T09:00:00.000Z",
  "lines": [
    {
      "sku": "BF-6012",
      "itemName": "NZ Prime Grass-Fed Beef Tenderloin",
      "packSize": 1,
      "packUnit": "kg",
      "orderedQty": 8,
      "unitCost": 48.5
    },
    {
      "sku": "BF-3320",
      "itemName": "Ora King Salmon Fillet",
      "packSize": 1,
      "packUnit": "kg",
      "orderedQty": 6,
      "unitCost": 42
    }
  ]
}
```

Expected:

- `201` with `purchaseOrder.id` and `poNumber`
- status `approved`

---

### Step B - Dispatch PO (success path)

`POST /enterprise/purchase-orders/:poId/dispatch`

```json
{
  "idempotencyKey": "dispatch-item14-001",
  "transport": "email",
  "simulatedOutcome": "succeeded"
}
```

Expected:

- `201` with `dispatchAttempt.outcome = "succeeded"`
- PO status becomes `sent`
- `externalDispatchRef` stored

---

### Step C - Dispatch PO (unknown path)

`POST /enterprise/purchase-orders/:poId/dispatch`

```json
{
  "idempotencyKey": "dispatch-item14-unknown-001",
  "transport": "email",
  "simulatedOutcome": "unknown"
}
```

Expected:

- `201` with `dispatchAttempt.outcome = "unknown"`
- PO status `dispatch_unknown`

Retry before reconcile should fail:

- call dispatch again with a new key
- expect `409` (`Unknown dispatch attempt must be reconciled before retry`)

---

### Step D - Reconcile unknown dispatch

#### Manual reconcile

`POST /enterprise/purchase-orders/:poId/dispatch/reconcile`

```json
{
  "attemptId": "<unknown-attempt-id>",
  "outcome": "succeeded",
  "externalDispatchRef": "manual-reconcile-ref-001"
}
```

Expected:

- `200` with reconciled attempt
- PO status returns to `sent`

#### Auto reconcile (provider polling path)

`POST /enterprise/purchase-orders/:poId/dispatch/reconcile-auto`

```json
{
  "attemptId": "<unknown-attempt-id>"
}
```

Expected:

- `200` with either:
  - `reconciled: false` and still pending, or
  - `reconciled: true` and outcome resolved

---

### Step E - Upload pilot invoice file

`POST /enterprise/invoices/receive/upload`

```json
{
  "pilotFormat": "bidfood_nz_v1",
  "supplierName": "Bidfood New Zealand",
  "poNumber": "<po-number>",
  "fileName": "bidfood-invoice.csv",
  "fileData": "data:text/csv;base64,SU5WT0lDRSxEQVRFCnNrdSxpdGVtLGN0eSx1bml0LHVuaXQgY29zdCxnc3QKQkYtNjAxMixOWiBQcmltZSBHcmFzcy1GZWQgQmVlZiBUZW5kZXJsb2luLDgsa2csNDguNSw2MS44NApCRi0zMzIwLE9yYSBLaW5nIFNhbG1vbiBGaWxsZXQsNixrZyw0Mi4wLDM3Ljg="
}
```

Expected:

- `201` with `invoice.id`
- parsed summary present
- invoice lines matched/reviewed against PO

---

### Step F - Duplicate upload should not repost stock

Call the same upload endpoint again with the same payload.

Expected:

- `200`
- `duplicate: true`
- same invoice returned (no new invoice row, no stock increase)

---

### Step G - Confirm physical receipt (idempotent)

1) Get invoice lines:

- `GET /enterprise/invoices/:invoiceId`

2) Confirm receipt:

`POST /enterprise/invoices/:invoiceId/confirm-receipt`

```json
{
  "idempotencyKey": "receipt-item14-001",
  "notes": "Physical stock confirmed at dock",
  "lines": [
    {
      "invoiceLineId": "<invoice-line-id-1>",
      "receivedQty": 8
    },
    {
      "invoiceLineId": "<invoice-line-id-2>",
      "receivedQty": 6
    }
  ]
}
```

Expected first call:

- `201` and stock/inventory ledger postings created

Expected second call with same key:

- `200` with `idempotentReplay: true`
- no additional stock increase

---

### Step H - Approve supplier price discrepancies (separate approval)

`POST /enterprise/invoices/:invoiceId/approve-price-changes`

```json
{
  "approvals": [
    {
      "invoiceLineId": "<invoice-line-id-with-price-discrepancy>",
      "ingredientId": "<optional-ingredient-id>",
      "newUnitCost": 49.25,
      "approved": true,
      "reason": "Supplier seasonal increase approved"
    }
  ]
}
```

Expected:

- `201` with approval rows
- approver user metadata stored

---

## 4) Quick Validation Checklist

- [ ] Dispatch attempt recorded with provider metadata
- [ ] Unknown dispatch blocks retries until reconcile
- [ ] Uploaded pilot invoice parsed and received
- [ ] Duplicate upload returns `duplicate: true`
- [ ] Receipt retry with same idempotency key does not duplicate stock
- [ ] Ordered/received/invoiced/outstanding visible in PO detail
- [ ] Price changes approved via separate endpoint and audited

---

## 5) Troubleshooting

- `403 Insufficient role`: use `owner`/`manager`.
- `403 No access to location`: ensure location assignment (`location_users`) or owner/manager override.
- `409 Unknown dispatch attempt`: reconcile unknown attempt first.
- `400 Unsupported pilot format`: use `bidfood_nz_v1`.

---

## 6) Automated Verification Commands

Run full live item-14 verification:

```bash
npm run verify:item14
```

CI-safe variant (skips cleanly when `DATABASE_URL` is missing):

```bash
npm run verify:item14:ci
```
