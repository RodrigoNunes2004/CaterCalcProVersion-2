import { createHash, randomUUID } from "crypto";
import { mkdir, readFile, unlink, writeFile, access, readdir, stat } from "fs/promises";
import path from "path";
import type { ImageObjectStorage, StoredImageObject } from "./types.js";

export function buildOrgStorageKey(params: {
  organizationId: string;
  imageId: string;
  kind: "original" | "thumbnail";
  extension: string;
}): string {
  const ext = params.extension.replace(/^\./, "") || "bin";
  return `org/${params.organizationId}/recipe-images/${params.imageId}/${params.kind}.${ext}`;
}

export function createMemoryImageStorage(): ImageObjectStorage & {
  _store: Map<string, { body: Buffer; mimeType: string }>;
} {
  const store = new Map<string, { body: Buffer; mimeType: string }>();
  return {
    _store: store,
    async putObject({ storageKey, body, mimeType }) {
      store.set(storageKey, { body: Buffer.from(body), mimeType });
      return { storageKey, sizeBytes: body.length, mimeType };
    },
    async getObject(storageKey) {
      const hit = store.get(storageKey);
      return hit ? Buffer.from(hit.body) : null;
    },
    async deleteObject(storageKey) {
      store.delete(storageKey);
    },
    async exists(storageKey) {
      return store.has(storageKey);
    },
  };
}

export function createLocalImageStorage(rootDir?: string): ImageObjectStorage {
  const root =
    rootDir ||
    process.env.RECIPE_IMAGE_STORAGE_DIR ||
    path.resolve(process.cwd(), ".recipe-image-storage");

  async function resolveSafePath(storageKey: string): Promise<string> {
    if (!storageKey || storageKey.includes("..") || path.isAbsolute(storageKey)) {
      throw new Error("Invalid storage key.");
    }
    const full = path.resolve(root, storageKey);
    if (!full.startsWith(path.resolve(root))) {
      throw new Error("Invalid storage key path.");
    }
    return full;
  }

  return {
    async putObject({ storageKey, body, mimeType }): Promise<StoredImageObject> {
      const full = await resolveSafePath(storageKey);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, body);
      // mime sidecar for local retrieval metadata
      await writeFile(`${full}.mime`, mimeType, "utf8");
      return { storageKey, sizeBytes: body.length, mimeType };
    },
    async getObject(storageKey) {
      try {
        const full = await resolveSafePath(storageKey);
        return await readFile(full);
      } catch {
        return null;
      }
    },
    async deleteObject(storageKey) {
      try {
        const full = await resolveSafePath(storageKey);
        await unlink(full);
        await unlink(`${full}.mime`).catch(() => undefined);
      } catch {
        // ignore missing
      }
    },
    async exists(storageKey) {
      try {
        const full = await resolveSafePath(storageKey);
        await access(full);
        return true;
      } catch {
        return false;
      }
    },
  };
}

let singleton: ImageObjectStorage | null = null;

/**
 * Hosted serverless (Vercel) has no durable local filesystem and no approved Blob yet.
 * Fail closed rather than silently accepting uploads that disappear between invocations.
 */
export function isRecipeImageStorageUnavailable(): boolean {
  const mode = String(process.env.RECIPE_IMAGE_STORAGE || "").toLowerCase();
  if (mode === "memory" || process.env.NODE_ENV === "test") return false;
  if (mode === "local" || mode === "filesystem") {
    // Explicit local opt-in only for non-serverless development.
    if (process.env.VERCEL === "1") return true;
    return false;
  }
  if (process.env.VERCEL === "1" || process.env.NODE_ENV === "production") {
    // Production/preview without an approved durable adapter.
    return mode !== "blob" && mode !== "s3";
  }
  return false;
}

export function getRecipeImageObjectStorage(): ImageObjectStorage {
  if (singleton) return singleton;
  const mode = String(process.env.RECIPE_IMAGE_STORAGE || "").toLowerCase();
  if (mode === "memory" || process.env.NODE_ENV === "test") {
    singleton = createMemoryImageStorage();
    return singleton;
  }
  if (isRecipeImageStorageUnavailable()) {
    throw Object.assign(
      new Error(
        "Recipe image storage is not configured for this environment. Text-only AI recipe generation remains available. Durable object storage (e.g. Vercel Blob) requires separate approval."
      ),
      { status: 503, code: "IMAGE_STORAGE_UNAVAILABLE" }
    );
  }
  // No paid Vercel Blob without approval — local filesystem for development only.
  singleton = createLocalImageStorage();
  return singleton;
}

export function resetRecipeImageObjectStorageForTests(storage?: ImageObjectStorage) {
  singleton = storage || createMemoryImageStorage();
  return singleton;
}

export function contentHash(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function newImageId(): string {
  return randomUUID();
}

export async function measureLocalStorageBytes(rootDir?: string): Promise<number> {
  const root =
    rootDir ||
    process.env.RECIPE_IMAGE_STORAGE_DIR ||
    path.resolve(process.cwd(), ".recipe-image-storage");
  async function walk(dir: string): Promise<number> {
    let total = 0;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return 0;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) total += await walk(full);
      else {
        try {
          total += (await stat(full)).size;
        } catch {
          /* skip */
        }
      }
    }
    return total;
  }
  return walk(root);
}
