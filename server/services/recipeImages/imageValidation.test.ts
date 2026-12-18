import { describe, expect, it } from "vitest";
import {
  isHeicBuffer,
  sanitizeImageFilename,
  validateImageBuffer,
} from "./imageValidation.js";
import { stripJpegExif } from "./imageProcessing.js";

function pngBuffer(): Buffer {
  const base64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  return Buffer.from(base64, "base64");
}

function jpegBuffer(): Buffer {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff,
    0xd9,
  ]);
}

function webpBuffer(): Buffer {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8);
  buf.write("VP8X", 12);
  buf.writeUInt32LE(10, 16);
  return buf;
}

describe("imageValidation", () => {
  it("accepts valid PNG", () => {
    const result = validateImageBuffer(pngBuffer(), "image/png");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.format).toBe("png");
      expect(result.width).toBe(1);
      expect(result.height).toBe(1);
    }
  });

  it("accepts constructed JPEG", () => {
    const result = validateImageBuffer(jpegBuffer(), "image/jpeg");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.format).toBe("jpeg");
  });

  it("accepts constructed WebP", () => {
    const result = validateImageBuffer(webpBuffer(), "image/webp");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.format).toBe("webp");
  });

  it("rejects mismatched MIME vs signature", () => {
    const result = validateImageBuffer(pngBuffer(), "image/jpeg");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("MIME_MISMATCH");
  });

  it("rejects unsupported or corrupt buffers", () => {
    const result = validateImageBuffer(Buffer.from("not-an-image"), "image/png");
    expect(result.ok).toBe(false);
  });

  it("rejects oversized files", () => {
    const big = Buffer.concat([pngBuffer(), Buffer.alloc(11 * 1024 * 1024)]);
    const result = validateImageBuffer(big);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("FILE_TOO_LARGE");
  });

  it("rejects HEIC with clear guidance", () => {
    const buf = Buffer.alloc(16);
    buf.write("ftyp", 4);
    buf.write("heic", 8);
    expect(isHeicBuffer(buf)).toBe(true);
    const result = validateImageBuffer(buf);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("HEIC_UNSUPPORTED");
  });

  it("sanitises unsafe filenames", () => {
    expect(sanitizeImageFilename("../../etc/passwd.jpg")).toBe("passwd.jpg");
  });

  it("strips JPEG APP segments (EXIF/GPS)", () => {
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x06, 0x45, 0x78, 0x69, 0x66, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00,
      0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9,
    ]);
    const stripped = stripJpegExif(jpeg);
    expect(stripped[0]).toBe(0xff);
    expect(stripped[1]).toBe(0xd8);
    expect(stripped.includes(Buffer.from([0xff, 0xe1]))).toBe(false);
  });
});
