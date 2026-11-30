import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

type EncryptedPayload = {
  iv: string;
  tag: string;
  data: string;
};

function resolveEncryptionKey(): Buffer {
  const raw = String(process.env.XERO_TOKEN_ENCRYPTION_KEY || "").trim();
  if (!raw) {
    throw new Error("Missing XERO_TOKEN_ENCRYPTION_KEY");
  }
  // Accept either 32-byte raw text or arbitrary text hashed into AES-256 key.
  const direct = Buffer.from(raw, "utf8");
  if (direct.length === 32) return direct;
  return createHash("sha256").update(raw).digest();
}

export function encryptJsonToken(value: unknown): string {
  const key = resolveEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(value), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payload: EncryptedPayload = {
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: ciphertext.toString("base64"),
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
}

export function decryptJsonToken<T>(encrypted: string): T {
  const key = resolveEncryptionKey();
  const decoded = Buffer.from(String(encrypted || ""), "base64").toString("utf8");
  const payload = JSON.parse(decoded) as EncryptedPayload;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.data, "base64")),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString("utf8")) as T;
}
