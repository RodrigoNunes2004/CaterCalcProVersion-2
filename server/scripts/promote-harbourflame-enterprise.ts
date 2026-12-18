/**
 * One-off: promote Harbour & Flame demo owner org to enterprise for local testing.
 */
import { eq } from "drizzle-orm";
import { db } from "../storage.js";
import { organizations, users } from "../../shared/schema.js";

const EMAIL = "owner@harbourflame.example";

async function main() {
  const [user] = await db.select().from(users).where(eq(users.email, EMAIL)).limit(1);
  if (!user) {
    throw new Error(`User not found: ${EMAIL}`);
  }

  const [org] = await db
    .update(organizations)
    .set({
      plan: "enterprise",
      planTier: "enterprise",
      subscriptionStatus: "active",
      billingEmail: EMAIL,
      stripePriceId: "price_demo_enterprise_nzd",
      subscriptionCurrentPeriodEnd: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(),
    } as any)
    .where(eq(organizations.id, user.organizationId))
    .returning();

  console.log(
    JSON.stringify(
      {
        email: user.email,
        organizationId: user.organizationId,
        plan: org?.plan,
        planTier: org?.planTier,
        subscriptionStatus: org?.subscriptionStatus,
      },
      null,
      2
    )
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
