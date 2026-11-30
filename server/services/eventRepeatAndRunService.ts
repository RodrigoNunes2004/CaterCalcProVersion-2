import { db } from "../storage.js";
import {
  events,
  eventRecipes,
  eventCostItems,
  eventDriverRuns,
  eventDriverRunStops,
  type Event,
  type InsertEvent,
  type EventDriverRun,
  type EventDriverRunStop,
} from "../../shared/schema.js";
import { eq, and, desc } from "drizzle-orm";

export async function duplicateEventAsDraft(
  organizationId: string,
  eventId: string,
  newEventName?: string,
  newEventDate?: string | Date
): Promise<Event> {
  const [sourceEvent] = await db
    .select()
    .from(events)
    .where(and(eq(events.organizationId, organizationId), eq(events.id, eventId)))
    .limit(1);

  if (!sourceEvent) {
    throw new Error("Source event not found");
  }

  const targetName = newEventName || `Copy of ${sourceEvent.name}`;
  const targetDate = newEventDate
    ? new Date(newEventDate)
    : new Date(sourceEvent.eventDate.getTime() + 7 * 24 * 60 * 60 * 1000);

  const insertValues: InsertEvent = {
    organizationId,
    name: targetName,
    description: sourceEvent.description,
    eventType: sourceEvent.eventType,
    eventDate: targetDate,
    guestCount: sourceEvent.guestCount,
    venue: sourceEvent.venue,
    menuId: sourceEvent.menuId,
    budgetPercentage: sourceEvent.budgetPercentage,
    status: "planning",
  };

  const [newDraftEvent] = await db.insert(events).values(insertValues).returning();

  const sourceRecipes = await db.select().from(eventRecipes).where(eq(eventRecipes.eventId, eventId));
  for (const r of sourceRecipes) {
    await db.insert(eventRecipes).values({
      eventId: newDraftEvent.id,
      recipeId: r.recipeId,
      plannedServings: r.plannedServings,
      notes: r.notes,
    });
  }

  const sourceCostItems = await db
    .select()
    .from(eventCostItems)
    .where(and(eq(eventCostItems.organizationId, organizationId), eq(eventCostItems.eventId, eventId)));

  for (const c of sourceCostItems) {
    await db.insert(eventCostItems).values({
      organizationId,
      eventId: newDraftEvent.id,
      category: c.category,
      name: c.name,
      description: c.description,
      quantity: c.quantity,
      unit: c.unit,
      internalUnitCost: c.internalUnitCost,
      pricingMode: c.pricingMode,
      clientUnitPrice: c.clientUnitPrice,
      showOnQuote: c.showOnQuote,
      notes: c.notes,
    });
  }

  return newDraftEvent;
}

export async function getDriverRunsForDate(
  organizationId: string,
  _dateStr?: string
): Promise<EventDriverRun[]> {
  const runs = await db
    .select()
    .from(eventDriverRuns)
    .where(eq(eventDriverRuns.organizationId, organizationId))
    .orderBy(desc(eventDriverRuns.runDate));
  return runs;
}

export async function createDriverRunSheet(
  organizationId: string,
  title: string,
  runDate: string | Date,
  driverName?: string,
  eventIds?: string[]
): Promise<EventDriverRun> {
  const [run] = await db
    .insert(eventDriverRuns)
    .values({
      organizationId,
      runDate: new Date(runDate),
      title,
      driverName: driverName || null,
      status: "scheduled",
    })
    .returning();

  if (Array.isArray(eventIds) && eventIds.length > 0) {
    let order = 1;
    for (const eventId of eventIds) {
      const [ev] = await db
        .select()
        .from(events)
        .where(and(eq(events.organizationId, organizationId), eq(events.id, eventId)))
        .limit(1);

      if (ev) {
        const recs = await db.select().from(eventRecipes).where(eq(eventRecipes.eventId, eventId));
        const itemsSummary = recs.map((r) => `${r.plannedServings}x Recipe item`).slice(0, 5);

        await db.insert(eventDriverRunStops).values({
          organizationId,
          runId: run.id,
          eventId: ev.id,
          stopOrder: order++,
          timeWindow: "11:00 AM - 12:00 PM",
          deliveryAddress: ev.venue || "Delivery Address TBD",
          contactName: "Event Contact",
          contactPhone: "+64 21 000 0000",
          dropOffNotes: `Deliver to ${ev.name}. Guest count: ${ev.guestCount}`,
          status: "pending",
          itemsSummaryJson: JSON.stringify(itemsSummary),
        });
      }
    }
  }

  return run;
}

export async function updateDriverStopStatus(
  organizationId: string,
  stopId: string,
  status: string,
  deliveredByName?: string
): Promise<EventDriverRunStop> {
  const updateValues: any = { status };
  if (status === "delivered") {
    updateValues.deliveredAt = new Date();
    updateValues.deliveredByName = deliveredByName || "Driver";
  }

  const [updated] = await db
    .update(eventDriverRunStops)
    .set(updateValues)
    .where(and(eq(eventDriverRunStops.organizationId, organizationId), eq(eventDriverRunStops.id, stopId)))
    .returning();

  return updated;
}
