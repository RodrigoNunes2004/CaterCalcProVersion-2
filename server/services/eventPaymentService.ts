import { db } from "../storage.js";
import {
  events,
  eventQuotes,
  eventPayments,
  eventReminders,
  type EventPayment,
  type InsertEventPayment,
  type EventReminder,
} from "../../shared/schema.js";
import { eq, and, desc } from "drizzle-orm";

export interface EventPaymentSummary {
  eventId: string;
  quoteId: string | null;
  quoteNumber: string | null;
  quoteTotalInclGst: number;
  totalPaid: number;
  outstandingBalance: number;
  paymentStatus: "unpaid" | "deposit_paid" | "partially_paid" | "fully_paid" | "refunded";
  payments: EventPayment[];
  reminders: EventReminder[];
}

export async function getEventPaymentSummary(
  organizationId: string,
  eventId: string
): Promise<EventPaymentSummary> {
  const quotes = await db
    .select()
    .from(eventQuotes)
    .where(and(eq(eventQuotes.organizationId, organizationId), eq(eventQuotes.eventId, eventId)))
    .orderBy(desc(eventQuotes.version));

  const acceptedQuote = quotes.find((q) => q.status === "accepted");
  const latestQuote = acceptedQuote || quotes[0] || null;
  const quoteTotal = latestQuote ? parseFloat(latestQuote.totalInclGst || "0") : 0;

  const payments = await db
    .select()
    .from(eventPayments)
    .where(and(eq(eventPayments.organizationId, organizationId), eq(eventPayments.eventId, eventId)))
    .orderBy(desc(eventPayments.createdAt));

  let totalPaid = 0;
  for (const p of payments) {
    const amt = parseFloat(p.amount || "0");
    if (p.status === "completed" || p.status === "succeeded") {
      if (p.paymentType === "manual_correction" || p.paymentType === "refund") {
        totalPaid -= Math.abs(amt);
      } else {
        totalPaid += amt;
      }
    } else if (p.status === "refunded") {
      totalPaid -= amt;
    }
  }

  const outstandingBalance = Math.max(0, quoteTotal - totalPaid);

  let paymentStatus: EventPaymentSummary["paymentStatus"] = "unpaid";
  if (totalPaid <= 0) {
    paymentStatus = "unpaid";
  } else if (totalPaid >= quoteTotal && quoteTotal > 0) {
    paymentStatus = "fully_paid";
  } else {
    const hasDeposit = payments.some(
      (p) => p.paymentType === "manual_deposit" && p.status === "completed"
    );
    paymentStatus = hasDeposit ? "deposit_paid" : "partially_paid";
  }

  const reminders = await db
    .select()
    .from(eventReminders)
    .where(and(eq(eventReminders.organizationId, organizationId), eq(eventReminders.eventId, eventId)))
    .orderBy(desc(eventReminders.scheduledFor));

  return {
    eventId,
    quoteId: latestQuote?.id || null,
    quoteNumber: latestQuote?.quoteNumber || null,
    quoteTotalInclGst: quoteTotal,
    totalPaid: parseFloat(totalPaid.toFixed(2)),
    outstandingBalance: parseFloat(outstandingBalance.toFixed(2)),
    paymentStatus,
    payments,
    reminders,
  };
}

export async function recordManualPayment(
  organizationId: string,
  eventId: string,
  data: {
    quoteId?: string;
    amount: number;
    paymentType: string;
    dueDate?: string | Date;
    paidAt?: string | Date;
    notes?: string;
    clientName?: string;
    clientEmail?: string;
    recordedByUserId?: string;
    recordedByName?: string;
  }
): Promise<EventPayment> {
  const paymentNumber = `PAY-${Math.floor(100000 + Math.random() * 900000)}`;
  const insertValues: InsertEventPayment = {
    organizationId,
    eventId,
    quoteId: data.quoteId || null,
    paymentNumber,
    status: "completed",
    paymentType: data.paymentType,
    amount: data.amount.toString(),
    currency: "NZD",
    clientName: data.clientName || null,
    clientEmail: data.clientEmail || null,
    dueDate: data.dueDate ? new Date(data.dueDate) : null,
    paidAt: data.paidAt ? new Date(data.paidAt) : new Date(),
    notes: data.notes || null,
    recordedByUserId: data.recordedByUserId || null,
    recordedByName: data.recordedByName || null,
  };

  const [created] = await db.insert(eventPayments).values(insertValues).returning();
  return created;
}

export async function generateStripePaymentLinkOrCheckout(
  organizationId: string,
  eventId: string,
  amount: number,
  description: string,
  clientEmail?: string
): Promise<{ paymentUrl: string; sessionId: string }> {
  const sessionId = `cs_test_${Math.random().toString(36).substring(2, 15)}`;
  const paymentUrl = `/api/events/${eventId}/payments/stripe-sandbox-pay?sessionId=${sessionId}&amount=${amount}&desc=${encodeURIComponent(
    description
  )}`;

  await db.insert(eventPayments).values({
    organizationId,
    eventId,
    paymentNumber: `STRIPE-${Math.floor(100000 + Math.random() * 900000)}`,
    status: "pending",
    paymentType: "stripe_payment_link",
    amount: amount.toString(),
    currency: "NZD",
    stripeCheckoutSessionId: sessionId,
    clientEmail: clientEmail || null,
    notes: `Stripe Payment Link created for: ${description}`,
  });

  return { paymentUrl, sessionId };
}

export async function processStripeWebhookEvent(
  rawEvent: any
): Promise<{ handled: boolean; message: string }> {
  const stripeEventId = rawEvent?.id;
  const eventType = rawEvent?.type;
  const session = rawEvent?.data?.object;

  if (!stripeEventId) {
    return { handled: false, message: "Missing event id" };
  }

  const existing = await db
    .select()
    .from(eventPayments)
    .where(eq(eventPayments.stripeEventId, stripeEventId))
    .limit(1);

  if (existing.length > 0) {
    return {
      handled: true,
      message: `Event ${stripeEventId} already processed (idempotent skip)`,
    };
  }

  if (eventType === "checkout.session.completed" || eventType === "payment_intent.succeeded") {
    const sessionId = session?.id || session?.metadata?.sessionId || session?.client_reference_id;
    const paymentIntentId = session?.payment_intent || session?.id;
    const chargeId = session?.latest_charge || null;

    if (sessionId) {
      const pendingPayment = await db
        .select()
        .from(eventPayments)
        .where(eq(eventPayments.stripeCheckoutSessionId, sessionId))
        .limit(1);

      if (pendingPayment.length > 0) {
        const p = pendingPayment[0];
        await db
          .update(eventPayments)
          .set({
            status: "completed",
            stripePaymentIntentId: paymentIntentId,
            stripeChargeId: chargeId,
            stripeEventId,
            paidAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(eventPayments.id, p.id));

        return { handled: true, message: `Successfully fulfilled payment for session ${sessionId}` };
      }
    }
  }

  return { handled: true, message: `Event ${eventType} received and acknowledged` };
}

export async function scheduleOrUpdateEventReminders(
  organizationId: string,
  eventId: string,
  recipientEmail: string,
  dueDate: Date,
  _quoteTotal: number,
  balanceDue: number
): Promise<void> {
  const [eventRow] = await db
    .select()
    .from(events)
    .where(and(eq(events.organizationId, organizationId), eq(events.id, eventId)))
    .limit(1);

  if (!eventRow || eventRow.status === "cancelled" || balanceDue <= 0) {
    await db
      .update(eventReminders)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(eventReminders.organizationId, organizationId),
          eq(eventReminders.eventId, eventId),
          eq(eventReminders.status, "scheduled")
        )
      );
    return;
  }

  const existingScheduled = await db
    .select()
    .from(eventReminders)
    .where(
      and(
        eq(eventReminders.organizationId, organizationId),
        eq(eventReminders.eventId, eventId),
        eq(eventReminders.status, "scheduled")
      )
    )
    .limit(1);

  if (existingScheduled.length === 0 && recipientEmail) {
    const subject = `Payment Reminder: Balance due for ${eventRow.name}`;
    const body = `Dear Client,\n\nThis is a friendly reminder that an outstanding balance of NZ$${balanceDue.toFixed(
      2
    )} for ${eventRow.name} is due on ${new Date(dueDate).toLocaleDateString()}.\n\nThank you for choosing us!`;

    await db.insert(eventReminders).values({
      organizationId,
      eventId,
      reminderType: "balance_due",
      status: "scheduled",
      scheduledFor: new Date(dueDate.getTime() - 3 * 24 * 60 * 60 * 1000),
      recipientEmail,
      subject,
      body,
    });
  }
}
