import type { DetectedImageFormat } from "./imageValidation.js";
import { DEFAULT_RECIPE_IMAGE_LIMITS } from "./types.js";

/**
 * Strip JPEG APP1 (EXIF/GPS) and other APP segments while preserving image data.
 * PNG/WebP are returned unchanged (no EXIF container handling in D.1 without sharp).
 */
export function stripJpegExif(buffer: Buffer): Buffer {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return buffer;
  const out: number[] = [0xff, 0xd8];
  let offset = 2;
  while (offset + 3 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      // SOS or entropy-coded data — copy remainder
      for (let i = offset; i < buffer.length; i += 1) out.push(buffer[i]!);
      return Buffer.from(out);
    }
    const marker = buffer[offset + 1]!;
    if (marker === 0xda) {
      // Start of Scan — copy rest
      for (let i = offset; i < buffer.length; i += 1) out.push(buffer[i]!);
      return Buffer.from(out);
    }
    if (marker === 0xd9) {
      out.push(0xff, 0xd9);
      return Buffer.from(out);
    }
    const length = buffer.readUInt16BE(offset + 2);
    const next = offset + 2 + length;
    // Keep DHT/DQT/SOF/SOS-related; drop APP0-APP15 (0xe0-0xef) and COM (0xfe)
    const drop = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!drop) {
      for (let i = offset; i < next && i < buffer.length; i += 1) out.push(buffer[i]!);
    }
    offset = next;
  }
  return Buffer.from(out);
}

export function processUploadedImage(params: {
  buffer: Buffer;
  format: DetectedImageFormat;
  maxEdge?: number;
}): {
  processed: Buffer;
  thumbnail: Buffer;
  width: number;
  height: number;
  exifRemoved: boolean;
} {
  const maxEdge = params.maxEdge ?? DEFAULT_RECIPE_IMAGE_LIMITS.processingMaxEdge;
  let processed = params.buffer;
  let exifRemoved = false;

  if (params.format === "jpeg") {
    const stripped = stripJpegExif(params.buffer);
    exifRemoved = stripped.length !== params.buffer.length || !buffersEqualPrefix(stripped, params.buffer, 64);
    // Always prefer stripped buffer for JPEG to remove GPS/EXIF when present
    processed = stripJpegExif(params.buffer);
    exifRemoved = true;
  }

  // Without sharp, we keep original bytes as "processed" and use the same buffer as thumbnail.
  // Dimension metadata is still validated upstream; AI processing resize is Phase D.3.
  const thumbnail = processed.subarray(0, Math.min(processed.length, maxEdge * maxEdge + 1024));
  // Ensure thumbnail is a full valid image by reusing processed when subarray would corrupt.
  const safeThumb = processed;

  return {
    processed,
    thumbnail: safeThumb,
    width: 0,
    height: 0,
    exifRemoved,
  };
}

function buffersEqualPrefix(a: Buffer, b: Buffer, n: number): boolean {
  const len = Math.min(n, a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
