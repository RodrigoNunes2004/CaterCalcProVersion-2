/**
 * Read-only Neon development audit. Loads ONLY .env.neon-development.local.
 * Rejects any host other than the authorised development endpoint.
 * Never prints passwords or full connection strings.
 */
import fs from "fs";
import path from "path";
import { neon } from "@neondatabase/serverless";

const ENV_PATH = path.resolve(".env.neon-development.local");
const ALLOWED_ENDPOINT = "ep-dark-mouse-a7ko8gt8";
const FORBIDDEN_ENDPOINTS = ["ep-silent-fire-a7htukqc"];

function loadEnv(filePath) {
  const out = {};
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    let v = t.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

function hostOf(url) {
  return new URL(url).hostname;
}

function assertDevEndpoint(label, url) {
  const host = hostOf(url);
  if (!host.includes(ALLOWED_ENDPOINT)) {
    throw new Error(
      `${label}: refused host ${host} (expected endpoint ${ALLOWED_ENDPOINT})`
    );
  }
  for (const bad of FORBIDDEN_ENDPOINTS) {
    if (host.includes(bad)) {
      throw new Error(`${label}: refused production-like endpoint ${bad}`);
    }
  }
  return {
    label,
    host,
    pooled: host.includes("-pooler"),
    db: new URL(url).pathname.replace(/^\//, ""),
    user: new URL(url).username,
  };
}

function redact(msg) {
  return String(msg || "")
    .replace(/npg_[A-Za-z0-9]+/g, "npg_***")
    .replace(/:[^:@/]+@/g, ":***@");
}

async function main() {
  if (!fs.existsSync(ENV_PATH)) {
    throw new Error("Missing .env.neon-development.local");
  }
  const env = loadEnv(ENV_PATH);
  const pooledMeta = assertDevEndpoint("DATABASE_URL", env.DATABASE_URL);
  const directMeta = assertDevEndpoint(
    "DATABASE_URL_UNPOOLED",
    env.DATABASE_URL_UNPOOLED
  );
  if (directMeta.pooled) {
    throw new Error("DATABASE_URL_UNPOOLED must not use the pooler host");
  }
  if (!pooledMeta.pooled) {
    throw new Error("DATABASE_URL should use the pooler host for app runtime");
  }

  // Prefer direct connection for catalog introspection.
  // Neon HTTP driver is SELECT-oriented; avoid multi-statement transactions here.
  const sql = neon(env.DATABASE_URL_UNPOOLED);

  const identity = await sql`
    select
      current_database() as database,
      current_user as db_user,
      version() as version
  `;

  const schemas = await sql`
    select nspname as schema_name
    from pg_namespace
    where nspname not like 'pg_%'
      and nspname <> 'information_schema'
    order by nspname
  `;

  const tables = await sql`
    select table_schema, table_name
    from information_schema.tables
    where table_type = 'BASE TABLE'
      and table_schema not in ('pg_catalog', 'information_schema')
    order by table_schema, table_name
  `;

  const columns = await sql`
    select table_schema, table_name, column_name, data_type, udt_name, is_nullable, column_default,
           character_maximum_length, numeric_precision, numeric_scale
    from information_schema.columns
    where table_schema not in ('pg_catalog', 'information_schema')
    order by table_schema, table_name, ordinal_position
  `;

  const constraints = await sql`
    select
      tc.table_schema,
      tc.table_name,
      tc.constraint_name,
      tc.constraint_type,
      kcu.column_name,
      ccu.table_name as foreign_table_name,
      ccu.column_name as foreign_column_name
    from information_schema.table_constraints tc
    left join information_schema.key_column_usage kcu
      on tc.constraint_name = kcu.constraint_name
     and tc.table_schema = kcu.table_schema
    left join information_schema.constraint_column_usage ccu
      on ccu.constraint_name = tc.constraint_name
     and ccu.table_schema = tc.table_schema
    where tc.table_schema not in ('pg_catalog', 'information_schema')
    order by tc.table_schema, tc.table_name, tc.constraint_type, tc.constraint_name, kcu.ordinal_position
  `;

  const indexes = await sql`
    select schemaname, tablename, indexname, indexdef
    from pg_indexes
    where schemaname not in ('pg_catalog', 'information_schema')
    order by schemaname, tablename, indexname
  `;

  const drizzleReg = await sql`
    select
      to_regclass('public.__drizzle_migrations')::text as public_table,
      to_regclass('drizzle.__drizzle_migrations')::text as drizzle_schema_table
  `;

  let migrationRows = [];
  let drizzleMigrationsTable = null;
  if (drizzleReg[0]?.drizzle_schema_table) {
    drizzleMigrationsTable = drizzleReg[0].drizzle_schema_table;
    migrationRows = await sql`
      select id, hash, created_at
      from drizzle.__drizzle_migrations
      order by created_at, id
    `;
  } else if (drizzleReg[0]?.public_table) {
    drizzleMigrationsTable = drizzleReg[0].public_table;
    migrationRows = await sql`
      select id, hash, created_at
      from public.__drizzle_migrations
      order by created_at, id
    `;
  }

  const countSql = {
    organizations: () => sql`select count(*)::int as n from organizations`,
    users: () => sql`select count(*)::int as n from users`,
    recipes: () => sql`select count(*)::int as n from recipes`,
    ingredients: () => sql`select count(*)::int as n from ingredients`,
    events: () => sql`select count(*)::int as n from events`,
    menus: () => sql`select count(*)::int as n from menus`,
    inventory: () => sql`select count(*)::int as n from inventory`,
    yield_batches: () => sql`select count(*)::int as n from yield_batches`,
    event_payments: () => sql`select count(*)::int as n from event_payments`,
    event_quotes: () => sql`select count(*)::int as n from event_quotes`,
    xero_connections: () => sql`select count(*)::int as n from xero_connections`,
  };

  const existing = new Set(tables.map((t) => t.table_name));
  const counts = {};
  for (const [name, fn] of Object.entries(countSql)) {
    if (!existing.has(name)) {
      counts[name] = null;
      continue;
    }
    const rows = await fn();
    counts[name] = rows[0]?.n ?? 0;
  }

  let orgBillingSignals = null;
  if (existing.has("organizations")) {
    const orgCols = columns
      .filter((c) => c.table_name === "organizations")
      .map((c) => c.column_name);
    if (orgCols.includes("stripe_customer_id")) {
      const stripe = await sql`
        select
          count(*)::int as orgs_total,
          count(*) filter (
            where stripe_customer_id is not null and btrim(stripe_customer_id) <> ''
          )::int as orgs_with_stripe_customer_id,
          count(*) filter (
            where stripe_subscription_id is not null
              and btrim(coalesce(stripe_subscription_id, '')) <> ''
          )::int as orgs_with_stripe_subscription_id
        from organizations
      `;
      orgBillingSignals = stripe[0];
    } else {
      const basic = await sql`select count(*)::int as orgs_total from organizations`;
      orgBillingSignals = {
        ...basic[0],
        note: "stripe_customer_id column absent",
      };
    }
  }

  const yieldColumns = columns.filter((c) => c.table_name === "yield_batches");

  const report = {
    auditedAt: new Date().toISOString(),
    envFile: ".env.neon-development.local",
    allowDevFixtures: env.ALLOW_DEV_FIXTURES,
    aiRecipeProvider: env.AI_RECIPE_PROVIDER,
    connections: { pooled: pooledMeta, direct: directMeta },
    identity: {
      database: identity[0].database,
      db_user: identity[0].db_user,
      version: String(identity[0].version).split(" ").slice(0, 2).join(" "),
    },
    schemas: schemas.map((s) => s.schema_name),
    tables: tables.map((t) => `${t.table_schema}.${t.table_name}`),
    tableCount: tables.length,
    columnsByTable: columns.reduce((acc, c) => {
      const key = `${c.table_schema}.${c.table_name}`;
      (acc[key] ||= []).push({
        name: c.column_name,
        type: c.data_type,
        udt: c.udt_name,
        nullable: c.is_nullable,
        default: c.column_default,
        maxLen: c.character_maximum_length,
        precision: c.numeric_precision,
        scale: c.numeric_scale,
      });
      return acc;
    }, {}),
    constraints,
    indexes: indexes.map((i) => ({
      schema: i.schemaname,
      table: i.tablename,
      name: i.indexname,
      def: i.indexdef,
    })),
    drizzleMigrationsTable,
    drizzleMigrations: migrationRows.map((r) => ({
      id: r.id,
      hash: r.hash,
      created_at: r.created_at,
    })),
    counts,
    orgBillingSignals,
    yieldBatchesPresent: existing.has("yield_batches"),
    yieldBatchesColumns: yieldColumns.map((c) => ({
      name: c.column_name,
      type: c.data_type,
      udt: c.udt_name,
      nullable: c.is_nullable,
      default: c.column_default,
      precision: c.numeric_precision,
      scale: c.numeric_scale,
    })),
  };

  const outPath = path.resolve("docs", "_neon-dev-audit-raw.json");
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        ok: true,
        outPath: "docs/_neon-dev-audit-raw.json",
        tableCount: report.tableCount,
        schemas: report.schemas,
        yieldBatchesPresent: report.yieldBatchesPresent,
        drizzleMigrationsTable: report.drizzleMigrationsTable,
        migrationCount: report.drizzleMigrations.length,
        identity: report.identity,
        sampleTables: report.tables.slice(0, 30),
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: redact(err?.message || err) }));
  process.exit(1);
});
