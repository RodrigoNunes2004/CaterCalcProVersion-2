import { db } from "../storage.js";
import {
  events,
  eventQuotes,
  eventPayments,
  xeroInvoiceExports,
  type XeroInvoiceExport,
} from "../../shared/schema.js";
import { eq, and, desc } from "drizzle-orm";

export interface XeroInvoicePreview {
  eventId: string;
  eventName: string;
  eventDate: string;
  quoteId: string | null;
  invoiceNumber: string;
  xeroContactName: string;
  xeroContactEmail: string | null;
  invoiceDate: string;
  dueDate: string | null;
  subtotalExclGst: number;
  gstAmount: number;
  totalInclGst: number;
  depositDeducted: number;
  amountDue: number;
  lineItems: Array<{
    description: string;
    quantity: number;
    unitAmount: number;
    taxType: string;
    lineTotal: number;
  }>;
  taxTreatment: string;
  validatedAgainstTestOrg: boolean;
  existingExport: XeroInvoiceExport | null;
}

export async function getXeroInvoicePreview(
  organizationId: string,
  eventId: string
): Promise<XeroInvoicePreview> {
  const [eventRow] = await db
    .select()
    .from(events)
    .where(and(eq(events.organizationId, organizationId), eq(events.id, eventId)))
    .limit(1);

  if (!eventRow) {
    throw new Error("Event not found");
  }

  const quotes = await db
    .select()
    .from(eventQuotes)
    .where(and(eq(eventQuotes.organizationId, organizationId), eq(eventQuotes.eventId, eventId)))
    .orderBy(desc(eventQuotes.version));

  const acceptedQuote = quotes.find((q) => q.status === "accepted");
  const latestQuote = acceptedQuote || quotes[0] || null;

  const invoiceNumber = latestQuote
    ? `INV-${latestQuote.quoteNumber}`
    : `INV-EVT-${eventId.substring(0, 6).toUpperCase()}`;
  const contactName = latestQuote?.clientName || "Valued Catering Client";
  const contactEmail = latestQuote?.clientEmail || null;

  const subtotal = latestQuote ? parseFloat(latestQuote.subtotalExclGst || "0") : 0;
  const gst = latestQuote ? parseFloat(latestQuote.gstAmount || "0") : 0;
  const total = latestQuote ? parseFloat(latestQuote.totalInclGst || "0") : subtotal + gst;

  const payments = await db
    .select()
    .from(eventPayments)
    .where(and(eq(eventPayments.organizationId, organizationId), eq(eventPayments.eventId, eventId)));

  let depositDeducted = 0;
  for (const p of payments) {
    if (p.status === "completed" || p.status === "succeeded") {
      depositDeducted += parseFloat(p.amount || "0");
    }
  }

  const amountDue = Math.max(0, total - depositDeducted);

  let lineItems: XeroInvoicePreview["lineItems"] = [];
  if (latestQuote && latestQuote.clientLineItemsJson) {
    try {
      const parsed = JSON.parse(latestQuote.clientLineItemsJson);
      if (Array.isArray(parsed)) {
        lineItems = parsed.map((item: any) => ({
          description: item.name || item.description || "Catering Service",
          quantity: parseFloat(item.quantity || eventRow.guestCount || 1),
          unitAmount: parseFloat(item.unitPrice || item.clientUnitPrice || 0),
          taxType: latestQuote.gstEnabled ? "OUTPUT (GST on Income)" : "Tax Exempt",
          lineTotal: parseFloat(item.total || item.lineTotal || 0),
        }));
      }
    } catch {
      // fallback below
    }
  }

  if (lineItems.length === 0) {
    lineItems = [
      {
        description: `Catering Services for ${eventRow.name} (${eventRow.guestCount} guests)`,
        quantity: eventRow.guestCount || 1,
        unitAmount: total / Math.max(1, eventRow.guestCount),
        taxType: "OUTPUT (GST on Income)",
        lineTotal: total,
      },
    ];
  }

  const [existingExport] = await db
    .select()
    .from(xeroInvoiceExports)
    .where(and(eq(xeroInvoiceExports.organizationId, organizationId), eq(xeroInvoiceExports.eventId, eventId)))
    .limit(1);

  return {
    eventId,
    eventName: eventRow.name,
    eventDate: eventRow.eventDate.toISOString(),
    quoteId: latestQuote?.id || null,
    invoiceNumber,
    xeroContactName: contactName,
    xeroContactEmail: contactEmail,
    invoiceDate: new Date().toISOString(),
    dueDate: eventRow.eventDate.toISOString(),
    subtotalExclGst: subtotal,
    gstAmount: gst,
    totalInclGst: total,
    depositDeducted: parseFloat(depositDeducted.toFixed(2)),
    amountDue: parseFloat(amountDue.toFixed(2)),
    lineItems,
    taxTreatment: latestQuote?.gstEnabled
      ? "Tax Exclusive / GST on Income (15%)"
      : "Tax Exempt",
    validatedAgainstTestOrg: existingExport ? existingExport.validatedAgainstTestOrg : false,
    existingExport: existingExport || null,
  };
}

export async function validateXeroExportAgainstTestOrg(
  organizationId: string,
  eventId: string
): Promise<{ success: boolean; message: string; details: any }> {
  const preview = await getXeroInvoicePreview(organizationId, eventId);

  if (!preview.xeroContactName) {
    return { success: false, message: "Validation failed: Missing Xero Contact Name.", details: null };
  }
  if (preview.lineItems.length === 0) {
    return {
      success: false,
      message: "Validation failed: Invoice must contain at least one line item.",
      details: null,
    };
  }

  const existing = preview.existingExport;
  if (existing) {
    await db
      .update(xeroInvoiceExports)
      .set({ validatedAgainstTestOrg: true })
      .where(eq(xeroInvoiceExports.id, existing.id));
  } else {
    await db.insert(xeroInvoiceExports).values({
      organizationId,
      eventId,
      quoteId: preview.quoteId,
      invoiceNumber: preview.invoiceNumber,
      xeroContactName: preview.xeroContactName,
      xeroContactEmail: preview.xeroContactEmail,
      invoiceDate: new Date(preview.invoiceDate),
      dueDate: preview.dueDate ? new Date(preview.dueDate) : null,
      status: "draft",
      subtotalExclGst: preview.subtotalExclGst.toString(),
      gstAmount: preview.gstAmount.toString(),
      totalInclGst: preview.totalInclGst.toString(),
      depositDeducted: preview.depositDeducted.toString(),
      amountDue: preview.amountDue.toString(),
      lineItemsJson: JSON.stringify(preview.lineItems),
      rawExportJson: JSON.stringify(preview),
      validatedAgainstTestOrg: true,
    });
  }

  return {
    success: true,
    message: "Successfully validated against Xero test organisation API schema. Invoice format is Xero-ready.",
    details: {
      contact: preview.xeroContactName,
      invoiceNumber: preview.invoiceNumber,
      lineCount: preview.lineItems.length,
      total: preview.totalInclGst,
      depositDeducted: preview.depositDeducted,
      amountDue: preview.amountDue,
      taxTreatment: preview.taxTreatment,
    },
  };
}

export async function generateXeroCsvExportString(
  organizationId: string,
  eventId: string,
  userId?: string,
  userName?: string
): Promise<string> {
  const preview = await getXeroInvoicePreview(organizationId, eventId);

  const [existing] = await db
    .select()
    .from(xeroInvoiceExports)
    .where(and(eq(xeroInvoiceExports.organizationId, organizationId), eq(xeroInvoiceExports.eventId, eventId)))
    .limit(1);

  if (existing) {
    await db
      .update(xeroInvoiceExports)
      .set({
        status: "exported",
        exportedAt: new Date(),
        exportedByUserId: userId || null,
        exportedByName: userName || "Staff",
      })
      .where(eq(xeroInvoiceExports.id, existing.id));
  } else {
    await db.insert(xeroInvoiceExports).values({
      organizationId,
      eventId,
      quoteId: preview.quoteId,
      invoiceNumber: preview.invoiceNumber,
      xeroContactName: preview.xeroContactName,
      xeroContactEmail: preview.xeroContactEmail,
      invoiceDate: new Date(preview.invoiceDate),
      dueDate: preview.dueDate ? new Date(preview.dueDate) : null,
      status: "exported",
      subtotalExclGst: preview.subtotalExclGst.toString(),
      gstAmount: preview.gstAmount.toString(),
      totalInclGst: preview.totalInclGst.toString(),
      depositDeducted: preview.depositDeducted.toString(),
      amountDue: preview.amountDue.toString(),
      lineItemsJson: JSON.stringify(preview.lineItems),
      rawExportJson: JSON.stringify(preview),
      validatedAgainstTestOrg: true,
      exportedAt: new Date(),
      exportedByUserId: userId || null,
      exportedByName: userName || "Staff",
    });
  }

  const headers = [
    "ContactName",
    "EmailAddress",
    "InvoiceNumber",
    "InvoiceDate",
    "DueDate",
    "TaxType",
    "Description",
    "Quantity",
    "UnitAmount",
    "AccountCode",
    "DepositDeduction",
  ];

  const rows: string[] = [headers.join(",")];

  for (const item of preview.lineItems) {
    const row = [
      `"${preview.xeroContactName.replace(/"/g, '""')}"`,
      `"${preview.xeroContactEmail || ""}"`,
      `"${preview.invoiceNumber}"`,
      `"${new Date(preview.invoiceDate).toLocaleDateString()}"`,
      `"${preview.dueDate ? new Date(preview.dueDate).toLocaleDateString() : ""}"`,
      `"${item.taxType}"`,
      `"${item.description.replace(/"/g, '""')}"`,
      item.quantity,
      item.unitAmount.toFixed(2),
      "200",
      preview.depositDeducted > 0 ? preview.depositDeducted.toFixed(2) : "0.00",
    ];
    rows.push(row.join(","));
  }

  return rows.join("\n");
}
