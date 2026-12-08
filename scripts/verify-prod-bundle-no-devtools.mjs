import fs from "fs";
import path from "path";

const distDir = path.resolve("dist/public");
if (!fs.existsSync(distDir)) {
  console.error("dist/public missing — run pnpm run build first");
  process.exit(1);
}

const needles = [
  "react-query-devtools",
  "@tanstack/react-query-devtools",
  "tsqd-open-btn",
  "ReactQueryDevtools",
  "TanStack Query Devtools",
];

const hits = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (!/\.(js|css|html|map)$/i.test(entry.name)) continue;
    const text = fs.readFileSync(full, "utf8");
    for (const needle of needles) {
      if (text.includes(needle)) {
        hits.push({ file: path.relative(process.cwd(), full), needle });
      }
    }
  }
}

walk(distDir);

if (hits.length) {
  console.error("React Query Devtools markers found in production bundle:");
  for (const hit of hits) console.error(` - ${hit.file}: ${hit.needle}`);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      distDir: "dist/public",
      checkedNeedles: needles,
      at: new Date().toISOString(),
    },
    null,
    2
  )
);
