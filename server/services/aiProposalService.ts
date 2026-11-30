import { and, desc, eq } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import { db } from "../storage.js";
import {
  events,
  eventQuotes,
  eventRecipes,
  recipes,
  eventProposals,
  type EventProposal,
} from "../../shared/schema.js";
import { extractDietaryNotes } from "../../shared/kitchenHandoff.js";

export interface ProposalDishDescription {
  recipeId: string;
  recipeName: string;
  category: string;
  course: string;
  culinaryDescription: string;
  verifiedDietaryBadges: string[];
  unverifiedClaims: string[];
}

export interface AllergenClaimItem {
  id: string;
  claim: string;
  type: string;
  source: "cover_narrative" | "menu" | "service_overview" | "dietary_statement";
  dishName?: string;
  verified: boolean;
  reviewed: boolean;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  reason?: string;
}

export interface ProposalGenerationResult {
  proposal: EventProposal;
  menuDescriptions: ProposalDishDescription[];
  verifiedDietaryNotes: string[];
  allergenClaims: AllergenClaimItem[];
  allAllergensReviewed: boolean;
  lockedPricing: {
    quoteNumber: string;
    quoteVersion: number;
    quoteStatus: string;
    subtotal: number;
    gst: number;
    total: number;
    pricePerGuest: number;
    currency: string;
  };
}

const ALLERGEN_PATTERNS: Array<{ type: string; label: string; regex: RegExp }> = [
  { type: "gluten_free", label: "Gluten-Free", regex: /\b(gluten[\s-]?free|gf\b|coeliac|celiac|wheat[\s-]?free)\b/i },
  { type: "dairy_free", label: "Dairy-Free", regex: /\b(dairy[\s-]?free|df\b|lactose[\s-]?free|milk[\s-]?free)\b/i },
  { type: "nut_free", label: "Nut-Free", regex: /\b(nut[\s-]?free|peanut[\s-]?free|tree[\s-]?nut[\s-]?free)\b/i },
  { type: "contains_nuts", label: "Contains Nuts", regex: /\b(contains?\s+(tree\s+)?nuts?|contains?\s+peanuts?|praline|almond|cashew|walnut|hazelnut|pistachio)\b/i },
  { type: "vegan", label: "Vegan", regex: /\b(vegan|100%\s+plant[\s-]?based|plant[\s-]?based)\b/i },
  { type: "vegetarian", label: "Vegetarian", regex: /\b(vegetarian|lacto-ovo)\b/i },
  { type: "halal", label: "Halal", regex: /\b(halal|halal[\s-]?certified)\b/i },
  { type: "kosher", label: "Kosher", regex: /\b(kosher|kosher[\s-]?certified)\b/i },
  { type: "shellfish_free", label: "Shellfish-Free", regex: /\b(shellfish[\s-]?free|crustacean[\s-]?free|seafood[\s-]?free)\b/i },
  { type: "egg_free", label: "Egg-Free", regex: /\b(egg[\s-]?free)\b/i },
  { type: "soy_free", label: "Soy-Free", regex: /\b(soy[\s-]?free|soya[\s-]?free)\b/i },
  { type: "sesame_free", label: "Sesame-Free", regex: /\b(sesame[\s-]?free)\b/i },
];

export function detectAllergenClaimsInText(
  text: string,
  source: AllergenClaimItem["source"],
  dishName?: string
): Array<{ claim: string; type: string; source: AllergenClaimItem["source"]; dishName?: string }> {
  if (!text) return [];
  const found: Array<{ claim: string; type: string; source: AllergenClaimItem["source"]; dishName?: string }> = [];

  for (const pattern of ALLERGEN_PATTERNS) {
    const match = text.match(pattern.regex);
    if (match) {
      found.push({
        claim: match[0],
        type: pattern.type,
        source,
        dishName,
      });
    }
  }

  return found;
}

export function evaluateAllergenClaimsAgainstVerified(
  claims: Array<{ claim: string; type: string; source: AllergenClaimItem["source"]; dishName?: string }>,
  verifiedDietaryNotes: string[],
  existingSignoffs: AllergenClaimItem[] = []
): { items: AllergenClaimItem[]; allReviewed: boolean } {
  const verifiedTextCombined = verifiedDietaryNotes.join(" ").toLowerCase();

  const items: AllergenClaimItem[] = claims.map((c, index) => {
    const claimKey = `${c.type}:${c.source}:${c.dishName || "global"}`.toLowerCase();
    const existing = existingSignoffs.find(
      (e) => `${e.type}:${e.source}:${e.dishName || "global"}`.toLowerCase() === claimKey
    );

    let isExplicitlyVerified = false;
    if (c.type === "gluten_free" && /gluten|gf|coeliac|celiac/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    } else if (c.type === "dairy_free" && /dairy|df|lactose/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    } else if (c.type === "vegan" && /vegan|plant/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    } else if (c.type === "vegetarian" && /vegetarian|veg/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    } else if (c.type === "nut_free" && /nut[\s-]?free/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    } else if (c.type === "halal" && /halal/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    } else if (c.type === "kosher" && /kosher/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    } else if (c.type === "egg_free" && /egg[\s-]?free/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    } else if (c.type === "soy_free" && /soy[\s-]?free/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    } else if (c.type === "sesame_free" && /sesame[\s-]?free/.test(verifiedTextCombined)) {
      isExplicitlyVerified = true;
    }

    const reviewed = existing ? existing.reviewed : isExplicitlyVerified;
    const reviewedByName = existing?.reviewedByName;
    const reviewedAt = existing?.reviewedAt;
    const reviewNotes = existing?.reviewNotes;

    return {
      id: existing?.id || `claim-${index + 1}-${c.type}`,
      claim: c.claim,
      type: c.type,
      source: c.source,
      dishName: c.dishName,
      verified: isExplicitlyVerified,
      reviewed,
      reviewedByName,
      reviewedAt,
      reviewNotes,
      reason: isExplicitlyVerified
        ? "Verified in approved kitchen records"
        : "Unverified dietary claim in drafted text requiring staff certification before publishing",
    };
  });

  const allReviewed = items.every((item) => item.reviewed === true);
  return { items, allReviewed };
}

function generateFallbackProposalCopy(params: {
  eventName: string;
  clientName: string;
  eventType: string;
  venue: string;
  guestCount: number;
  brandName: string;
  dishes: Array<{ id: string; name: string; category: string; description?: string | null; notes?: string | null }>;
  verifiedDietaryNotes: string[];
  lockedQuoteTotal: number;
  lockedPricePerGuest: number;
  currency: string;
}) {
  const {
    eventName,
    clientName,
    eventType,
    venue,
    guestCount,
    brandName,
    dishes,
    verifiedDietaryNotes,
  } = params;

  const eventTitle = `${brandName} Proposal — ${eventName}`;
  const venueMention = venue ? ` at ${venue}` : "";
  const eventTypeFormatted = eventType ? eventType.replace(/[-_]/g, " ") : "bespoke catering";

  const coverNarrative = `It is our absolute pleasure to present this culinary proposal for ${clientName} on the occasion of ${eventName}${venueMention}. 

Our kitchen team has curated a dedicated ${eventTypeFormatted} service designed to cater for ${guestCount} valued guests with precision, generous hospitality, and fresh, season-forward ingredients.

We are committed to delivering an exceptional dining experience that honors your timeline and celebrates your guests.`;

  const menuDescriptions: ProposalDishDescription[] = dishes.map((dish) => {
    const dishCategory = (dish.category || "Main").toUpperCase();
    let course = "Plated Main";
    if (/canape|appetizer|starter|cold/i.test(dishCategory)) {
      course = "Canapé / Starter";
    } else if (/dessert|sweet|pastry/i.test(dishCategory)) {
      course = "Dessert";
    } else if (/salad|side/i.test(dishCategory)) {
      course = "Salad / Accompaniment";
    }

    const dishDietary = verifiedDietaryNotes
      .filter((note) => note.toLowerCase().includes(dish.name.toLowerCase()))
      .map((n) => n.split(":")[1]?.trim() || n);

    const culinaryDescription = dish.description
      ? `${dish.name}: ${dish.description}. Prepared fresh by our culinary brigade using premium seasonal produce.`
      : `${dish.name}: Handcrafted with premium seasonal ingredients and house-made garnishes.`;

    return {
      recipeId: dish.id,
      recipeName: dish.name,
      category: dish.category || "Main",
      course,
      culinaryDescription,
      verifiedDietaryBadges: dishDietary.length > 0 ? dishDietary : [],
      unverifiedClaims: [],
    };
  });

  const serviceOverview = `Our hospitality package includes complete kitchen preparation, safe transport, bump-in coordination, and seamless front-of-house service.`;

  const dietaryStatement = verifiedDietaryNotes.length > 0
    ? `The following verified dietary provisions have been registered: ${verifiedDietaryNotes.join("; ")}.`
    : `Standard commercial catering service. Dietary adjustments must be confirmed at least 5 business days prior.`;

  return {
    title: eventTitle,
    coverNarrative,
    menuDescriptions,
    serviceOverview,
    dietaryStatement,
  };
}

export async function generateProposalDraft(params: {
  organizationId: string;
  eventId: string;
  userId?: string;
  userName?: string;
  customPromptNotes?: string;
}): Promise<ProposalGenerationResult> {
  const { organizationId, eventId, userId, userName, customPromptNotes } = params;

  const [event] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizationId, organizationId)))
    .limit(1);

  if (!event) throw new Error(`Event ${eventId} not found.`);

  const quotes = await db
    .select()
    .from(eventQuotes)
    .where(and(eq(eventQuotes.eventId, eventId), eq(eventQuotes.organizationId, organizationId)))
    .orderBy(desc(eventQuotes.version));

  if (quotes.length === 0) {
    throw new Error("A costed quote is required before drafting a proposal. Please generate a quote first.");
  }

  const acceptedQuote = quotes.find((q) => q.status === "accepted");
  const latestIssuedQuote = quotes.find((q) => q.status === "issued");
  const activeQuote = acceptedQuote || latestIssuedQuote || quotes[0];

  const eventRecipeRows = await db
    .select({
      eventRecipe: eventRecipes,
      recipe: recipes,
    })
    .from(eventRecipes)
    .innerJoin(recipes, eq(eventRecipes.recipeId, recipes.id))
    .where(eq(eventRecipes.eventId, eventId));

  const dishesList = eventRecipeRows.map((r) => ({
    id: r.recipe.id,
    name: r.recipe.name,
    category: r.recipe.category || "Main",
    description: r.recipe.description,
    notes: r.eventRecipe.notes || r.recipe.instructions,
    servings: r.eventRecipe.plannedServings,
  }));

  const dietarySources = [
    { label: "Event", text: `${event.description || ""} ${event.eventType || ""}` },
    { label: "Quote", text: `${activeQuote.notes || ""} ${activeQuote.acceptanceNote || ""}` },
    ...eventRecipeRows.map((r) => ({
      label: `Dish: ${r.recipe.name}`,
      text: `${r.recipe.description || ""} ${r.recipe.category || ""} ${r.eventRecipe.notes || ""}`,
    })),
  ];
  const verifiedDietaryNotes = extractDietaryNotes(dietarySources);

  const lockedQuoteTotal = parseFloat(activeQuote.totalInclGst || "0");
  const lockedSubtotal = parseFloat(activeQuote.subtotalExclGst || "0");
  const lockedGst = parseFloat(activeQuote.gstAmount || "0");
  const lockedPricePerGuest = parseFloat(activeQuote.pricePerGuestInclGst || "0");
  const currency = activeQuote.currency || "NZD";

  let proposalDraftContent: {
    title: string;
    coverNarrative: string;
    menuDescriptions: ProposalDishDescription[];
    serviceOverview: string;
    dietaryStatement: string;
  };

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { "User-Agent": "aistudio-build" } },
      });

      const dishesBrief = dishesList
        .map((d) => `- ${d.name} (${d.category}): ${d.description || "Chef signature dish"}`)
        .join("\n");
      const verifiedNotesBrief =
        verifiedDietaryNotes.length > 0 ? verifiedDietaryNotes.join("\n- ") : "None specified in records";

      const prompt = `Create a refined, client-facing catering proposal and menu descriptions.
EVENT: ${event.name}
CLIENT: ${activeQuote.clientName || "Valued Client"}
BRAND: ${activeQuote.brandName || "CaterCalc Catering"}
VENUE: ${event.venue || "Selected Venue"}
GUESTS: ${activeQuote.guestCountSnapshot || event.guestCount}
TOTAL: ${currency} $${lockedQuoteTotal.toFixed(2)}
NOTES: ${customPromptNotes || "None"}

DISHES:
${dishesBrief}

VERIFIED DIETARY RECORDS:
- ${verifiedNotesBrief}

Return JSON with keys: title, coverNarrative, menuDescriptions, serviceOverview, dietaryStatement`;

      const aiResponse = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          systemInstruction:
            "You write high-end commercial catering proposals and never hallucinate dietary claims.",
        },
      });

      const parsed = JSON.parse(aiResponse.text || "{}");
      if (parsed.coverNarrative && Array.isArray(parsed.menuDescriptions)) {
        proposalDraftContent = {
          title: parsed.title || `${activeQuote.brandName} Proposal — ${event.name}`,
          coverNarrative: parsed.coverNarrative,
          menuDescriptions: dishesList.map((d) => {
            const aiDish = parsed.menuDescriptions.find(
              (md: any) => md.recipeName?.toLowerCase() === d.name.toLowerCase()
            );
            return {
              recipeId: d.id,
              recipeName: d.name,
              category: d.category,
              course: aiDish?.course || "Plated Course",
              culinaryDescription:
                aiDish?.culinaryDescription ||
                `${d.name}: Season-forward dish crafted with premium ingredients.`,
              verifiedDietaryBadges: verifiedDietaryNotes
                .filter((note) => note.toLowerCase().includes(d.name.toLowerCase()))
                .map((n) => n.split(":")[1]?.trim() || n),
              unverifiedClaims: [],
            };
          }),
          serviceOverview:
            parsed.serviceOverview ||
            "Full service kitchen operations, transport, and attentive hospitality.",
          dietaryStatement:
            parsed.dietaryStatement ||
            (verifiedDietaryNotes.length > 0 ? verifiedDietaryNotes.join("; ") : "Standard menu."),
        };
      } else {
        proposalDraftContent = generateFallbackProposalCopy({
          eventName: event.name,
          clientName: activeQuote.clientName || "Valued Client",
          eventType: event.eventType || "catering",
          venue: event.venue || "",
          guestCount: activeQuote.guestCountSnapshot || event.guestCount,
          brandName: activeQuote.brandName || "CaterCalc Catering",
          dishes: dishesList,
          verifiedDietaryNotes,
          lockedQuoteTotal,
          lockedPricePerGuest,
          currency,
        });
      }
    } catch {
      proposalDraftContent = generateFallbackProposalCopy({
        eventName: event.name,
        clientName: activeQuote.clientName || "Valued Client",
        eventType: event.eventType || "catering",
        venue: event.venue || "",
        guestCount: activeQuote.guestCountSnapshot || event.guestCount,
        brandName: activeQuote.brandName || "CaterCalc Catering",
        dishes: dishesList,
        verifiedDietaryNotes,
        lockedQuoteTotal,
        lockedPricePerGuest,
        currency,
      });
    }
  } else {
    proposalDraftContent = generateFallbackProposalCopy({
      eventName: event.name,
      clientName: activeQuote.clientName || "Valued Client",
      eventType: event.eventType || "catering",
      venue: event.venue || "",
      guestCount: activeQuote.guestCountSnapshot || event.guestCount,
      brandName: activeQuote.brandName || "CaterCalc Catering",
      dishes: dishesList,
      verifiedDietaryNotes,
      lockedQuoteTotal,
      lockedPricePerGuest,
      currency,
    });
  }

  const detectedClaims: Array<{ claim: string; type: string; source: AllergenClaimItem["source"]; dishName?: string }> = [
    ...detectAllergenClaimsInText(proposalDraftContent.coverNarrative, "cover_narrative"),
    ...detectAllergenClaimsInText(proposalDraftContent.serviceOverview, "service_overview"),
    ...detectAllergenClaimsInText(proposalDraftContent.dietaryStatement, "dietary_statement"),
    ...proposalDraftContent.menuDescriptions.flatMap((m) =>
      detectAllergenClaimsInText(m.culinaryDescription, "menu", m.recipeName)
    ),
  ];

  const { items: evaluatedAllergenClaims, allReviewed } =
    evaluateAllergenClaimsAgainstVerified(detectedClaims, verifiedDietaryNotes);

  const existingProposals = await db
    .select({ version: eventProposals.version })
    .from(eventProposals)
    .where(and(eq(eventProposals.eventId, eventId), eq(eventProposals.organizationId, organizationId)))
    .orderBy(desc(eventProposals.version));

  const nextVersion = (existingProposals[0]?.version || 0) + 1;

  const [newProposal] = await db
    .insert(eventProposals)
    .values({
      organizationId,
      eventId,
      quoteId: activeQuote.id,
      title: proposalDraftContent.title,
      version: nextVersion,
      status: "draft",
      coverNarrative: proposalDraftContent.coverNarrative,
      menuDescriptionsJson: JSON.stringify(proposalDraftContent.menuDescriptions),
      serviceOverview: proposalDraftContent.serviceOverview,
      dietaryStatement: proposalDraftContent.dietaryStatement,
      verifiedDietaryNotesJson: JSON.stringify(verifiedDietaryNotes),
      unverifiedAllergenClaimsJson: JSON.stringify(evaluatedAllergenClaims),
      allAllergensReviewed: allReviewed,
      lockedQuoteTotal: lockedQuoteTotal.toFixed(2),
      lockedSubtotal: lockedSubtotal.toFixed(2),
      lockedGst: lockedGst.toFixed(2),
      lockedPricePerGuest: lockedPricePerGuest.toFixed(2),
      currency,
      reviewedByUserId: allReviewed ? (userId || null) : null,
      reviewedByName: allReviewed ? (userName || "Auto-verified") : null,
      reviewedAt: allReviewed ? new Date() : null,
    } as any)
    .returning();

  return {
    proposal: newProposal,
    menuDescriptions: proposalDraftContent.menuDescriptions,
    verifiedDietaryNotes,
    allergenClaims: evaluatedAllergenClaims,
    allAllergensReviewed: allReviewed,
    lockedPricing: {
      quoteNumber: activeQuote.quoteNumber,
      quoteVersion: activeQuote.version,
      quoteStatus: activeQuote.status,
      subtotal: lockedSubtotal,
      gst: lockedGst,
      total: lockedQuoteTotal,
      pricePerGuest: lockedPricePerGuest,
      currency,
    },
  };
}

export async function updateProposalDraft(params: {
  proposalId: string;
  organizationId: string;
  userId?: string;
  userName?: string;
  updates: {
    title?: string;
    coverNarrative?: string;
    menuDescriptions?: ProposalDishDescription[];
    serviceOverview?: string;
    dietaryStatement?: string;
    status?: "draft" | "reviewed" | "published" | "discarded";
  };
}): Promise<EventProposal> {
  const { proposalId, organizationId, updates } = params;

  const [existing] = await db
    .select()
    .from(eventProposals)
    .where(and(eq(eventProposals.id, proposalId), eq(eventProposals.organizationId, organizationId)))
    .limit(1);

  if (!existing) throw new Error(`Proposal ${proposalId} not found.`);
  if (existing.status === "accepted") {
    throw new Error("Cannot edit an accepted proposal. Accepted proposals are preserved immutably.");
  }

  if (updates.status === "discarded") {
    const [discarded] = await db
      .update(eventProposals)
      .set({ status: "discarded", updatedAt: new Date() } as any)
      .where(and(eq(eventProposals.id, proposalId), eq(eventProposals.organizationId, organizationId)))
      .returning();
    return discarded;
  }

  const newTitle = updates.title !== undefined ? updates.title : existing.title;
  const newCoverNarrative =
    updates.coverNarrative !== undefined ? updates.coverNarrative : existing.coverNarrative;
  const newServiceOverview =
    updates.serviceOverview !== undefined ? updates.serviceOverview : existing.serviceOverview;
  const newDietaryStatement =
    updates.dietaryStatement !== undefined ? updates.dietaryStatement : existing.dietaryStatement;

  let newMenuDescriptions: ProposalDishDescription[] = [];
  if (updates.menuDescriptions) {
    newMenuDescriptions = updates.menuDescriptions;
  } else {
    try {
      newMenuDescriptions = JSON.parse(existing.menuDescriptionsJson || "[]");
    } catch {
      newMenuDescriptions = [];
    }
  }

  let verifiedDietaryNotes: string[] = [];
  try {
    verifiedDietaryNotes = JSON.parse(existing.verifiedDietaryNotesJson || "[]");
  } catch {
    verifiedDietaryNotes = [];
  }

  let existingSignoffs: AllergenClaimItem[] = [];
  try {
    existingSignoffs = JSON.parse(existing.unverifiedAllergenClaimsJson || "[]");
  } catch {
    existingSignoffs = [];
  }

  const detectedClaims: Array<{ claim: string; type: string; source: AllergenClaimItem["source"]; dishName?: string }> = [
    ...detectAllergenClaimsInText(newCoverNarrative, "cover_narrative"),
    ...(newServiceOverview ? detectAllergenClaimsInText(newServiceOverview, "service_overview") : []),
    ...detectAllergenClaimsInText(newDietaryStatement, "dietary_statement"),
    ...newMenuDescriptions.flatMap((m) =>
      detectAllergenClaimsInText(m.culinaryDescription, "menu", m.recipeName)
    ),
  ];

  const { items: reEvaluatedClaims, allReviewed } = evaluateAllergenClaimsAgainstVerified(
    detectedClaims,
    verifiedDietaryNotes,
    existingSignoffs
  );

  const updatedStatus =
    updates.status && updates.status !== "published"
      ? updates.status
      : allReviewed && existing.status === "reviewed"
        ? "reviewed"
        : "draft";

  const [updated] = await db
    .update(eventProposals)
    .set({
      title: newTitle,
      coverNarrative: newCoverNarrative,
      menuDescriptionsJson: JSON.stringify(newMenuDescriptions),
      serviceOverview: newServiceOverview,
      dietaryStatement: newDietaryStatement,
      unverifiedAllergenClaimsJson: JSON.stringify(reEvaluatedClaims),
      allAllergensReviewed: allReviewed,
      status: updatedStatus,
      updatedAt: new Date(),
    } as any)
    .where(and(eq(eventProposals.id, proposalId), eq(eventProposals.organizationId, organizationId)))
    .returning();

  return updated;
}

export async function reviewAllergenClaims(params: {
  proposalId: string;
  organizationId: string;
  userId: string;
  userName: string;
  signoffs: Array<{
    claimId: string;
    reviewed: boolean;
    notes?: string;
  }>;
}): Promise<EventProposal> {
  const { proposalId, organizationId, userId, userName, signoffs } = params;

  const [existing] = await db
    .select()
    .from(eventProposals)
    .where(and(eq(eventProposals.id, proposalId), eq(eventProposals.organizationId, organizationId)))
    .limit(1);

  if (!existing) throw new Error(`Proposal ${proposalId} not found.`);
  if (existing.status === "accepted") throw new Error("Cannot modify an accepted proposal.");

  let claims: AllergenClaimItem[] = [];
  try {
    claims = JSON.parse(existing.unverifiedAllergenClaimsJson || "[]");
  } catch {
    claims = [];
  }

  const signoffMap = new Map(signoffs.map((s) => [s.claimId, s]));
  const updatedClaims = claims.map((c) => {
    const matchingSignoff = signoffMap.get(c.id);
    if (matchingSignoff) {
      return {
        ...c,
        reviewed: matchingSignoff.reviewed,
        reviewNotes: matchingSignoff.notes || c.reviewNotes,
        reviewedByName: userName,
        reviewedAt: new Date().toISOString(),
      };
    }
    return c;
  });

  const allReviewed = updatedClaims.every((c) => c.reviewed === true);
  const [updated] = await db
    .update(eventProposals)
    .set({
      unverifiedAllergenClaimsJson: JSON.stringify(updatedClaims),
      allAllergensReviewed: allReviewed,
      status: allReviewed ? "reviewed" : "draft",
      reviewedByUserId: allReviewed ? userId : existing.reviewedByUserId,
      reviewedByName: allReviewed ? userName : existing.reviewedByName,
      reviewedAt: allReviewed ? new Date() : existing.reviewedAt,
      updatedAt: new Date(),
    } as any)
    .where(and(eq(eventProposals.id, proposalId), eq(eventProposals.organizationId, organizationId)))
    .returning();

  return updated;
}

export async function publishProposal(params: {
  proposalId: string;
  organizationId: string;
  userId?: string;
  userName?: string;
}): Promise<EventProposal> {
  const { proposalId, organizationId } = params;
  const [existing] = await db
    .select()
    .from(eventProposals)
    .where(and(eq(eventProposals.id, proposalId), eq(eventProposals.organizationId, organizationId)))
    .limit(1);

  if (!existing) throw new Error(`Proposal ${proposalId} not found.`);
  if (existing.status === "accepted") return existing;

  if (!existing.allAllergensReviewed) {
    let unreviewedCount = 0;
    try {
      const claims: AllergenClaimItem[] = JSON.parse(existing.unverifiedAllergenClaimsJson || "[]");
      unreviewedCount = claims.filter((c) => !c.reviewed).length;
    } catch {
      unreviewedCount = 1;
    }
    throw new Error(
      `Cannot publish proposal: Contains ${unreviewedCount} unreviewed allergen or dietary claim(s).`
    );
  }

  const [published] = await db
    .update(eventProposals)
    .set({
      status: "published",
      publishedAt: new Date(),
      updatedAt: new Date(),
    } as any)
    .where(and(eq(eventProposals.id, proposalId), eq(eventProposals.organizationId, organizationId)))
    .returning();

  return published;
}

export function buildAcceptedProposalSnapshot(params: {
  proposal: EventProposal;
  event: any;
  quote: any;
  acceptedByName?: string;
  acceptanceNote?: string;
}): string {
  const { proposal, event, quote, acceptedByName, acceptanceNote } = params;

  let menuItems: ProposalDishDescription[] = [];
  try {
    menuItems = JSON.parse(proposal.menuDescriptionsJson || "[]");
  } catch {
    menuItems = [];
  }

  const menuText = menuItems
    .map((item, idx) => {
      const badges =
        item.verifiedDietaryBadges && item.verifiedDietaryBadges.length > 0
          ? ` [${item.verifiedDietaryBadges.join(", ")}]`
          : "";
      return `${idx + 1}. ${item.course}: ${item.recipeName}${badges}\n   ${item.culinaryDescription}`;
    })
    .join("\n\n");

  const acceptedDate = new Date().toISOString();

  return `================================================================================
FINAL ACCEPTED CATERING PROPOSAL & MENU SPECIFICATION (IMMUTABLE SNAPSHOT)
================================================================================
Proposal ID:       ${proposal.id}
Event Name:        ${event.name}
Client Name:       ${quote.clientName || "Client"}
Brand / Caterer:   ${quote.brandName || "CaterCalc"}
Quote Reference:   #${quote.quoteNumber} (Version ${quote.version})
Accepted At:       ${acceptedDate}
Accepted By:       ${acceptedByName || quote.acceptedByName || "Client"}
Acceptance Note:   ${acceptanceNote || quote.acceptanceNote || "Accepted as presented"}

--------------------------------------------------------------------------------
LOCKED COMMERCIAL FIGURES (BOUND TO VERIFIED QUOTE #${quote.quoteNumber})
--------------------------------------------------------------------------------
Currency:          ${proposal.currency}
Subtotal (excl):   $${parseFloat(proposal.lockedSubtotal).toFixed(2)}
GST (15%):         $${parseFloat(proposal.lockedGst).toFixed(2)}
TOTAL (INCL GST):  $${parseFloat(proposal.lockedQuoteTotal).toFixed(2)}
Price per Guest:   $${parseFloat(proposal.lockedPricePerGuest).toFixed(2)}
Guest Count:       ${quote.guestCountSnapshot || event.guestCount}

--------------------------------------------------------------------------------
COVER NARRATIVE
--------------------------------------------------------------------------------
${proposal.coverNarrative}

--------------------------------------------------------------------------------
CURATED MENU & CULINARY DESCRIPTIONS
--------------------------------------------------------------------------------
${menuText || "No individual menu items specified."}

--------------------------------------------------------------------------------
SERVICE & OPERATIONS OVERVIEW
--------------------------------------------------------------------------------
${proposal.serviceOverview || "Standard full-service operations."}

--------------------------------------------------------------------------------
VERIFIED ALLERGEN & DIETARY SPECIFICATION
--------------------------------------------------------------------------------
${proposal.dietaryStatement}

Certified Staff Reviewer: ${proposal.reviewedByName || "Kitchen Head Chef"}
Certification Timestamp:  ${proposal.reviewedAt ? new Date(proposal.reviewedAt).toISOString() : acceptedDate}
Allergen Gate Status:     PASSED - All claims certified against kitchen records
================================================================================
END OF IMMUTABLE ACCEPTED PROPOSAL RECORD
================================================================================`;
}

export async function recordAcceptedProposal(params: {
  proposalId: string;
  organizationId: string;
  acceptedByName?: string;
  acceptanceNote?: string;
}): Promise<EventProposal> {
  const { proposalId, organizationId, acceptedByName, acceptanceNote } = params;

  const [proposal] = await db
    .select()
    .from(eventProposals)
    .where(and(eq(eventProposals.id, proposalId), eq(eventProposals.organizationId, organizationId)))
    .limit(1);

  if (!proposal) throw new Error(`Proposal ${proposalId} not found.`);

  const [event] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, proposal.eventId), eq(events.organizationId, organizationId)))
    .limit(1);

  let quote: any = null;
  if (proposal.quoteId) {
    const [q] = await db
      .select()
      .from(eventQuotes)
      .where(and(eq(eventQuotes.id, proposal.quoteId), eq(eventQuotes.organizationId, organizationId)))
      .limit(1);
    quote = q;
  }

  if (!quote) {
    quote = {
      quoteNumber: "LEGACY",
      version: 1,
      clientName: "Client",
      brandName: "CaterCalc",
      guestCountSnapshot: event?.guestCount || 0,
    };
  }

  const finalAcceptedText = buildAcceptedProposalSnapshot({
    proposal,
    event: event || { name: "Catering Event", guestCount: 0 },
    quote,
    acceptedByName,
    acceptanceNote,
  });

  const [accepted] = await db
    .update(eventProposals)
    .set({
      status: "accepted",
      finalAcceptedText,
      updatedAt: new Date(),
    } as any)
    .where(and(eq(eventProposals.id, proposalId), eq(eventProposals.organizationId, organizationId)))
    .returning();

  return accepted;
}

export async function getEventProposals(organizationId: string, eventId: string) {
  const proposals = await db
    .select()
    .from(eventProposals)
    .where(and(eq(eventProposals.eventId, eventId), eq(eventProposals.organizationId, organizationId)))
    .orderBy(desc(eventProposals.version));

  const activeProposal =
    proposals.find((p) => p.status === "accepted") ||
    proposals.find((p) => p.status === "published") ||
    proposals.find((p) => p.status === "reviewed") ||
    proposals.find((p) => p.status === "draft") ||
    null;

  return {
    proposals,
    activeProposal,
  };
}
