# Enterprise Item 15 - Direct Xero Sync

This runbook describes setup and verification for direct Xero sync and reconciliation.

## Official references used for implementation

- OAuth lifecycle and refresh behavior: [Xero OAuth 2.0 FAQs](https://developer.xero.com/faq/oauth2)
- Accounting API invoice create + idempotency header in official SDK docs:
  - [Xero Node Accounting API docs](https://xeroapi.github.io/xero-node/accounting/)
  - [Xero Ruby Accounting API docs](https://github.com/XeroAPI/xero-ruby/blob/master/docs/accounting/AccountingApi.md)
- Credit notes + allocations:
  - [Xero Node Accounting API index](https://xeroapi.github.io/xero-node/accounting/index.html)

## Environment variables

Set on server only:

```env
XERO_CLIENT_ID=...
XERO_CLIENT_SECRET=...
XERO_REDIRECT_URI=...
XERO_TOKEN_ENCRYPTION_KEY=32-byte-or-secret-string
# optional
XERO_SCOPES=openid profile email offline_access accounting.transactions accounting.settings.read
```

## API workflow summary

1. Start OAuth: `POST /api/enterprise/accounting/xero/connect/start`
2. Exchange code: `POST /api/enterprise/accounting/xero/connect/exchange`
3. Confirm tenant: `POST /api/enterprise/accounting/xero/connect/select-tenant`
4. Sync approved invoice: `POST /api/enterprise/accounting/xero/invoices/sync`
5. Reconciliation list: `GET /api/enterprise/accounting/xero/reconciliation`
6. Retry failed: `POST /api/enterprise/accounting/xero/reconciliation/:syncId/retry`
7. Reconcile uncertain: `POST /api/enterprise/accounting/xero/reconciliation/:syncId/reconcile`
8. Credit-note draft: `POST /api/enterprise/accounting/xero/credit-notes`
9. Review + sync credit note: `POST /api/enterprise/accounting/xero/credit-notes/:id/review`

## Data model

- `xero_connections` (encrypted token set, tenant selection, status)
- `xero_oauth_states` (OAuth state/exchange tracking)
- `xero_location_mappings` (location/account/tax/tracking mappings)
- `xero_invoice_syncs` (local->Xero linkage, status, idempotency key, payload hash)
- `xero_sync_attempts` (attempt history and readable errors)
- `xero_credit_notes` (reviewed credit-note linkage to original synced invoice)

## Verification checklist

- Invoice totals and line items match existing export preview and deposit deduction rules.
- Correct Xero organisation selected from tenant list.
- Reconnect path succeeds after token expiry or revoked access.
- Retry after simulated timeout does not create duplicate invoice.
- Credit note links to original invoice and allocation is created.

## Live checks still required

If sandbox/live Xero access is unavailable, complete local verification and then run:

1. OAuth connect against real Xero app + tenant.
2. Sync one approved invoice and confirm:
   - same total as existing export,
   - expected GST treatment and account code mapping.
3. Force access loss (revoke app), confirm reconnect flow restores sync.
4. Simulate interrupted create (network timeout), then run reconcile and verify no duplicate invoice in Xero.
5. Create and review a credit note, confirm allocation is linked to original invoice in Xero UI.
