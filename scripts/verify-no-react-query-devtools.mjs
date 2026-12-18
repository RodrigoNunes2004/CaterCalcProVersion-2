#!/usr/bin/env node
/**
 * Ensures React Query Devtools cannot ship or remount accidentally.
 * Checks package.json direct deps, source imports, and (if present) production bundle.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const FORBIDDEN = [
  "@tanstack/react-query-devtools",
  "@tanstack/query-devtools",
  "ReactQueryDevtools",
  "ReactQueryDevtoolsPanel",
  "QueryDevtoolsGate",
  "tsqd-open-btn",
];

const errors = [];

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name === "dist" || ent.name === ".git") continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, exts, out);
    else if (exts.some((e) => ent.name.endsWith(e))) out.push(p);
  }
  return out;
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
  const deps = pkg[section] || {};
  for (const name of Object.keys(deps)) {
    if (/react-query-devtools|query-devtools/i.test(name)) {
      errors.push(`${section} still lists ${name}`);
    }
  }
}

const sourceFiles = [
  ...walk(path.join(root, "src"), [".ts", ".tsx", ".js", ".jsx"]),
  ...walk(path.join(root, "scripts"), [".mjs", ".js"]),
  path.join(root, "vite.config.ts"),
].filter(
  (p) =>
    !p.includes("verify-no-react-query-devtools") &&
    !p.includes("verify-prod-bundle-no-devtools") &&
    !p.includes("verify-landing-no-devtools") &&
    !p.includes("noReactQueryDevtools.test")
);

for (const file of sourceFiles) {
  const text = fs.readFileSync(file, "utf8");
  for (const needle of FORBIDDEN) {
    if (text.includes(needle)) {
      errors.push(`${path.relative(root, file)} contains "${needle}"`);
    }
  }
}

const gatePaths = [
  "src/components/QueryDevtoolsGate.tsx",
  "src/components/QueryDevtoolsGate.dev.tsx",
  "src/components/QueryDevtoolsGate.stub.tsx",
];
for (const rel of gatePaths) {
  if (fs.existsSync(path.join(root, rel))) {
    errors.push(`${rel} must be deleted`);
  }
}

const distDir = path.join(root, "dist", "public");
if (fs.existsSync(distDir)) {
  const assets = walk(distDir, [".js", ".css", ".html"]);
  for (const file of assets) {
    const text = fs.readFileSync(file, "utf8");
    for (const needle of FORBIDDEN) {
      if (text.includes(needle)) {
        errors.push(`bundle ${path.relative(root, file)} contains "${needle}"`);
      }
    }
  }
}

if (errors.length) {
  console.error(JSON.stringify({ ok: false, errors }, null, 2));
  process.exit(1);
}

console.log(
  JSON.stringify({
    ok: true,
    checkedNeedles: FORBIDDEN,
    sourceFiles: sourceFiles.length,
    distPresent: fs.existsSync(distDir),
    at: new Date().toISOString(),
  })
);
