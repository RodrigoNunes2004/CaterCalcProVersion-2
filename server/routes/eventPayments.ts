import { Router } from "express";
import {
  getEventPaymentSummary,
  recordManualPayment,
  generateStripePaymentLinkOrCheckout,
  processStripeWebhookEvent,
  scheduleOrUpdateEventReminders,
} from "../services/eventPaymentService.js";
import { db } from "../storage.js";
import { events, eventPayments } from "../../shared/schema.js";
import { eq } from "drizzle-orm";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { requirePlan } from "../middleware/plan.js";

const router = Router();

function getOrgId(req: AuthRequest): string {
  return (
    req.auth?.organizationId ||
    (req.headers["x-organization-id"] as string) ||
    "00000000-0000-0000-0000-000000000001"
  );
}

router.get(
  "/events/:eventId/payments",
  authMiddleware,
  requireBillingAccess,
  async (req: AuthRequest, res) => {
    try {
      const orgId = getOrgId(req);
      const eventId = req.params.eventId;
      const summary = await getEventPaymentSummary(orgId, eventId);
      res.json(summary);
    } catch (err: any) {
      console.error("Error getting event payments:", err);
      res.status(500).json({ error: err.message || "Failed to fetch event payments" });
    }
  }
);

router.post(
  "/events/:eventId/payments",
  authMiddleware,
  requireBillingAccess,
  async (req: AuthRequest, res) => {
    try {
      const orgId = getOrgId(req);
      const eventId = req.params.eventId;
      const { amount, paymentType, quoteId, dueDate, paidAt, notes, clientName, clientEmail } =
        req.body;

      if (!amount || isNaN(Number(amount))) {
        return res.status(400).json({ error: "Valid payment amount is required" });
      }

      const payment = await recordManualPayment(orgId, eventId, {
        quoteId,
        amount: parseFloat(amount),
        paymentType: paymentType || "manual_deposit",
        dueDate,
        paidAt,
        notes,
        clientName,
        clientEmail,
        recordedByUserId: req.auth?.userId,
        recordedByName: req.auth?.email || "Staff",
      });

      const summary = await getEventPaymentSummary(orgId, eventId);
      if (summary.quoteNumber) {
        const [eventRow] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
        if (eventRow) {
          await scheduleOrUpdateEventReminders(
            orgId,
            eventId,
            clientEmail || summary.payments.find((p) => p.clientEmail)?.clientEmail || "",
            eventRow.eventDate,
            summary.quoteTotalInclGst,
            summary.outstandingBalance
          );
        }
      }

      res.json({ success: true, payment, summary });
    } catch (err: any) {
      console.error("Error recording manual payment:", err);
      res.status(500).json({ error: err.message || "Failed to record payment" });
    }
  }
);

router.post(
  "/events/:eventId/payments/stripe-link",
  authMiddleware,
  requireBillingAccess,
  requirePlan("pro"),
  async (req: AuthRequest, res) => {
    try {
      const orgId = getOrgId(req);
      const eventId = req.params.eventId;
      const { amount, description, clientEmail } = req.body;

      if (!amount || isNaN(Number(amount))) {
        return res.status(400).json({ error: "Valid amount is required for payment link" });
      }

      const { paymentUrl, sessionId } = await generateStripePaymentLinkOrCheckout(
        orgId,
        eventId,
        parseFloat(amount),
        description || "Catering Event Balance Payment",
        clientEmail
      );

      res.json({ success: true, paymentUrl, sessionId });
    } catch (err: any) {
      console.error("Error generating Stripe payment link:", err);
      res.status(500).json({ error: err.message || "Failed to generate Stripe payment link" });
    }
  }
);

router.get(
  "/events/:eventId/payments/stripe-sandbox-pay",
  authMiddleware,
  requireBillingAccess,
  async (req: AuthRequest, res) => {
    try {
      const sessionId = req.query.sessionId as string;
      if (sessionId) {
        const pending = await db
          .select()
          .from(eventPayments)
          .where(eq(eventPayments.stripeCheckoutSessionId, sessionId))
          .limit(1);

        if (pending.length > 0) {
          const p = pending[0];
          await db
            .update(eventPayments)
            .set({
              status: "completed",
              stripePaymentIntentId: `pi_sandbox_${Math.random().toString(36).substring(2, 10)}`,
              stripeEventId: `evt_sandbox_${Date.now()}`,
              paidAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(eventPayments.id, p.id));

          return res.send(`
            <html><body style="font-family:sans-serif; text-align:center; padding:50px;">
              <h2>Payment Successful (Sandbox)</h2>
              <p>Payment of NZ$${p.amount} was recorded.</p>
              <a href="/events">Return to CaterCalc Pro</a>
            </body></html>
          `);
        }
      }
      res.status(404).send("Payment session not found or already completed.");
    } catch (err: any) {
      res.status(500).send(`Sandbox payment error: ${err.message}`);
    }
  }
);

router.post("/webhooks/stripe", async (req, res) => {
  try {
    const rawEvent = req.body;
    const result = await processStripeWebhookEvent(rawEvent);
    res.json(result);
  } catch (err: any) {
    console.error("Webhook processing error:", err);
    res.status(400).json({ error: err.message || "Webhook processing failed" });
  }
});

export default router;
