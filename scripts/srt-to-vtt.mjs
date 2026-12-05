import fs from "node:fs";

const srtPath = process.argv[2];
const vttPath = process.argv[3];
if (!srtPath || !vttPath) {
  console.error("Usage: node scripts/srt-to-vtt.mjs <input.srt> <output.vtt>");
  process.exit(1);
}

const srt = fs.readFileSync(srtPath, "utf8");
const blocks = srt.trim().split(/\n\s*\n/);
const lines = ["WEBVTT", ""];

for (const block of blocks) {
  const rows = block.split("\n").filter(Boolean);
  if (rows.length < 2) continue;
  const timeLine = rows.find((r) => r.includes("-->"));
  if (!timeLine) continue;
  const text = rows.slice(rows.indexOf(timeLine) + 1).join("\n");
  const vttTime = timeLine.replace(/,/g, ".");
  lines.push(vttTime, text, "");
}

fs.writeFileSync(vttPath, lines.join("\n"), "utf8");
console.log(`Wrote ${vttPath}`);