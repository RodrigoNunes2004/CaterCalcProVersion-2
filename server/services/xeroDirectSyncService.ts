import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../storage.js";
import {
  eventQuotes,
  locations,
  xeroConnections,
  xeroCreditNotes,
  xeroInvoiceExports,
  xeroInvoiceSyncs,
  xeroLocationMappings,
  xeroOauthStates,
  xeroSyncAttempts,
  type XeroConnection,
} from "../../shared/schema.js";
import { decryptJsonToken, encryptJsonToken } from "../lib/secureJsonTokenStore.js";
import { getXeroInvoicePreview } from "./xeroExportService.js";
import {
  createStableExternalReference,
  idempotencyKeyForSync,
  payloadHash,
} from "../lib/xeroSyncUtils.js";

type XeroTokenSet = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope?: string;
};

type XeroConnectionItem = {
  id: string;
  tenantId: string;
  tenantType: string;
  tenantName: string;
  createdDateUtc: string;
  updatedDateUtc: string;
};

function mustGetEnv(name: string): string {
  const value = String(process.env[name] || "").trim();
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function xeroScopes(): string {
  return String(
    process.env.XERO_SCOPES ||
      "openid profile email offline_access accounting.transactions accounting.settings.read"
  ).trim();
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeDate(value: string | null | undefined): string {
  return value ? new Date(value).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
}

function buildXeroAuthorizationUrl(state: string): string {
  const clientId = mustGetEnv("XERO_CLIENT_ID");
  const redirectUri = mustGetEnv("XERO_REDIRECT_URI");
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: xeroScopes(),
    state,
  });
  return `https://login.xero.com/identity/connect/authorize?${params.toString()}`;
}

async function exchangeAuthorizationCodeForTokens(code: string): Promise<XeroTokenSet> {
  const clientId = mustGetEnv("XERO_CLIENT_ID");
  const clientSecret = mustGetEnv("XERO_CLIENT_SECRET");
  const redirectUri = mustGetEnv("XERO_REDIRECT_URI");
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
  const response = await fetch("https://identity.xero.com/connect/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Xero token exchange failed (${response.status}): ${text.slice(0, 200)}`);
  }
  return (await response.json()) as XeroTokenSet;
}

async function refreshTokenSet(refreshToken: string): Promise<XeroTokenSet> {
  const clientId = mustGetEnv("XERO_CLIENT_ID");
  const clientSecret = mustGetEnv("XERO_CLIENT_SECRET");
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const response = await fetch("https://identity.xero.com/connect/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Xero token refresh failed (${response.status}): ${text.slice(0, 200)}`);
  }
  return (await response.json()) as XeroTokenSet;
}

async function fetchXeroConnections(accessToken: string): Promise<XeroConnectionItem[]> {
  const response = await fetch("https://api.xero.com/connections", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Xero connections fetch failed (${response.status}): ${text.slice(0, 200)}`);
  }
  return (await response.json()) as XeroConnectionItem[];
}

async function loadConnectionOrThrow(organizationId: string): Promise<XeroConnection> {
  const [connection] = await db
    .select()
    .from(xeroConnections)
    .where(eq(xeroConnections.organizationId, organizationId))
    .limit(1);
  if (!connection || !connection.tokenEncrypted || !connection.tenantId) {
    throw new Error("Xero is not connected for this organisation");
  }
  return connection;
}

async function getValidAccessToken(organizationId: string): Promise<{
  connection: XeroConnection;
  tokenSet: XeroTokenSet;
}> {
  const connection = await loadConnectionOrThrow(organizationId);
  let tokenSet = decryptJsonToken<XeroTokenSet>(connection.tokenEncrypted!);
  const needsRefresh = !connection.tokenExpiresAt || connection.tokenExpiresAt.getTime() <= Date.now() + 60_000;
  if (needsRefresh) {
    tokenSet = await refreshTokenSet(tokenSet.refresh_token);
    const expiresAt = new Date(Date.now() + Math.max(30, Number(tokenSet.expires_in) || 1800) * 1000);
    await db
      .update(xeroConnections)
      .set({
        tokenEncrypted: encryptJsonToken(tokenSet),
        tokenExpiresAt: expiresAt,
        status: "connected",
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroConnections.id, connection.id));
    return {
      connection: {
        ...connection,
        tokenEncrypted: encryptJsonToken(tokenSet),
        tokenExpiresAt: expiresAt,
      } as XeroConnection,
      tokenSet,
    };
  }
  return { connection, tokenSet };
}

async function xeroApiRequest(params: {
  organizationId: string;
  method: "GET" | "POST" | "PUT";
  path: string;
  body?: unknown;
  idempotencyKey?: string;
  timeoutMs?: number;
}): Promise<{ status: number; body: any; requestId: string | null }> {
  const { connection, tokenSet } = await getValidAccessToken(params.organizationId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs || 25000);
  try {
    const response = await fetch(`https://api.xero.com/api.xro/2.0${params.path}`, {
      method: params.method,
      headers: {
        Authorization: `Bearer ${tokenSet.access_token}`,
        "xero-tenant-id": connection.tenantId!,
        Accept: "application/json",
        ...(params.body ? { "Content-Type": "application/json" } : {}),
        ...(params.idempotencyKey ? { "Idempotency-Key": params.idempotencyKey } : {}),
      },
      body: params.body ? JSON.stringify(params.body) : undefined,
      signal: controller.signal,
    });
    let parsed: any = null;
    const text = await response.text();
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { raw: text };
      }
    }
    return {
      status: response.status,
      body: parsed,
      requestId: response.headers.get("x-request-id"),
    };
  } finally {
    clearTimeout(timeout);
  }
}

function parseXeroInvoiceResponse(responseBody: any): { invoiceId: string | null; invoiceNumber: string | null; contactId: string | null } {
  const first = Array.isArray(responseBody?.Invoices) ? responseBody.Invoices[0] : null;
  if (!first) return { invoiceId: null, invoiceNumber: null, contactId: null };
  return {
    invoiceId: first.InvoiceID || null,
    invoiceNumber: first.InvoiceNumber || null,
    contactId: first.Contact?.ContactID || null,
  };
}

async function findApprovedQuoteId(organizationId: string, eventId: string): Promise<string | null> {
  const rows = await db
    .select({ id: eventQuotes.id, status: eventQuotes.status, version: eventQuotes.version })
    .from(eventQuotes)
    .where(and(eq(eventQuotes.organizationId, organizationId), eq(eventQuotes.eventId, eventId)))
    .orderBy(desc(eventQuotes.version));
  const approved = rows.find((row) => row.status === "accepted");
  return approved?.id || null;
}

export async function getXeroSettings(organizationId: string) {
  const [connection] = await db
    .select()
    .from(xeroConnections)
    .where(eq(xeroConnections.organizationId, organizationId))
    .limit(1);
  const mappingRows = await db
    .select({
      id: xeroLocationMappings.id,
      locationId: xeroLocationMappings.locationId,
      salesAccountCode: xeroLocationMappings.salesAccountCode,
      defaultTaxType: xeroLocationMappings.defaultTaxType,
      trackingCategoryId: xeroLocationMappings.trackingCategoryId,
      trackingOptionId: xeroLocationMappings.trackingOptionId,
      locationName: locations.name,
      locationCode: locations.code,
    })
    .from(xeroLocationMappings)
    .leftJoin(locations, eq(locations.id, xeroLocationMappings.locationId))
    .where(eq(xeroLocationMappings.organizationId, organizationId));
  return {
    connection: connection
      ? {
          id: connection.id,
          status: connection.status,
          tenantId: connection.tenantId,
          tenantName: connection.tenantName,
          tenantType: connection.tenantType,
          scopes: connection.scopes,
          tokenExpiresAt: connection.tokenExpiresAt,
          connectedByUserId: connection.connectedByUserId,
          disconnectedAt: connection.disconnectedAt,
          updatedAt: connection.updatedAt,
        }
      : null,
    mappings: mappingRows,
  };
}

export async function startXeroConnection(params: {
  organizationId: string;
  userId?: string | null;
}) {
  const state = randomUUID();
  const redirectUri = mustGetEnv("XERO_REDIRECT_URI");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  await db.insert(xeroOauthStates).values({
    organizationId: params.organizationId,
    userId: params.userId || null,
    state,
    status: "pending",
    redirectUri,
    scopes: xeroScopes(),
    expiresAt,
  } as any);
  return {
    state,
    authorizationUrl: buildXeroAuthorizationUrl(state),
    expiresAt,
    redirectUri,
    scopes: xeroScopes(),
  };
}

export async function exchangeXeroCode(params: {
  organizationId: string;
  userId?: string | null;
  state: string;
  code: string;
}) {
  const [oauthState] = await db
    .select()
    .from(xeroOauthStates)
    .where(and(eq(xeroOauthStates.organizationId, params.organizationId), eq(xeroOauthStates.state, params.state)))
    .limit(1);
  if (!oauthState) throw new Error("Invalid Xero state");
  if (oauthState.status !== "pending") throw new Error("Xero state already used");
  if (oauthState.expiresAt.getTime() < Date.now()) throw new Error("Xero state expired");

  const tokenSet = await exchangeAuthorizationCodeForTokens(params.code);
  const tenants = await fetchXeroConnections(tokenSet.access_token);
  await db
    .update(xeroOauthStates)
    .set({
      tokenEncrypted: encryptJsonToken(tokenSet),
      tenantsJson: JSON.stringify(tenants),
      status: "exchanged",
    } as any)
    .where(eq(xeroOauthStates.id, oauthState.id));

  return {
    oauthStateId: oauthState.id,
    tenants,
    requiresTenantSelection: true,
  };
}

export async function selectXeroTenant(params: {
  organizationId: string;
  userId?: string | null;
  oauthStateId: string;
  tenantId: string;
}) {
  const [oauthState] = await db
    .select()
    .from(xeroOauthStates)
    .where(and(eq(xeroOauthStates.id, params.oauthStateId), eq(xeroOauthStates.organizationId, params.organizationId)))
    .limit(1);
  if (!oauthState || oauthState.status !== "exchanged" || !oauthState.tokenEncrypted) {
    throw new Error("Xero connection exchange not ready");
  }

  const tokenSet = decryptJsonToken<XeroTokenSet>(oauthState.tokenEncrypted);
  const tenants = parseJsonSafe<XeroConnectionItem[]>(oauthState.tenantsJson, []);
  const tenant = tenants.find((item) => item.tenantId === params.tenantId);
  if (!tenant) throw new Error("Selected Xero tenant not found");

  const expiresAt = new Date(Date.now() + Math.max(30, Number(tokenSet.expires_in) || 1800) * 1000);
  const [existingConnection] = await db
    .select()
    .from(xeroConnections)
    .where(eq(xeroConnections.organizationId, params.organizationId))
    .limit(1);

  if (existingConnection) {
    await db
      .update(xeroConnections)
      .set({
        status: "connected",
        tenantId: tenant.tenantId,
        tenantName: tenant.tenantName,
        tenantType: tenant.tenantType,
        authEventId: oauthState.id,
        scopes: tokenSet.scope || xeroScopes(),
        tokenEncrypted: encryptJsonToken(tokenSet),
        tokenExpiresAt: expiresAt,
        connectedByUserId: params.userId || null,
        disconnectedAt: null,
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroConnections.id, existingConnection.id));
  } else {
    await db.insert(xeroConnections).values({
      organizationId: params.organizationId,
      status: "connected",
      tenantId: tenant.tenantId,
      tenantName: tenant.tenantName,
      tenantType: tenant.tenantType,
      authEventId: oauthState.id,
      scopes: tokenSet.scope || xeroScopes(),
      tokenEncrypted: encryptJsonToken(tokenSet),
      tokenExpiresAt: expiresAt,
      connectedByUserId: params.userId || null,
    } as any);
  }

  await db
    .update(xeroOauthStates)
    .set({
      status: "connected",
      consumedAt: new Date(),
    } as any)
    .where(eq(xeroOauthStates.id, oauthState.id));

  return {
    connected: true,
    tenant: {
      tenantId: tenant.tenantId,
      tenantName: tenant.tenantName,
      tenantType: tenant.tenantType,
    },
    tokenExpiresAt: expiresAt,
  };
}

export async function disconnectXero(organizationId: string) {
  const [connection] = await db
    .select()
    .from(xeroConnections)
    .where(eq(xeroConnections.organizationId, organizationId))
    .limit(1);
  if (!connection) return { disconnected: true };
  await db
    .update(xeroConnections)
    .set({
      status: "disconnected",
      tokenEncrypted: null,
      tokenExpiresAt: null,
      disconnectedAt: new Date(),
      updatedAt: new Date(),
    } as any)
    .where(eq(xeroConnections.id, connection.id));
  return { disconnected: true };
}

export async function upsertXeroLocationMapping(params: {
  organizationId: string;
  locationId: string;
  salesAccountCode?: string;
  defaultTaxType?: string;
  trackingCategoryId?: string | null;
  trackingOptionId?: string | null;
}) {
  const connection = await loadConnectionOrThrow(params.organizationId);
  const [existing] = await db
    .select()
    .from(xeroLocationMappings)
    .where(
      and(
        eq(xeroLocationMappings.organizationId, params.organizationId),
        eq(xeroLocationMappings.locationId, params.locationId)
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(xeroLocationMappings)
      .set({
        salesAccountCode: params.salesAccountCode || existing.salesAccountCode,
        defaultTaxType: params.defaultTaxType || existing.defaultTaxType,
        trackingCategoryId: params.trackingCategoryId ?? existing.trackingCategoryId,
        trackingOptionId: params.trackingOptionId ?? existing.trackingOptionId,
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroLocationMappings.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(xeroLocationMappings)
    .values({
      organizationId: params.organizationId,
      connectionId: connection.id,
      locationId: params.locationId,
      salesAccountCode: params.salesAccountCode || "200",
      defaultTaxType: params.defaultTaxType || "OUTPUT2",
      trackingCategoryId: params.trackingCategoryId || null,
      trackingOptionId: params.trackingOptionId || null,
    } as any)
    .returning();
  return created;
}

function isAmbiguousSyncFailure(error: unknown): boolean {
  if (!error) return false;
  const message = String((error as any)?.message || error).toLowerCase();
  return (
    message.includes("abort") ||
    message.includes("timeout") ||
    message.includes("fetch failed") ||
    message.includes("econnreset") ||
    message.includes("502") ||
    message.includes("503") ||
    message.includes("504")
  );
}

async function reconcileSyncByReference(params: {
  organizationId: string;
  syncId: string;
}): Promise<{ reconciled: boolean; xeroInvoiceId?: string | null; xeroInvoiceNumber?: string | null }> {
  const [sync] = await db
    .select()
    .from(xeroInvoiceSyncs)
    .where(and(eq(xeroInvoiceSyncs.id, params.syncId), eq(xeroInvoiceSyncs.organizationId, params.organizationId)))
    .limit(1);
  if (!sync) throw new Error("Sync record not found");

  const query = encodeURIComponent(
    `Reference=="${sync.externalReference.replace(/"/g, "")}" || InvoiceNumber=="${sync.localInvoiceNumber.replace(/"/g, "")}"`
  );
  const response = await xeroApiRequest({
    organizationId: params.organizationId,
    method: "GET",
    path: `/Invoices?where=${query}`,
  });

  const invoices = Array.isArray(response.body?.Invoices) ? response.body.Invoices : [];
  if (invoices.length === 1) {
    const match = invoices[0];
    await db
      .update(xeroInvoiceSyncs)
      .set({
        status: "synced",
        xeroInvoiceId: match.InvoiceID || null,
        xeroInvoiceNumber: match.InvoiceNumber || null,
        resultJson: JSON.stringify(response.body || {}),
        lastError: null,
        lastHttpStatus: response.status,
        syncedAt: new Date(),
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroInvoiceSyncs.id, sync.id));
    return { reconciled: true, xeroInvoiceId: match.InvoiceID || null, xeroInvoiceNumber: match.InvoiceNumber || null };
  }

  await db
    .update(xeroInvoiceSyncs)
    .set({
      status: "failed",
      lastHttpStatus: response.status,
      lastError:
        invoices.length > 1
          ? "Multiple invoices matched external reference; manual review required."
          : "No matching invoice found in Xero during reconciliation.",
      updatedAt: new Date(),
    } as any)
    .where(eq(xeroInvoiceSyncs.id, sync.id));
  return { reconciled: false };
}

export async function syncApprovedEventInvoice(params: {
  organizationId: string;
  userId?: string | null;
  eventId: string;
  locationId?: string | null;
}) {
  const { organizationId, eventId } = params;
  const connection = await loadConnectionOrThrow(organizationId);
  if (connection.status !== "connected") throw new Error("Xero connection is not active");

  const approvedQuoteId = await findApprovedQuoteId(organizationId, eventId);
  if (!approvedQuoteId) {
    throw new Error("No approved sales invoice source found. Accept quote before syncing.");
  }
  const preview = await getXeroInvoicePreview(organizationId, eventId);

  const targetLocationId = params.locationId || null;
  let mapping = null as any;
  if (targetLocationId) {
    const [m] = await db
      .select()
      .from(xeroLocationMappings)
      .where(
        and(
          eq(xeroLocationMappings.organizationId, organizationId),
          eq(xeroLocationMappings.locationId, targetLocationId)
        )
      )
      .limit(1);
    mapping = m || null;
  }

  const reference = createStableExternalReference({
    organizationId,
    eventId,
    quoteId: approvedQuoteId,
    invoiceNumber: preview.invoiceNumber,
  });

  const lineAmountTypes = preview.gstAmount > 0 ? "Exclusive" : "NoTax";
  const taxType = mapping?.defaultTaxType || (preview.gstAmount > 0 ? "OUTPUT2" : "NONE");
  const baseLineItems = preview.lineItems.map((line) => ({
    Description: line.description,
    Quantity: line.quantity,
    UnitAmount: Number(line.unitAmount.toFixed(4)),
    AccountCode: mapping?.salesAccountCode || "200",
    TaxType: taxType,
  }));
  const depositLine =
    preview.depositDeducted > 0
      ? [
          {
            Description: "Deposit already received",
            Quantity: 1,
            UnitAmount: Number((-preview.depositDeducted).toFixed(2)),
            AccountCode: mapping?.salesAccountCode || "200",
            TaxType: taxType,
          },
        ]
      : [];

  const payload = {
    Invoices: [
      {
        Type: "ACCREC",
        Contact: {
          Name: preview.xeroContactName,
          ...(preview.xeroContactEmail ? { EmailAddress: preview.xeroContactEmail } : {}),
        },
        Date: normalizeDate(preview.invoiceDate),
        DueDate: normalizeDate(preview.dueDate),
        InvoiceNumber: preview.invoiceNumber,
        Reference: reference,
        LineAmountTypes: lineAmountTypes,
        Status: "AUTHORISED",
        LineItems: [...baseLineItems, ...depositLine],
      },
    ],
  };
  const hash = payloadHash(payload);
  const idem = idempotencyKeyForSync(reference, hash);

  const [existingSync] = await db
    .select()
    .from(xeroInvoiceSyncs)
    .where(
      and(
        eq(xeroInvoiceSyncs.organizationId, organizationId),
        eq(xeroInvoiceSyncs.externalReference, reference)
      )
    )
    .limit(1);

  const [exportRow] = await db
    .select()
    .from(xeroInvoiceExports)
    .where(and(eq(xeroInvoiceExports.organizationId, organizationId), eq(xeroInvoiceExports.eventId, eventId)))
    .limit(1);

  let syncRow = existingSync;
  if (!syncRow) {
    const [created] = await db
      .insert(xeroInvoiceSyncs)
      .values({
        organizationId,
        connectionId: connection.id,
        locationId: targetLocationId,
        eventId,
        quoteId: approvedQuoteId,
        localInvoiceId: exportRow?.id || null,
        localInvoiceNumber: preview.invoiceNumber,
        externalReference: reference,
        status: "syncing",
        syncAttempts: 0,
        payloadHash: hash,
        idempotencyKey: idem,
        payloadJson: JSON.stringify(payload),
        approvedByUserId: params.userId || null,
      } as any)
      .returning();
    syncRow = created;
  } else {
    await db
      .update(xeroInvoiceSyncs)
      .set({
        payloadHash: hash,
        idempotencyKey: idem,
        payloadJson: JSON.stringify(payload),
        status: syncRow.status === "synced" ? "synced" : "syncing",
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroInvoiceSyncs.id, syncRow.id));
  }

  if (syncRow.status === "synced" && syncRow.xeroInvoiceId) {
    return { sync: syncRow, replayed: true };
  }

  if (syncRow.status === "reconcile_required") {
    const reconciled = await reconcileSyncByReference({ organizationId, syncId: syncRow.id });
    if (reconciled.reconciled) {
      const [updated] = await db.select().from(xeroInvoiceSyncs).where(eq(xeroInvoiceSyncs.id, syncRow.id)).limit(1);
      return { sync: updated, reconciled: true };
    }
  }

  const attemptNumber = (Number(syncRow.syncAttempts) || 0) + 1;
  const [attempt] = await db
    .insert(xeroSyncAttempts)
    .values({
      syncId: syncRow.id,
      attemptNumber,
      idempotencyKey: idem,
      requestUrl: "/Invoices",
      method: "POST",
      status: "pending",
      requestJson: JSON.stringify(payload),
    } as any)
    .returning();

  try {
    const response = await xeroApiRequest({
      organizationId,
      method: "POST",
      path: "/Invoices?summarizeErrors=false&unitdp=4",
      body: payload,
      idempotencyKey: idem,
      timeoutMs: 25000,
    });
    const parsed = parseXeroInvoiceResponse(response.body);
    const hasValidationErrors = Array.isArray(response.body?.Invoices)
      ? response.body.Invoices.some((invoice: any) => Array.isArray(invoice.ValidationErrors) && invoice.ValidationErrors.length > 0)
      : false;
    const ok = response.status >= 200 && response.status < 300 && !!parsed.invoiceId && !hasValidationErrors;

    await db
      .update(xeroSyncAttempts)
      .set({
        status: ok ? "succeeded" : "failed",
        httpStatus: response.status,
        responseJson: JSON.stringify(response.body || {}),
        errorMessage: ok ? null : "Xero returned validation or incomplete response",
        completedAt: new Date(),
      } as any)
      .where(eq(xeroSyncAttempts.id, attempt.id));

    await db
      .update(xeroInvoiceSyncs)
      .set({
        status: ok ? "synced" : "failed",
        syncAttempts: attemptNumber,
        xeroInvoiceId: parsed.invoiceId,
        xeroInvoiceNumber: parsed.invoiceNumber,
        lastHttpStatus: response.status,
        lastError: ok ? null : "Xero returned validation or incomplete response",
        resultJson: JSON.stringify(response.body || {}),
        syncedAt: ok ? new Date() : null,
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroInvoiceSyncs.id, syncRow.id));

    await db
      .update(xeroConnections)
      .set({ lastSyncAt: new Date(), updatedAt: new Date() } as any)
      .where(eq(xeroConnections.id, connection.id));

    const [updated] = await db.select().from(xeroInvoiceSyncs).where(eq(xeroInvoiceSyncs.id, syncRow.id)).limit(1);
    return { sync: updated, attempted: true };
  } catch (error) {
    const ambiguous = isAmbiguousSyncFailure(error);
    await db
      .update(xeroSyncAttempts)
      .set({
        status: ambiguous ? "unknown" : "failed",
        errorMessage: String((error as Error)?.message || "Xero sync failed"),
        completedAt: new Date(),
      } as any)
      .where(eq(xeroSyncAttempts.id, attempt.id));

    await db
      .update(xeroInvoiceSyncs)
      .set({
        status: ambiguous ? "reconcile_required" : "failed",
        syncAttempts: attemptNumber,
        lastError: String((error as Error)?.message || "Xero sync failed"),
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroInvoiceSyncs.id, syncRow.id));
    throw error;
  }
}

export async function listXeroReconciliationRecords(params: {
  organizationId: string;
  statuses?: string[];
}) {
  const allRows = await db
    .select()
    .from(xeroInvoiceSyncs)
    .where(eq(xeroInvoiceSyncs.organizationId, params.organizationId))
    .orderBy(desc(xeroInvoiceSyncs.updatedAt))
    .limit(200);

  const rows =
    params.statuses && params.statuses.length > 0
      ? allRows.filter((row) => params.statuses!.includes(String(row.status)))
      : allRows;
  const syncIds = rows.map((row) => row.id);
  const attempts =
    syncIds.length === 0
      ? []
      : await db
          .select()
          .from(xeroSyncAttempts)
          .where(inArray(xeroSyncAttempts.syncId, syncIds))
          .orderBy(desc(xeroSyncAttempts.startedAt));
  return {
    records: rows,
    attempts,
  };
}

export async function retryXeroSync(params: {
  organizationId: string;
  syncId: string;
  userId?: string | null;
}) {
  const [sync] = await db
    .select()
    .from(xeroInvoiceSyncs)
    .where(and(eq(xeroInvoiceSyncs.id, params.syncId), eq(xeroInvoiceSyncs.organizationId, params.organizationId)))
    .limit(1);
  if (!sync) throw new Error("Sync record not found");

  if (sync.status === "synced") return { sync, replayed: true };
  if (sync.status === "reconcile_required") {
    const reconciled = await reconcileSyncByReference({
      organizationId: params.organizationId,
      syncId: sync.id,
    });
    if (reconciled.reconciled) {
      const [updated] = await db.select().from(xeroInvoiceSyncs).where(eq(xeroInvoiceSyncs.id, sync.id)).limit(1);
      return { sync: updated, reconciled: true };
    }
  }

  const payload = parseJsonSafe<Record<string, unknown>>(sync.payloadJson, {});
  const attemptNumber = (Number(sync.syncAttempts) || 0) + 1;
  const [attempt] = await db
    .insert(xeroSyncAttempts)
    .values({
      syncId: sync.id,
      attemptNumber,
      idempotencyKey: sync.idempotencyKey,
      requestUrl: "/Invoices",
      method: "POST",
      status: "pending",
      requestJson: JSON.stringify(payload),
    } as any)
    .returning();

  try {
    const response = await xeroApiRequest({
      organizationId: params.organizationId,
      method: "POST",
      path: "/Invoices?summarizeErrors=false&unitdp=4",
      body: payload,
      idempotencyKey: sync.idempotencyKey,
      timeoutMs: 25000,
    });
    const parsed = parseXeroInvoiceResponse(response.body);
    const ok = response.status >= 200 && response.status < 300 && !!parsed.invoiceId;
    await db
      .update(xeroSyncAttempts)
      .set({
        status: ok ? "succeeded" : "failed",
        httpStatus: response.status,
        responseJson: JSON.stringify(response.body || {}),
        errorMessage: ok ? null : "Retry failed with provider validation/response",
        completedAt: new Date(),
      } as any)
      .where(eq(xeroSyncAttempts.id, attempt.id));
    await db
      .update(xeroInvoiceSyncs)
      .set({
        status: ok ? "synced" : "failed",
        syncAttempts: attemptNumber,
        xeroInvoiceId: parsed.invoiceId,
        xeroInvoiceNumber: parsed.invoiceNumber,
        lastHttpStatus: response.status,
        lastError: ok ? null : "Retry failed with provider validation/response",
        resultJson: JSON.stringify(response.body || {}),
        syncedAt: ok ? new Date() : null,
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroInvoiceSyncs.id, sync.id));
    const [updated] = await db.select().from(xeroInvoiceSyncs).where(eq(xeroInvoiceSyncs.id, sync.id)).limit(1);
    return { sync: updated };
  } catch (error) {
    const ambiguous = isAmbiguousSyncFailure(error);
    await db
      .update(xeroSyncAttempts)
      .set({
        status: ambiguous ? "unknown" : "failed",
        errorMessage: String((error as Error)?.message || "Retry failed"),
        completedAt: new Date(),
      } as any)
      .where(eq(xeroSyncAttempts.id, attempt.id));
    await db
      .update(xeroInvoiceSyncs)
      .set({
        status: ambiguous ? "reconcile_required" : "failed",
        syncAttempts: attemptNumber,
        lastError: String((error as Error)?.message || "Retry failed"),
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroInvoiceSyncs.id, sync.id));
    throw error;
  }
}

export async function reconcileXeroSync(params: {
  organizationId: string;
  syncId: string;
}) {
  return reconcileSyncByReference(params);
}

export async function createCreditNoteDraft(params: {
  organizationId: string;
  syncId: string;
  locationId?: string | null;
  reason: string;
  amount: number;
  creditDate?: string;
}) {
  const [sync] = await db
    .select()
    .from(xeroInvoiceSyncs)
    .where(and(eq(xeroInvoiceSyncs.id, params.syncId), eq(xeroInvoiceSyncs.organizationId, params.organizationId)))
    .limit(1);
  if (!sync) throw new Error("Sync record not found");
  if (!sync.xeroInvoiceId) throw new Error("Original Xero invoice is not synced yet");
  const [row] = await db
    .insert(xeroCreditNotes)
    .values({
      organizationId: params.organizationId,
      syncId: sync.id,
      locationId: params.locationId || sync.locationId,
      status: "draft_review",
      reason: params.reason,
      amount: Number(params.amount).toFixed(2),
      creditDate: params.creditDate ? new Date(params.creditDate) : new Date(),
    } as any)
    .returning();
  return row;
}

export async function reviewAndSyncCreditNote(params: {
  organizationId: string;
  creditNoteId: string;
  reviewedByUserId?: string | null;
  approved: boolean;
}) {
  const [credit] = await db
    .select()
    .from(xeroCreditNotes)
    .where(and(eq(xeroCreditNotes.id, params.creditNoteId), eq(xeroCreditNotes.organizationId, params.organizationId)))
    .limit(1);
  if (!credit) throw new Error("Credit note not found");
  if (!params.approved) {
    const [updated] = await db
      .update(xeroCreditNotes)
      .set({
        status: "review_rejected",
        reviewedByUserId: params.reviewedByUserId || null,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroCreditNotes.id, credit.id))
      .returning();
    return updated;
  }

  const [sync] = await db
    .select()
    .from(xeroInvoiceSyncs)
    .where(and(eq(xeroInvoiceSyncs.id, credit.syncId), eq(xeroInvoiceSyncs.organizationId, params.organizationId)))
    .limit(1);
  if (!sync || !sync.xeroInvoiceId) throw new Error("Linked sync invoice is unavailable");

  const syncPayload = parseJsonSafe<any>(sync.payloadJson, {});
  const contact = syncPayload?.Invoices?.[0]?.Contact || {};
  const creditPayload = {
    CreditNotes: [
      {
        Type: "ACCRECCREDIT",
        Contact: contact,
        Date: normalizeDate(credit.creditDate?.toISOString()),
        Reference: `CN-${sync.externalReference}`,
        LineAmountTypes: syncPayload?.Invoices?.[0]?.LineAmountTypes || "Exclusive",
        LineItems: [
          {
            Description: credit.reason,
            Quantity: 1,
            UnitAmount: Number(credit.amount),
            AccountCode: "200",
            TaxType: "OUTPUT2",
          },
        ],
        Status: "AUTHORISED",
      },
    ],
  };
  const creditIdem = `ccp-credit-${createHash("sha1")
    .update(`${credit.id}:${sync.externalReference}:${credit.amount}`)
    .digest("hex")
    .slice(0, 40)}`;
  const creditResponse = await xeroApiRequest({
    organizationId: params.organizationId,
    method: "POST",
    path: "/CreditNotes?summarizeErrors=false&unitdp=4",
    body: creditPayload,
    idempotencyKey: creditIdem,
  });
  if (!(creditResponse.status >= 200 && creditResponse.status < 300)) {
    const [failed] = await db
      .update(xeroCreditNotes)
      .set({
        status: "failed",
        lastError: `Credit note create failed (${creditResponse.status})`,
        reviewedByUserId: params.reviewedByUserId || null,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      } as any)
      .where(eq(xeroCreditNotes.id, credit.id))
      .returning();
    return failed;
  }
  const creditNote = Array.isArray(creditResponse.body?.CreditNotes)
    ? creditResponse.body.CreditNotes[0]
    : null;
  const xeroCreditNoteId = creditNote?.CreditNoteID || null;
  const xeroCreditNoteNumber = creditNote?.CreditNoteNumber || null;

  let allocationResult: any = null;
  let allocationStatus = "pending";
  if (xeroCreditNoteId) {
    const allocationPayload = {
      Allocations: [
        {
          Invoice: { InvoiceID: sync.xeroInvoiceId },
          Amount: Number(credit.amount),
          Date: normalizeDate(credit.creditDate?.toISOString()),
        },
      ],
    };
    const allocationResponse = await xeroApiRequest({
      organizationId: params.organizationId,
      method: "PUT",
      path: `/CreditNotes/${xeroCreditNoteId}/Allocations?summarizeErrors=false`,
      body: allocationPayload,
      idempotencyKey: `${creditIdem}-alloc`,
    });
    allocationResult = allocationResponse.body;
    allocationStatus = allocationResponse.status >= 200 && allocationResponse.status < 300 ? "allocated" : "failed";
  }

  const [updated] = await db
    .update(xeroCreditNotes)
    .set({
      status: allocationStatus === "allocated" ? "synced" : "failed",
      allocationStatus,
      xeroCreditNoteId,
      xeroCreditNoteNumber,
      allocationJson: JSON.stringify(allocationResult || {}),
      reviewedByUserId: params.reviewedByUserId || null,
      reviewedAt: new Date(),
      lastError: allocationStatus === "failed" ? "Credit note allocation failed" : null,
      updatedAt: new Date(),
    } as any)
    .where(eq(xeroCreditNotes.id, credit.id))
    .returning();
  return updated;
}

export async function listCreditNotes(params: {
  organizationId: string;
  syncId?: string;
}) {
  if (params.syncId) {
    return db
      .select()
      .from(xeroCreditNotes)
      .where(and(eq(xeroCreditNotes.organizationId, params.organizationId), eq(xeroCreditNotes.syncId, params.syncId)))
      .orderBy(desc(xeroCreditNotes.updatedAt));
  }
  return db
    .select()
    .from(xeroCreditNotes)
    .where(eq(xeroCreditNotes.organizationId, params.organizationId))
    .orderBy(desc(xeroCreditNotes.updatedAt))
    .limit(200);
}
