/**
 * Local verification of yield_batches persistence, org scoping, CSV and analytics.
 * Expects the app server on BASE_URL with an isolated PGLite dir (or dedicated non-prod DB)
 * and ALLOW_DEV_FIXTURES=true for plan fixtures.
 *
 * Safety: refuses to run unless VERIFY_ISOLATED=1 (or PGLITE_DATA_DIR is set to a
 * non-default path). Never deletes ./dev.db.
 */
const BASE = process.env.VERIFY_BASE_URL || "http://127.0.0.1:3001";

function assertVerificationIsolation() {
  const dataDir = String(process.env.PGLITE_DATA_DIR || "").trim().replace(/\\/g, "/");
  const isolatedFlag = process.env.VERIFY_ISOLATED === "1";
  const normalized = dataDir.replace(/\/+$/, "").toLowerCase();
  const isDefault =
    !dataDir ||
    normalized === "dev.db" ||
    normalized === "./dev.db" ||
    normalized.endsWith("/dev.db");
  if (!isolatedFlag && isDefault) {
    console.error(
      "VERIFY_REFUSED: set VERIFY_ISOLATED=1 and start the app with PGLITE_DATA_DIR pointing at an isolated directory (e.g. ./.pglite-verify-e2e). Refusing to target the default ./dev.db."
    );
    process.exit(2);
  }
  if (dataDir && isDefault) {
    console.error(
      "VERIFY_REFUSED: PGLITE_DATA_DIR must not be ./dev.db for automated verification."
    );
    process.exit(2);
  }
}

assertVerificationIsolation();

function cookieJar() {
  let cookie = "";
  return {
    store(res) {
      const raw = res.headers.getSetCookie?.() || [];
      const single = res.headers.get("set-cookie");
      const parts = raw.length ? raw : single ? [single] : [];
      for (const p of parts) {
        const pair = p.split(";")[0];
        if (pair) cookie = cookie ? `${cookie}; ${pair}` : pair;
      }
    },
    header() {
      return cookie;
    },
  };
}

function authJar(token) {
  const jar = cookieJar();
  jar.token = token || "";
  const origHeader = jar.header.bind(jar);
  jar.header = () => origHeader();
  jar.authHeaders = () => ({
    ...(jar.header() ? { Cookie: jar.header() } : {}),
    ...(jar.token ? { Authorization: `Bearer ${jar.token}` } : {}),
  });
  return jar;
}

async function request(jar, path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(opts.headers || {}),
      ...(jar.authHeaders ? jar.authHeaders() : jar.header() ? { Cookie: jar.header() } : {}),
    },
  });
  jar.store(res);
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { res, body };
}

async function register(email, password, orgName) {
  const jar = authJar("");
  const { res, body } = await request(jar, "/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      email,
      password,
      companyName: orgName,
    }),
  });
  if (!res.ok) {
    const login = await request(jar, "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (!login.res.ok) {
      throw new Error(`Auth failed for ${email}: ${JSON.stringify(body || login.body)}`);
    }
    jar.token = login.body?.token || "";
    return jar;
  }
  jar.token = body?.token || "";
  return jar;
}

async function main() {
  const stamp = Date.now();
  const emailA = `yield-a-${stamp}@example.com`;
  const emailB = `yield-b-${stamp}@example.com`;
  const pass = "VerifyPass123!";

  console.log("Registering org A and org B…");
  const jarA = await register(emailA, pass, `Yield Org A ${stamp}`);
  const jarB = await register(emailB, pass, `Yield Org B ${stamp}`);

  console.log("Applying plan fixtures (A=pro, B=starter)…");
  const proFixture = await request(jarA, "/api/dev/fixtures/plan", {
    method: "POST",
    body: JSON.stringify({ planTier: "pro" }),
  });
  if (!proFixture.res.ok) {
    throw new Error(
      `Pro fixture failed (is ALLOW_DEV_FIXTURES=true?): ${JSON.stringify(proFixture.body)}`
    );
  }
  const starterFixture = await request(jarB, "/api/dev/fixtures/plan", {
    method: "POST",
    body: JSON.stringify({ planTier: "starter" }),
  });
  if (!starterFixture.res.ok) {
    throw new Error(`Starter fixture failed: ${JSON.stringify(starterFixture.body)}`);
  }

  console.log("Starter must be blocked from Pro analytics…");
  const starterAnalytics = await request(jarB, "/api/analytics/yield-waste");
  if (starterAnalytics.res.status !== 403) {
    throw new Error(
      `Expected starter analytics 403, got ${starterAnalytics.res.status}: ${JSON.stringify(starterAnalytics.body)}`
    );
  }
  if (starterAnalytics.body?.code !== "PLAN_UPGRADE_REQUIRED") {
    throw new Error(`Expected PLAN_UPGRADE_REQUIRED, got ${JSON.stringify(starterAnalytics.body)}`);
  }

  const measured = {
    ingredientName: "Pumpkin",
    preparationLabel: "Peeled",
    purchasedWeight: 5,
    purchasedWeightUnit: "kg",
    costMode: "total",
    costValue: 20,
    yieldMode: "measured",
    usableWeight: 3.5,
    usableWeightUnit: "kg",
    portionSizeGrams: 150,
    batchDate: "2026-03-01",
  };
  const estimated = {
    ingredientName: "Herbs",
    preparationLabel: "Picked",
    purchasedWeight: 1,
    purchasedWeightUnit: "kg",
    costMode: "per_kg",
    costValue: 28,
    yieldMode: "estimated",
    yieldPercent: 52,
    portionSizeGrams: 20,
    batchDate: "2026-03-02",
  };

  console.log("Creating measured + estimated batches for org A…");
  const createM = await request(jarA, "/api/yield-batches", {
    method: "POST",
    body: JSON.stringify(measured),
  });
  if (!createM.res.ok) throw new Error(`Create measured failed: ${JSON.stringify(createM.body)}`);
  const createE = await request(jarA, "/api/yield-batches", {
    method: "POST",
    body: JSON.stringify(estimated),
  });
  if (!createE.res.ok) throw new Error(`Create estimated failed: ${JSON.stringify(createE.body)}`);

  const measuredId = createM.body.batch.id;
  const estimatedId = createE.body.batch.id;
  console.log("IDs", { measuredId, estimatedId });

  const listA = await request(jarA, "/api/yield-batches");
  if (!listA.res.ok) throw new Error(`List A failed: ${JSON.stringify(listA.body)}`);
  const idsA = (listA.body.batches || []).map((b) => b.id);
  if (!idsA.includes(measuredId) || !idsA.includes(estimatedId)) {
    throw new Error("Org A list missing created batches");
  }

  console.log("Editing measured batch…");
  const updated = await request(jarA, `/api/yield-batches/${measuredId}`, {
    method: "PUT",
    body: JSON.stringify({
      ...measured,
      usableWeight: 4,
      preparationLabel: "Peeled edited",
    }),
  });
  if (!updated.res.ok) throw new Error(`Update failed: ${JSON.stringify(updated.body)}`);
  if (Math.abs(updated.body.batch.yieldPercent - 80) > 0.01) {
    throw new Error(`Expected 80% yield after edit, got ${updated.body.batch.yieldPercent}`);
  }

  console.log("CSV export…");
  const csv = await request(jarA, "/api/yield-batches/export.csv", {
    method: "POST",
    body: JSON.stringify({ ids: [measuredId, estimatedId] }),
  });
  if (!csv.res.ok) throw new Error(`CSV failed: ${JSON.stringify(csv.body)}`);
  if (typeof csv.body !== "string" || !csv.body.includes("Pumpkin")) {
    throw new Error("CSV missing Pumpkin");
  }
  if (!csv.body.includes("edible_cost_per_kg")) {
    throw new Error("CSV missing header");
  }

  console.log("Pro analytics yield-waste (measured only)…");
  const analytics = await request(jarA, "/api/analytics/yield-waste");
  if (!analytics.res.ok) {
    throw new Error(
      `Pro analytics failed: ${analytics.res.status} ${JSON.stringify(analytics.body)}`
    );
  }
  const batches = analytics.body.batches || [];
  if (!batches.some((b) => b.id === measuredId)) {
    throw new Error("Analytics missing measured batch");
  }
  if (batches.some((b) => b.id === estimatedId)) {
    throw new Error("Analytics incorrectly included estimated batch");
  }
  if (batches.find((b) => b.id === measuredId)?.preparationLabel !== "Peeled edited") {
    throw new Error("Analytics did not reflect edit");
  }

  console.log("Reload list and reopen measured row values…");
  const reload = await request(jarA, "/api/yield-batches");
  if (!reload.res.ok) throw new Error(`Reload list failed: ${JSON.stringify(reload.body)}`);
  const reopened = (reload.body.batches || []).find((b) => b.id === measuredId);
  if (!reopened) throw new Error("Measured batch missing after reload");
  if (reopened.preparationLabel !== "Peeled edited") {
    throw new Error("Reopened measured batch did not keep edited prep label");
  }
  if (Math.abs(Number(reopened.yieldPercent) - 80) > 0.01) {
    throw new Error(`Reopened yield expected 80, got ${reopened.yieldPercent}`);
  }

  console.log("Org B must not see org A batches…");
  const listB = await request(jarB, "/api/yield-batches");
  if (!listB.res.ok) throw new Error(`List B failed: ${JSON.stringify(listB.body)}`);
  const leak = (listB.body.batches || []).some(
    (b) => b.id === measuredId || b.id === estimatedId
  );
  if (leak) throw new Error("ORG SCOPING FAILURE: org B listed org A batches");

  const steal = await request(jarB, `/api/yield-batches/${measuredId}`, {
    method: "PUT",
    body: JSON.stringify(measured),
  });
  if (steal.res.status !== 404) {
    throw new Error(`Expected 404 updating foreign batch, got ${steal.res.status}`);
  }

  const stealCsv = await request(jarB, "/api/yield-batches/export.csv", {
    method: "POST",
    body: JSON.stringify({ ids: [measuredId] }),
  });
  if (!stealCsv.res.ok) {
    console.log("Org B CSV rejected (ok):", stealCsv.res.status);
  } else if (typeof stealCsv.body === "string" && stealCsv.body.includes("Pumpkin")) {
    throw new Error("ORG SCOPING FAILURE: org B exported org A CSV data");
  }

  const analyticsB = await request(jarB, "/api/analytics/yield-waste");
  if (analyticsB.res.status !== 403) {
    throw new Error(
      `Org B (starter) analytics expected 403, got ${analyticsB.res.status}`
    );
  }

  const deleteForeign = await request(jarB, `/api/yield-batches/${measuredId}`, {
    method: "DELETE",
  });
  if (deleteForeign.res.status !== 404) {
    throw new Error(
      `Expected 404 deleting foreign batch, got ${deleteForeign.res.status}`
    );
  }

  console.log("Deleting measured batch and confirming analytics…");
  const del = await request(jarA, `/api/yield-batches/${measuredId}`, {
    method: "DELETE",
  });
  if (!del.res.ok) throw new Error(`Delete failed: ${JSON.stringify(del.body)}`);

  const analyticsAfter = await request(jarA, "/api/analytics/yield-waste");
  if (!analyticsAfter.res.ok) {
    throw new Error(
      `Analytics after delete failed: ${analyticsAfter.res.status} ${JSON.stringify(analyticsAfter.body)}`
    );
  }
  if ((analyticsAfter.body.batches || []).some((b) => b.id === measuredId)) {
    throw new Error("Analytics still shows deleted measured batch");
  }

  // cleanup estimated
  await request(jarA, `/api/yield-batches/${estimatedId}`, { method: "DELETE" });

  console.log("VERIFY_OK");
}

main().catch((err) => {
  console.error("VERIFY_FAIL", err);
  process.exit(1);
});
