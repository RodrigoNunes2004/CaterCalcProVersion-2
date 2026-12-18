import { Router, type Request, type Response } from "express";
import { createOrganizationAndOwner, findUserByEmail } from "../lib/authStorage.js";
import { verifyPassword, signToken, resolveAuthPayload } from "../lib/auth.js";

const router = Router();

router.post("/auth/register", async (req: Request, res: Response) => {
  try {
    const { companyName, email, password } = req.body;
    if (!companyName?.trim() || !email?.trim() || !password) {
      res.status(400).json({ error: "Company name, email, and password are required" });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: "Password must be at least 8 characters" });
      return;
    }
    const result = await createOrganizationAndOwner({
      companyName: companyName.trim(),
      email: email.toLowerCase().trim(),
      password,
    });
    if (!result) {
      res.status(400).json({ error: "Email may already be registered" });
      return;
    }
    const token = signToken({
      userId: String(result.user.id),
      organizationId: String(result.organizationId),
      role: String(result.user.role),
      email: String(result.user.email),
    });
    const userResponse = {
      id: String(result.user.id),
      email: String(result.user.email),
      name: result.user.name ?? undefined,
      role: String(result.user.role),
      organizationId: String(result.organizationId),
    };
    res
      .cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000,
      })
      .status(201)
      .json({ user: userResponse, token }); // token fallback when cookies fail (e.g. Vercel)
  } catch (err: any) {
    console.error("Register error:", err);
    const msg = String(err?.message || "");
    const isTableMissing = /relation "organizations" does not exist|relation "users" does not exist/i.test(msg);
    const isJwt = /secret|jwt|sign/i.test(msg);
    let errorMsg = "Registration failed";
    if (isTableMissing) errorMsg = "Database not migrated. Run: pnpm db:push";
    else if (isJwt) errorMsg = "Auth config error. Check JWT_SECRET in Vercel env vars.";
    res.status(500).json({ error: errorMsg });
  }
});

router.post("/auth/login", async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email?.trim() || !password) {
      res.status(400).json({ error: "Email and password are required" });
      return;
    }
    const found = await findUserByEmail(email.toLowerCase().trim());
    if (!found || !(await verifyPassword(password, String(found.passwordHash)))) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    const token = signToken({
      userId: String(found.id),
      organizationId: String(found.organizationId),
      role: String(found.role),
      email: String(found.email),
    });
    const userResponse = {
      id: String(found.id),
      email: String(found.email),
      name: found.name ?? undefined,
      role: String(found.role),
      organizationId: String(found.organizationId),
    };
    res
      .cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000,
      })
      .json({ user: userResponse, token }); // token fallback when cookies fail (e.g. Vercel)
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Login failed" });
  }
});

/** JWT/cookie session probe — no database access. Safe for Vercel cold-start without initStorage. */
export function handleAuthMe(req: Request, res: Response) {
  try {
    res.setHeader("Cache-Control", "private, no-store, must-revalidate");
    const cookies = req.cookies || {};
    const payload = resolveAuthPayload({
      authorization: req.headers.authorization,
      cookieToken: cookies.token,
    });
    /** 200 + `user: null` avoids a spurious DevTools “401” on first paint when no session yet. */
    if (!payload) {
      res.json({ user: null });
      return;
    }
    res.json({
      user: {
        id: payload.userId,
        email: payload.email,
        role: payload.role,
        organizationId: payload.organizationId,
      },
    });
  } catch (err) {
    console.error("Auth me error:", err);
    res.status(500).json({ error: "Auth check failed" });
  }
}

router.get("/auth/me", handleAuthMe);

router.post("/auth/logout", (_req: Request, res: Response) => {
  res.clearCookie("token").json({ ok: true });
});

export default router;
