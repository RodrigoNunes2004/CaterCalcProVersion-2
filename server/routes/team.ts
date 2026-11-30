import { Router, type Request, type Response } from "express";
import { randomBytes, randomUUID } from "crypto";
import { eq, and } from "drizzle-orm";
import { db } from "../storage.js";
import { users, organizations } from "../../shared/schema.js";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { hashPassword, signToken } from "../lib/auth.js";
import { isAssignableKitchenRole, isOwnerRole } from "../lib/kitchenAccess.js";

const router = Router();

export interface StaffInvitation {
  id: string;
  token: string;
  organizationId: string;
  organizationName: string;
  email: string;
  name: string;
  role: string;
  station: string;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  status: "pending" | "accepted" | "revoked";
}

// In-memory persistent invitations store per server lifecycle (backed by org queries)
const staffInvitations = new Map<string, StaffInvitation>();

async function loadCaller(req: AuthRequest) {
  const userId = req.auth?.userId;
  const organizationId = req.auth?.organizationId;
  if (!userId || !organizationId) return null;
  const [caller] = await db
    .select({
      id: users.id,
      role: users.role,
      organizationId: users.organizationId,
    })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.organizationId, organizationId)))
    .limit(1);
  return caller ?? null;
}

function getSeatLimit(planTier?: string | null): number {
  const tier = String(planTier || "starter").toLowerCase();
  if (tier === "enterprise") return 999;
  if (tier === "ai") return 15;
  if (tier === "pro") return 5;
  return 2;
}

// 1. GET /team/members
router.get("/team/members", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.auth!.organizationId;

    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);

    const seatLimit = getSeatLimit(org?.planTier);

    const members = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.organizationId, orgId));

    // Get pending invitations for this org
    const pendingInvites: StaffInvitation[] = [];
    const now = new Date();
    staffInvitations.forEach((inv) => {
      if (
        inv.organizationId === orgId &&
        inv.status === "pending" &&
        new Date(inv.expiresAt) > now
      ) {
        pendingInvites.push(inv);
      }
    });

    res.json({
      members,
      pendingInvites,
      seats: {
        totalAllowed: seatLimit,
        used: members.length + pendingInvites.length,
        available: Math.max(0, seatLimit - (members.length + pendingInvites.length)),
        isUnlimited: seatLimit >= 999,
        planTier: org?.planTier || "starter",
      },
    });
  } catch (error) {
    console.error("Error fetching team members:", error);
    res.status(500).json({ error: "Failed to fetch team members" });
  }
});

// 2. POST /team/invite
router.post("/team/invite", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.auth!.organizationId;
    const inviterEmail = req.auth!.email;
    const { email, name, role, station } = req.body;
    const caller = await loadCaller(req);
    if (!caller) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    if (!email || typeof email !== "string" || !email.includes("@")) {
      res.status(400).json({ error: "Valid email is required" });
      return;
    }

    const targetEmail = email.toLowerCase().trim();
    const targetRole = typeof role === "string" && role.trim() ? role.trim() : "prep_cook";
    if (!isAssignableKitchenRole(targetRole)) {
      res.status(400).json({ error: "Invalid role" });
      return;
    }
    if (targetRole === "owner" && !isOwnerRole(caller.role)) {
      res.status(403).json({ error: "Only an owner can invite another owner" });
      return;
    }
    const targetStation = station || "Hot Line";

    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, orgId))
      .limit(1);

    const seatLimit = getSeatLimit(org?.planTier);

    // Check existing members
    const existingUsers = await db
      .select()
      .from(users)
      .where(eq(users.organizationId, orgId));

    const pendingCount = Array.from(staffInvitations.values()).filter(
      (inv) => inv.organizationId === orgId && inv.status === "pending"
    ).length;

    if (existingUsers.length + pendingCount >= seatLimit && seatLimit < 999) {
      res.status(403).json({
        error: `Seat limit reached (${seatLimit} seats). Please upgrade your subscription tier for additional staff seats.`,
        requiredUpgrade: true,
      });
      return;
    }

    // Check if user is already an active member of this org
    const alreadyMember = existingUsers.some(
      (u) => u.email.toLowerCase() === targetEmail
    );
    if (alreadyMember) {
      res.status(400).json({ error: "A staff member with this email already belongs to your kitchen" });
      return;
    }

    const token = randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const invitation: StaffInvitation = {
      id: randomUUID(),
      token,
      organizationId: orgId,
      organizationName: org?.name || "Catering Kitchen",
      email: targetEmail,
      name: name?.trim() || targetEmail.split("@")[0],
      role: targetRole,
      station: targetStation,
      invitedBy: inviterEmail,
      createdAt: new Date().toISOString(),
      expiresAt,
      status: "pending",
    };

    staffInvitations.set(token, invitation);

    const protocol = req.protocol || "https";
    const host = req.get("host") || "localhost:3000";
    const joinUrl = `${protocol}://${host}/join?token=${token}`;

    res.status(201).json({
      invitation,
      joinUrl,
      message: `Invitation generated for ${targetEmail}. Share the link directly or notify staff member.`,
    });
  } catch (error) {
    console.error("Error creating staff invitation:", error);
    res.status(500).json({ error: "Failed to create staff invitation" });
  }
});

// 3. DELETE /team/invites/:token
router.delete("/team/invites/:token", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.auth!.organizationId;
    const { token } = req.params;

    const inv = staffInvitations.get(token);
    if (!inv || inv.organizationId !== orgId) {
      res.status(404).json({ error: "Invitation not found" });
      return;
    }

    inv.status = "revoked";
    staffInvitations.delete(token);
    res.json({ ok: true, message: "Invitation cancelled" });
  } catch (error) {
    console.error("Error cancelling invitation:", error);
    res.status(500).json({ error: "Failed to cancel invitation" });
  }
});

// 4. DELETE /team/members/:id
router.delete("/team/members/:id", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id } = req.params;

    if (id === req.auth!.userId) {
      res.status(400).json({ error: "You cannot remove yourself from the organization" });
      return;
    }

    const [target] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.organizationId, orgId)))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: "Staff member not found" });
      return;
    }

    if (target.role === "owner") {
      res.status(403).json({ error: "Cannot remove kitchen owner" });
      return;
    }

    await db.delete(users).where(eq(users.id, id));
    res.json({ ok: true, message: "Staff member removed from kitchen" });
  } catch (error) {
    console.error("Error removing team member:", error);
    res.status(500).json({ error: "Failed to remove staff member" });
  }
});

// 5. PATCH /team/members/:id/role
router.patch("/team/members/:id/role", authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id } = req.params;
    const { role } = req.body;
    const caller = await loadCaller(req);
    if (!caller || !isOwnerRole(caller.role)) {
      res.status(403).json({ error: "Only an owner can change roles" });
      return;
    }

    const nextRole = typeof role === "string" ? role.trim() : "";
    if (!isAssignableKitchenRole(nextRole)) {
      res.status(400).json({ error: "Invalid role" });
      return;
    }

    const [target] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.organizationId, orgId)))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: "Staff member not found" });
      return;
    }

    await db.update(users).set({ role: nextRole }).where(eq(users.id, id));
    res.json({ ok: true, role: nextRole, message: "Role updated successfully" });
  } catch (error) {
    console.error("Error updating member role:", error);
    res.status(500).json({ error: "Failed to update role" });
  }
});

// 6. GET /team/invites/validate/:token (Public)
router.get("/team/invites/validate/:token", async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    const inv = staffInvitations.get(token);

    if (!inv || inv.status !== "pending") {
      res.status(404).json({ error: "Invitation not found or has already been used" });
      return;
    }

    if (new Date(inv.expiresAt) < new Date()) {
      inv.status = "revoked";
      res.status(410).json({ error: "This invitation link has expired. Please ask your Executive Chef to resend." });
      return;
    }

    res.json({
      valid: true,
      email: inv.email,
      name: inv.name,
      role: inv.role,
      station: inv.station,
      organizationName: inv.organizationName,
      invitedBy: inv.invitedBy,
    });
  } catch (error) {
    console.error("Error validating invitation:", error);
    res.status(500).json({ error: "Validation failed" });
  }
});

// 7. POST /team/join (Public - Staff Accept Invite)
router.post("/team/join", async (req: Request, res: Response) => {
  try {
    const { token, name, password } = req.body;

    if (!token || !password || password.length < 8) {
      res.status(400).json({ error: "Password must be at least 8 characters" });
      return;
    }

    const inv = staffInvitations.get(token);
    if (!inv || inv.status !== "pending") {
      res.status(404).json({ error: "Invitation link is invalid or expired" });
      return;
    }

    if (new Date(inv.expiresAt) < new Date()) {
      res.status(410).json({ error: "Invitation link has expired" });
      return;
    }

    const passwordHash = await hashPassword(password);

    // Create user in DB
    const [newUser] = await db
      .insert(users)
      .values({
        name: name?.trim() || inv.name,
        email: inv.email.toLowerCase().trim(),
        passwordHash,
        role: inv.role,
        organizationId: inv.organizationId,
      } as any)
      .returning();

    if (!newUser) {
      res.status(500).json({ error: "Failed to create staff account" });
      return;
    }

    inv.status = "accepted";
    staffInvitations.delete(token);

    const authToken = signToken({
      userId: String(newUser.id),
      organizationId: String(newUser.organizationId),
      role: String(newUser.role),
      email: String(newUser.email),
    });

    const userResponse = {
      id: String(newUser.id),
      email: String(newUser.email),
      name: newUser.name ?? undefined,
      role: String(newUser.role),
      organizationId: String(newUser.organizationId),
    };

    res
      .cookie("token", authToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000,
      })
      .status(201)
      .json({
        user: userResponse,
        token: authToken,
        message: `Welcome to ${inv.organizationName}!`,
      });
  } catch (error: any) {
    console.error("Error completing staff join:", error);
    res.status(500).json({ error: "Failed to join kitchen team" });
  }
});

export default router;
