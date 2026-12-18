import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

const RECORDINGS = path.resolve("marketing/video-01/recordings");
const REPORT = path.resolve("marketing/video-01/reports/mp4-transcode-report.json");

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const cp = spawn(cmd, args, { windowsHide: true });
    let stderr = "";
    cp.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    cp.on("error", reject);
    cp.on("close", (code) => {
      if (code !== 0) reject(new Error(`${cmd} exited ${code}: ${stderr}`));
      else resolve(stderr);
    });
  });
}

async function ffprobeJson(file, ffprobe) {
  const args = [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height,r_frame_rate,duration,codec_name,pix_fmt",
    "-show_entries",
    "format=duration",
    "-of",
    "json",
    file,
  ];
  const out = await new Promise((resolve, reject) => {
    const cp = spawn(ffprobe, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    cp.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    cp.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    cp.on("error", reject);
    cp.on("close", (code) => {
      if (code !== 0) reject(new Error(stderr));
      else resolve(stdout);
    });
  });
  return JSON.parse(out);
}

function parseFps(rate) {
  if (!rate || !rate.includes("/")) return null;
  const [n, d] = rate.split("/").map(Number);
  return d ? n / d : n;
}

async function main() {
  const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
  const ffprobe = process.env.FFPROBE_PATH || "ffprobe";

  const files = (await fs.readdir(RECORDINGS))
    .filter((f) => f.toLowerCase().endsWith(".webm"))
    .sort();

  const results = [];
  for (const webm of files) {
    const input = path.join(RECORDINGS, webm);
    const mp4 = path.join(RECORDINGS, webm.replace(/\.webm$/i, ".mp4"));
    const args = [
      "-y",
      "-i",
      input,
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "25",
      "-vf",
      "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2",
      "-movflags",
      "+faststart",
      "-an",
      mp4,
    ];
    try {
      await run(ffmpeg, args);
      const probe = await ffprobeJson(mp4, ffprobe);
      const stream = probe.streams?.[0] || {};
      const fps = parseFps(stream.r_frame_rate);
      results.push({
        webm,
        mp4: path.basename(mp4),
        status: "success",
        durationSeconds: Number(stream.duration || probe.format?.duration || 0),
        resolution: stream.width && stream.height ? `${stream.width}x${stream.height}` : null,
        frameRate: fps,
        codec: stream.codec_name,
        pixFmt: stream.pix_fmt,
      });
    } catch (error) {
      results.push({
        webm,
        status: "failed",
        error: String(error),
      });
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    ffmpeg,
    ffprobe,
    successful: results.filter((r) => r.status === "success").length,
    failed: results.filter((r) => r.status === "failed").length,
    results,
  };
  await fs.writeFile(REPORT, JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report, null, 2));
  if (report.failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});