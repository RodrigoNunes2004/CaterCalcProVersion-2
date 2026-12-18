import { DEFAULT_RECIPE_IMAGE_LIMITS, type RecipeImageLimits } from "./types.js";

export type DetectedImageFormat = "jpeg" | "png" | "webp";

export type ImageValidationResult =
  | {
      ok: true;
      format: DetectedImageFormat;
      mimeType: string;
      width: number;
      height: number;
      sizeBytes: number;
    }
  | {
      ok: false;
      code: string;
      message: string;
    };

const JPEG_MIME = "image/jpeg";
const PNG_MIME = "image/png";
const WEBP_MIME = "image/webp";

export function detectImageFormat(buffer: Buffer): DetectedImageFormat | null {
  if (buffer.length < 12) return null;
  // JPEG SOI
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "jpeg";
  // PNG signature
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }
  // RIFF....WEBP
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }
  // HEIC/HEIF ftyp brands — unsupported for storage in D.1/D.2
  if (buffer.toString("ascii", 4, 8) === "ftyp") {
    const brand = buffer.toString("ascii", 8, 12);
    if (/heic|heif|mif1|msf1/i.test(brand)) return null;
  }
  return null;
}

export function isHeicBuffer(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  if (buffer.toString("ascii", 4, 8) !== "ftyp") return false;
  return /heic|heif|mif1|msf1/i.test(buffer.toString("ascii", 8, 12));
}

function readPngDimensions(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 24) return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (!width || !height) return null;
  return { width, height };
}

function readJpegDimensions(buffer: Buffer): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    const length = buffer.readUInt16BE(offset + 2);
    // SOF0 / SOF2
    if (marker === 0xc0 || marker === 0xc2) {
      const height = buffer.readUInt16BE(offset + 5);
      const width = buffer.readUInt16BE(offset + 7);
      if (!width || !height) return null;
      return { width, height };
    }
    offset += 2 + length;
  }
  return null;
}

function readWebpDimensions(buffer: Buffer): { width: number; height: number } | null {
  // VP8X
  const vp8x = buffer.indexOf(Buffer.from("VP8X"));
  if (vp8x > 0 && vp8x + 18 <= buffer.length) {
    const width =
      1 + buffer[vp8x + 12]! + (buffer[vp8x + 13]! << 8) + (buffer[vp8x + 14]! << 16);
    const height =
      1 + buffer[vp8x + 15]! + (buffer[vp8x + 16]! << 8) + (buffer[vp8x + 17]! << 16);
    return { width, height };
  }
  // VP8 
  const vp8 = buffer.indexOf(Buffer.from("VP8 "));
  if (vp8 > 0 && vp8 + 18 <= buffer.length) {
    const width = buffer.readUInt16LE(vp8 + 14) & 0x3fff;
    const height = buffer.readUInt16LE(vp8 + 16) & 0x3fff;
    if (width && height) return { width, height };
  }
  // VP8L
  const vp8l = buffer.indexOf(Buffer.from("VP8L"));
  if (vp8l > 0 && vp8l + 9 <= buffer.length) {
    const bits = buffer.readUInt32LE(vp8l + 5);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }
  return null;
}

export function readImageDimensions(
  buffer: Buffer,
  format: DetectedImageFormat
): { width: number; height: number } | null {
  if (format === "png") return readPngDimensions(buffer);
  if (format === "jpeg") return readJpegDimensions(buffer);
  return readWebpDimensions(buffer);
}

export function mimeForFormat(format: DetectedImageFormat): string {
  if (format === "jpeg") return JPEG_MIME;
  if (format === "png") return PNG_MIME;
  return WEBP_MIME;
}

export function sanitizeImageFilename(filename: string): string {
  const base = String(filename || "image")
    .replace(/\\/g, "/")
    .split("/")
    .pop()!
    .replace(/[^\w.\-]+/g, "_")
    .slice(0, 120);
  return base || "image";
}

export function validateImageBuffer(
  buffer: Buffer,
  declaredMime?: string | null,
  limits: RecipeImageLimits = DEFAULT_RECIPE_IMAGE_LIMITS
): ImageValidationResult {
  const sizeBytes = buffer.length;
  if (!sizeBytes) {
    return { ok: false, code: "EMPTY_FILE", message: "Image file is empty." };
  }
  if (sizeBytes > limits.maxFileBytes) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      message: `Image exceeds maximum size of ${Math.round(limits.maxFileBytes / (1024 * 1024))} MB.`,
    };
  }
  if (isHeicBuffer(buffer)) {
    return {
      ok: false,
      code: "HEIC_UNSUPPORTED",
      message:
        "HEIC/HEIF iPhone photos are not supported for upload yet. Convert to JPEG or PNG in Photos/Files before uploading.",
    };
  }

  const format = detectImageFormat(buffer);
  if (!format) {
    return {
      ok: false,
      code: "UNSUPPORTED_OR_CORRUPT",
      message: "Unsupported or corrupted image. Use JPEG, PNG or WebP.",
    };
  }

  const mimeType = mimeForFormat(format);
  if (declaredMime) {
    const declared = declaredMime.toLowerCase().split(";")[0]!.trim();
    const aliases: Record<string, string> = {
      "image/jpg": JPEG_MIME,
      "image/pjpeg": JPEG_MIME,
      "image/x-png": PNG_MIME,
    };
    const normalised = aliases[declared] || declared;
    if (normalised && normalised !== mimeType && normalised !== "application/octet-stream") {
      return {
        ok: false,
        code: "MIME_MISMATCH",
        message: `Declared type ${declaredMime} does not match file signature (${mimeType}).`,
      };
    }
  }

  const dims = readImageDimensions(buffer, format);
  if (!dims) {
    return {
      ok: false,
      code: "CORRUPT_DIMENSIONS",
      message: "Unable to read image dimensions. File may be corrupted.",
    };
  }
  if (dims.width > limits.maxWidth || dims.height > limits.maxHeight) {
    return {
      ok: false,
      code: "DIMENSIONS_TOO_LARGE",
      message: `Image dimensions ${dims.width}×${dims.height} exceed limits.`,
    };
  }
  if (dims.width * dims.height > limits.maxDecodedPixels) {
    return {
      ok: false,
      code: "DECODED_PIXELS_TOO_LARGE",
      message: "Decoded image pixel count exceeds safe processing limits.",
    };
  }

  return {
    ok: true,
    format,
    mimeType,
    width: dims.width,
    height: dims.height,
    sizeBytes,
  };
}
