import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import "../env.js";

const BASE_URL = process.env.ITEM14_BASE_URL || "http://127.0.0.1:3001/api";
const CI_SAFE = process.env.ITEM14_CI_SAFE === "true";

type Check = {
  step: string;
  pass: boolean;
  details: string;
};

async function api<T>(
  path: string,
  opts: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE_URL}${path}`, {
    method: opts.method || "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

async function main() {
  const checks: Check[] = [];
  const runId = `item14-${Date.now()}`;
  const email = `${runId}@example.com`;
  const password = "Passw0rd!123";

  const register = await api<{ user: { organizationId: string }; token: string; error?: string }>(
    "/auth/register",
    {
      method: "POST",
      body: {
        companyName: `GastroGrid ${runId}`,
        email,
        password,
      },
    }
  );
  if (register.status !== 201 || !register.data?.token) {
    throw new Error(`Registration failed: ${JSON.stringify(register.data)}`);
  }
  const token = register.data.token;
  const organizationId = register.data.user.organizationId;

  const databaseUrl = String(process.env.DATABASE_URL || "").trim();
  if (!databaseUrl || !/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    if (CI_SAFE) {
      console.log(
        JSON.stringify(
          {
            runId,
            baseUrl: BASE_URL,
            skipped: true,
            reason: "DATABASE_URL missing or invalid",
            checks: [
              {
                step: "Skip item14 live verification",
                pass: true,
                details: "CI-safe mode enabled and DATABASE_URL not configured",
              },
            ],
            passCount: 1,
            failCount: 0,
          },
          null,
          2
        )
      );
      return;
    }
    throw new Error("DATABASE_URL must be configured to promote org plan for live verification.");
  }
  const sql = neon(databaseUrl);
  await sql`alter table supplier_purchase_order_lines add column if not exists sku text`;
  await sql`alter table supplier_invoices add column if not exists source_hash text`;
  await sql`alter table supplier_invoice_lines add column if not exists sku text`;
  await sql`
    create table if not exists supplier_order_drafts (
      id uuid primary key default gen_random_uuid() not null,
      organization_id uuid not null references organizations(id) on delete cascade,
      location_id uuid references locations(id) on delete set null,
      supplier_name text not null,
      draft_number varchar(50) not null,
      status varchar(30) not null default 'draft',
      expected_delivery timestamp,
      currency varchar(10) not null default 'NZD',
      subtotal numeric(12, 2) not null default '0',
      gst_amount numeric(12, 2) not null default '0',
      total numeric(12, 2) not null default '0',
      approved_by_user_id uuid,
      approved_at timestamp,
      created_by_user_id uuid,
      notes text,
      created_at timestamp default now() not null,
      updated_at timestamp default now() not null
    )
  `;
  await sql`
    create table if not exists supplier_order_draft_lines (
      id uuid primary key default gen_random_uuid() not null,
      draft_id uuid not null references supplier_order_drafts(id) on delete cascade,
      ingredient_id uuid references ingredients(id) on delete set null,
      sku text,
      item_name text not null,
      pack_size numeric(10, 4) not null default '1',
      pack_unit varchar(20) not null default 'unit',
      ordered_qty numeric(12, 4) not null default '0',
      unit_cost numeric(12, 4) not null default '0',
      line_total numeric(12, 2) not null default '0',
      created_at timestamp default now() not null
    )
  `;
  await sql`
    create table if not exists supplier_po_dispatch_attempts (
      id uuid primary key default gen_random_uuid() not null,
      organization_id uuid not null references organizations(id) on delete cascade,
      purchase_order_id uuid not null references supplier_purchase_orders(id) on delete cascade,
      idempotency_key text not null,
      outcome varchar(30) not null default 'unknown',
      attempted_at timestamp not null default now(),
      resolved_at timestamp,
      external_dispatch_ref text,
      transport varchar(30) not null default 'email',
      attempted_by_user_id uuid,
      details_json text not null default '{}',
      created_at timestamp default now() not null
    )
  `;
  await sql`
    create table if not exists supplier_receipt_events (
      id uuid primary key default gen_random_uuid() not null,
      organization_id uuid not null references organizations(id) on delete cascade,
      invoice_id uuid not null references supplier_invoices(id) on delete cascade,
      idempotency_key text not null,
      status varchar(30) not null default 'posted',
      posted_at timestamp not null default now(),
      posted_by_user_id uuid,
      notes text,
      created_at timestamp default now() not null
    )
  `;
  await sql`
    create table if not exists supplier_invoice_price_approvals (
      id uuid primary key default gen_random_uuid() not null,
      organization_id uuid not null references organizations(id) on delete cascade,
      invoice_line_id uuid not null references supplier_invoice_lines(id) on delete cascade,
      ingredient_id uuid references ingredients(id) on delete set null,
      old_unit_cost numeric(12, 4) not null default '0',
      new_unit_cost numeric(12, 4) not null default '0',
      reason text,
      approved_by_user_id uuid,
      approved_by_name text,
      approved_at timestamp not null default now(),
      created_at timestamp default now() not null
    )
  `;
  await sql`create unique index if not exists supplier_purchase_orders_org_po_unique on supplier_purchase_orders (organization_id, po_number)`;
  await sql`create unique index if not exists supplier_invoices_org_supplier_invoice_unique on supplier_invoices (organization_id, supplier_name, invoice_number)`;
  await sql`create unique index if not exists supplier_invoices_org_source_hash_unique on supplier_invoices (organization_id, source_hash) where source_hash is not null`;
  await sql`create unique index if not exists supplier_po_dispatch_attempts_po_idempotency_unique on supplier_po_dispatch_attempts (purchase_order_id, idempotency_key)`;
  await sql`create unique index if not exists supplier_receipt_events_invoice_idempotency_unique on supplier_receipt_events (invoice_id, idempotency_key)`;

  await sql`
    update organizations
    set plan = 'enterprise',
        plan_tier = 'enterprise',
        subscription_status = 'active',
        updated_at = now()
    where id = ${organizationId}
  `;
  checks.push({
    step: "Org upgraded to enterprise",
    pass: true,
    details: `organizationId=${organizationId}`,
  });

  const locations = await api<{ locations: Array<{ id: string; code: string; name: string }> }>(
    "/enterprise/locations",
    { token }
  );
  if (locations.status !== 200 || !locations.data.locations?.length) {
    throw new Error(`Location bootstrap failed: ${JSON.stringify(locations.data)}`);
  }
  const locationId = locations.data.locations[0].id;

  const createPo = await api<{ purchaseOrder: { id: string; poNumber: string; status: string } }>(
    "/enterprise/purchase-orders/from-draft",
    {
      method: "POST",
      token,
      body: {
        supplierName: "Bidfood New Zealand",
        locationId,
        draftNumber: `DRAFT-${runId}`,
        expectedDelivery: new Date(Date.now() + 86400000).toISOString(),
        lines: [
          { sku: "BF-6012", itemName: "NZ Prime Grass-Fed Beef Tenderloin", packSize: 1, packUnit: "kg", orderedQty: 8, unitCost: 48.5 },
          { sku: "BF-3320", itemName: "Ora King Salmon Fillet", packSize: 1, packUnit: "kg", orderedQty: 6, unitCost: 42.0 },
        ],
      },
    }
  );
  const poId = createPo.data?.purchaseOrder?.id;
  const poNumber = createPo.data?.purchaseOrder?.poNumber;
  checks.push({
    step: "Create PO from approved draft payload",
    pass: createPo.status === 201 && Boolean(poId),
    details: `status=${createPo.status} poId=${poId} poNumber=${poNumber} body=${JSON.stringify(createPo.data)}`,
  });
  if (!poId || !poNumber) throw new Error(`PO creation failed: ${JSON.stringify(createPo.data)}`);

  const dispatchUnknown = await api<{ dispatchAttempt: { id: string; outcome: string } }>(
    `/enterprise/purchase-orders/${poId}/dispatch`,
    {
      method: "POST",
      token,
      body: { idempotencyKey: `${runId}-unknown`, transport: "email", simulatedOutcome: "unknown" },
    }
  );
  const unknownAttemptId = dispatchUnknown.data?.dispatchAttempt?.id;
  checks.push({
    step: "Dispatch PO with unknown provider outcome",
    pass: dispatchUnknown.status === 201 && dispatchUnknown.data?.dispatchAttempt?.outcome === "unknown",
    details: `status=${dispatchUnknown.status} attemptId=${unknownAttemptId}`,
  });

  const blockedRetry = await api<{ error?: string }>(
    `/enterprise/purchase-orders/${poId}/dispatch`,
    {
      method: "POST",
      token,
      body: { idempotencyKey: `${runId}-retry-before-reconcile`, transport: "email", simulatedOutcome: "succeeded" },
    }
  );
  checks.push({
    step: "Retry blocked while unknown attempt unresolved",
    pass: blockedRetry.status === 409,
    details: `status=${blockedRetry.status} error=${(blockedRetry.data as any)?.error || "n/a"}`,
  });

  const reconcileUnknown = await api<{ purchaseOrderStatus: string }>(
    `/enterprise/purchase-orders/${poId}/dispatch/reconcile`,
    {
      method: "POST",
      token,
      body: { attemptId: unknownAttemptId, outcome: "succeeded", externalDispatchRef: `${runId}-manual-reconcile` },
    }
  );
  checks.push({
    step: "Manual reconcile unknown dispatch",
    pass: reconcileUnknown.status === 200,
    details: `status=${reconcileUnknown.status} poStatus=${(reconcileUnknown.data as any)?.purchaseOrderStatus || "n/a"}`,
  });

  const dispatchSuccess = await api<{ dispatchAttempt: { id: string; outcome: string; externalDispatchRef: string } }>(
    `/enterprise/purchase-orders/${poId}/dispatch`,
    {
      method: "POST",
      token,
      body: { idempotencyKey: `${runId}-success`, transport: "email", simulatedOutcome: "succeeded" },
    }
  );
  checks.push({
    step: "Dispatch PO success path",
    pass: dispatchSuccess.status === 201 && dispatchSuccess.data?.dispatchAttempt?.outcome === "succeeded",
    details: `status=${dispatchSuccess.status} dispatchRef=${dispatchSuccess.data?.dispatchAttempt?.externalDispatchRef || "n/a"}`,
  });

  const csv = [
    "sku,item,qty,unit,unit cost,gst",
    "BF-6012,NZ Prime Grass-Fed Beef Tenderloin,8,kg,49.25,61.84",
    "BF-3320,Ora King Salmon Fillet,6,kg,42.00,37.80",
  ].join("\n");
  const fileData = `data:text/csv;base64,${Buffer.from(csv, "utf8").toString("base64")}`;

  const uploadInvoice = await api<any>("/enterprise/invoices/receive/upload", {
    method: "POST",
    token,
    body: {
      pilotFormat: "bidfood_nz_v1",
      supplierName: "Bidfood New Zealand",
      poNumber,
      fileName: `bidfood-${runId}.csv`,
      fileData,
    },
  });
  const invoiceId = uploadInvoice.data?.invoice?.id as string | undefined;
  checks.push({
    step: "Pilot upload invoice receive",
    pass: uploadInvoice.status === 201 && Boolean(invoiceId),
    details: `status=${uploadInvoice.status} invoiceId=${invoiceId} duplicate=${Boolean(uploadInvoice.data?.duplicate)}`,
  });
  if (!invoiceId) throw new Error("Invoice upload receive failed");

  const duplicateUpload = await api<any>("/enterprise/invoices/receive/upload", {
    method: "POST",
    token,
    body: {
      pilotFormat: "bidfood_nz_v1",
      supplierName: "Bidfood New Zealand",
      poNumber,
      fileName: `bidfood-${runId}.csv`,
      fileData,
    },
  });
  checks.push({
    step: "Duplicate upload is deduped",
    pass: duplicateUpload.status === 200 && Boolean(duplicateUpload.data?.duplicate),
    details: `status=${duplicateUpload.status} duplicate=${Boolean(duplicateUpload.data?.duplicate)} reason=${duplicateUpload.data?.duplicateReason || "n/a"}`,
  });

  const invoiceDetail = await api<{ lines: Array<{ id: string; qty: string; matchStatus: string }> }>(
    `/enterprise/invoices/${invoiceId}`,
    { token }
  );
  const invoiceLines = invoiceDetail.data?.lines || [];
  checks.push({
    step: "Invoice detail accessible",
    pass: invoiceDetail.status === 200 && invoiceLines.length > 0,
    details: `status=${invoiceDetail.status} lines=${invoiceLines.length}`,
  });

  const firstReceipt = await api<any>(`/enterprise/invoices/${invoiceId}/confirm-receipt`, {
    method: "POST",
    token,
    body: {
      idempotencyKey: `${runId}-receipt-1`,
      notes: "Physical stock confirmed",
      lines: invoiceLines.map((line) => ({ invoiceLineId: line.id, receivedQty: Number(line.qty) || 0 })),
    },
  });
  checks.push({
    step: "First physical receipt posts stock",
    pass: firstReceipt.status === 201,
    details: `status=${firstReceipt.status} posted=${Boolean(firstReceipt.data?.posted)}`,
  });

  const replayReceipt = await api<any>(`/enterprise/invoices/${invoiceId}/confirm-receipt`, {
    method: "POST",
    token,
    body: {
      idempotencyKey: `${runId}-receipt-1`,
      notes: "Replay same receipt idempotency key",
      lines: invoiceLines.map((line) => ({ invoiceLineId: line.id, receivedQty: Number(line.qty) || 0 })),
    },
  });
  checks.push({
    step: "Receipt idempotency replay does not repost",
    pass: replayReceipt.status === 200 && Boolean(replayReceipt.data?.idempotentReplay),
    details: `status=${replayReceipt.status} idempotentReplay=${Boolean(replayReceipt.data?.idempotentReplay)}`,
  });

  const priceDiscrepancyLine = invoiceLines.find((line) => line.matchStatus === "price_discrepancy");
  const approvePrice = await api<any>(`/enterprise/invoices/${invoiceId}/approve-price-changes`, {
    method: "POST",
    token,
    body: {
      approvals: priceDiscrepancyLine
        ? [{ invoiceLineId: priceDiscrepancyLine.id, newUnitCost: 49.25, approved: true, reason: "Seasonal supplier increase" }]
        : [],
    },
  });
  checks.push({
    step: "Separate price change approval recorded",
    pass: priceDiscrepancyLine ? approvePrice.status === 201 : approvePrice.status === 400,
    details: `status=${approvePrice.status} approvals=${Array.isArray(approvePrice.data?.approvals) ? approvePrice.data.approvals.length : 0}`,
  });

  const poDetail = await api<any>(`/enterprise/purchase-orders/${poId}`, { token });
  checks.push({
    step: "PO detail has ordered/received/invoiced/outstanding metrics",
    pass:
      poDetail.status === 200 &&
      poDetail.data?.receiptProgress &&
      typeof poDetail.data.receiptProgress.orderedQty === "number" &&
      typeof poDetail.data.receiptProgress.receivedQty === "number" &&
      typeof poDetail.data.receiptProgress.invoicedQty === "number" &&
      typeof poDetail.data.receiptProgress.outstandingQty === "number",
    details: `status=${poDetail.status} receiptProgress=${JSON.stringify(poDetail.data?.receiptProgress || {})}`,
  });

  const summary = {
    runId,
    baseUrl: BASE_URL,
    ids: {
      organizationId,
      locationId,
      poId,
      poNumber,
      unknownDispatchAttemptId: unknownAttemptId || null,
      invoiceId,
    },
    checks,
    passCount: checks.filter((c) => c.pass).length,
    failCount: checks.filter((c) => !c.pass).length,
  };

  console.log(JSON.stringify(summary, null, 2));
  if (summary.failCount > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
