import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { execSync } from "node:child_process";

const ROOT = path.resolve("marketing/corrected-assets-v2");
const ZIP = path.resolve("CaterCalcPro-Video-01-Corrected-Assets-v2.zip");
const FFPROBE =
  process.env.FFPROBE_PATH ||
  "C:\\Users\\Rodrigo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffprobe.exe";

async function sha256(file) {
  const data = await fs.readFile(file);
  return crypto.createHash("sha256").update(data).digest("hex");
}

function ffprobe(file) {
  return new Promise((resolve, reject) => {
    const cp = spawn(
      FFPROBE,
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,r_frame_rate,duration,codec_name,pix_fmt",
        "-of",
        "json",
        file,
      ],
      { windowsHide: true }
    );
    let stdout = "";
    cp.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    cp.on("close", (code) => (code === 0 ? resolve(JSON.parse(stdout)) : reject(new Error("ffprobe"))));
  });
}

async function walk(dir, acc = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await walk(full, acc);
    else acc.push(full);
  }
  return acc;
}

async function main() {
  const gitBranch = execSync("git branch --show-current", { encoding: "utf8" }).trim();
  const gitSha = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const gitStatus = execSync("git status -sb", { encoding: "utf8" }).trim();

  const files = (await walk(ROOT)).filter((f) => !f.endsWith(".zip"));
  const checksums = [];
  for (const f of files) {
    checksums.push({
      path: path.relative(process.cwd(), f).replace(/\\/g, "/"),
      sha256: await sha256(f),
      bytes: (await fs.stat(f)).size,
    });
  }

  const mp4s = files.filter((f) => f.endsWith(".mp4"));
  const probes = {};
  for (const mp4 of mp4s) {
    probes[path.basename(mp4)] = await ffprobe(mp4);
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    git: { branch: gitBranch, commit: gitSha, status: gitStatus },
    recordings: mp4s.map((f) => path.basename(f)),
    checksums,
    ffprobe: probes,
  };

  await fs.mkdir(path.join(ROOT, "reports"), { recursive: true });
  await fs.writeFile(path.join(ROOT, "reports", "package-manifest.json"), JSON.stringify(manifest, null, 2));

  if (process.platform === "win32") {
    const ps = `Compress-Archive -Path '${ROOT}\\*' -DestinationPath '${ZIP}' -Force`;
    spawn("powershell", ["-NoProfile", "-Command", ps], { stdio: "inherit" });
    await new Promise((r) => setTimeout(r, 8000));
  }

  console.log(JSON.stringify({ zip: ZIP, files: checksums.length }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});