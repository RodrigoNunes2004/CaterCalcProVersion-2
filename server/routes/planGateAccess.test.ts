import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "net";
import type { Server } from "http";

const fake = vi.hoisted(() => {
  const future = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const orgs: Record<string, Record<string, unknown>> = {
    "org-starter-trial": {
      id: "org-starter-trial",
      plan: "trial",
      planTier: "starter",
      subscriptionStatus: "trialing",
      trialEndsAt: future,
    },
    "org-starter-active": {
      id: "org-starter-active",
      plan: "starter",
      planTier: "starter",
      subscriptionStatus: "active",
    },
    "org-pro": {
      id: "org-pro",
      plan: "pro",
      planTier: "pro",
      subscriptionStatus: "active",
    },
    "org-expired": {
      id: "org-expired",
      plan: "trial",
      planTier: "starter",
      subscriptionStatus: "trialing",
      trialEndsAt: past,
    },
  };
  const menus = [
    { id: "menu-a", organizationId: "org-starter-trial", name: "Trial menu", recipes: [] },
  ];
  const implemented: Record<string, (...args: any[]) => Promise<unknown>> = {
    getOrganizationBilling: async (orgId: string) => orgs[orgId] ?? null,
    getMenus: async ({ organizationId }: { organizationId: string }) => {
      const rows = menus.filter((m) => m.organizationId === organizationId);
      return { menus: rows, total: rows.length };
    },
    getMenu: async (id: string, orgId: string) =>
      menus.find((m) => m.id === id && m.organizationId === orgId) ?? null,
    getRecipes: async () => ({ recipes: [], total: 0 }),
    getEvents: async () => ({ events: [], total: 0 }),
    getPrepLists: async () => [],
    getInventoryItems: async () => [],
  };
  const storage = new Proxy(implemented, {
    get: (target, prop: string) => target[prop] ?? (async () => []),
  });
  return { storage };
});

vi.mock("../storage.js", () => ({ storage: fake.storage }));

let server: Server;
let baseUrl = "";
let signToken: (payload: {
  userId: string;
  organizationId: string;
  role: string;
  email: string;
}) => string;

function tokenFor(organizationId: string) {
  return signToken({
    userId: `user-${organizationId}`,
    organizationId,
    role: "owner",
    email: `${organizationId}@example.test`,
  });
}

async function call(path: string, organizationId?: string, method = "GET") {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (organizationId) headers.Authorization = `Bearer ${tokenFor(organizationId)}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: method === "GET" ? undefined : "{}",
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

const starterRoutes = [
  "/api/recipes",
  "/api/menus",
  "/api/events",
  "/api/prep-lists",
  "/api/inventory",
];

const premiumRoutes: Array<{ path: string; method?: string; tier: string }> = [
  { path: "/api/supplier-pricing/alerts", tier: "pro" },
  { path: "/api/pricing-engine/events/event-1/calculate", tier: "pro" },
  { path: "/api/analytics/overview", tier: "pro" },
  { path: "/api/driver-runs", tier: "pro" },
  { path: "/api/ai/supplier-pricing/usage", tier: "ai" },
  { path: "/api/events/event-1/proposals", tier: "ai" },
  { path: "/api/proposals/proposal-1/publish", method: "POST", tier: "ai" },
  { path: "/api/enterprise/purchase-orders/suggestions", tier: "enterprise" },
];

beforeAll(async () => {
  ({ signToken } = await import("../lib/auth.js"));
  const { registerRoutes } = await import("./index.js");
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("Starter entitlements across the /api router chain", () => {
  for (const org of ["org-starter-trial", "org-starter-active"]) {
    it.each(starterRoutes)(`${org} can open %s`, async (path) => {
      const { status, body } = await call(path, org);
      expect(body?.code).not.toBe("PLAN_UPGRADE_REQUIRED");
      expect(status).toBe(200);
    });
  }

  it.each(premiumRoutes)("Starter is refused $path", async ({ path, method, tier }) => {
    const { status, body } = await call(path, "org-starter-trial", method);
    expect(status).toBe(403);
    expect(body).toMatchObject({
      code: "PLAN_UPGRADE_REQUIRED",
      billing: { currentPlanTier: "starter", requiredPlanTier: tier },
    });
  });

  it("Pro keeps Starter routes and Pro routes but not AI routes", async () => {
    for (const path of starterRoutes) {
      expect((await call(path, "org-pro")).status, path).toBe(200);
    }
    for (const { path, method, tier } of premiumRoutes) {
      const { body } = await call(path, "org-pro", method);
      if (tier === "pro") {
        expect(body?.code, path).not.toBe("PLAN_UPGRADE_REQUIRED");
      } else {
        expect(body?.billing?.requiredPlanTier, path).toBe(tier);
      }
    }
  });

  it.each([...starterRoutes, ...premiumRoutes.map((r) => r.path)])(
    "unauthenticated requests to %s are rejected",
    async (path) => {
      const method = premiumRoutes.find((r) => r.path === path)?.method;
      expect((await call(path, undefined, method)).status).toBe(401);
    },
  );

  it("an expired trial still needs a subscription", async () => {
    const { status, body } = await call("/api/menus", "org-expired");
    expect(status).toBe(402);
    expect(body?.code).toBe("SUBSCRIPTION_REQUIRED");
  });

  it("menus stay scoped to the caller's organisation", async () => {
    const own = await call("/api/menus/menu-a", "org-starter-trial");
    expect(own.status).toBe(200);
    expect(own.body?.id).toBe("menu-a");

    const other = await call("/api/menus/menu-a", "org-starter-active");
    expect(other.status).toBe(404);

    const otherList = await call("/api/menus", "org-starter-active");
    expect(otherList.body?.menus).toEqual([]);
  });
});
