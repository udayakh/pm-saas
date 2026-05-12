/**
 * Storage abstraction.
 *
 * Swap implementations via STORAGE_DRIVER env var:
 *   - "local" → writes to ./public/uploads (served by Next.js)
 *   - "s3"    → uses S3-compatible object storage
 *
 * The S3 driver is scaffolded; uncomment and wire up `@aws-sdk/client-s3`
 * when you're ready to ship to production.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";

export interface StoredFile {
  storageKey: string;
  url: string | null;
}

export interface StorageDriver {
  put(args: { buffer: Buffer; filename: string; contentType: string; ownerId: string }): Promise<StoredFile>;
  delete(storageKey: string): Promise<void>;
  /** Builds a public URL (or signed URL) for the given key, if applicable. */
  publicUrl(storageKey: string): string | null;
}

// ---------- Local driver ----------

class LocalDriver implements StorageDriver {
  private root: string;
  private publicPrefix: string;
  constructor() {
    this.root = path.resolve(process.cwd(), process.env.STORAGE_LOCAL_DIR || "./public/uploads");
    this.publicPrefix = process.env.STORAGE_PUBLIC_PREFIX || "/uploads";
  }
  async put({ buffer, filename, ownerId }: { buffer: Buffer; filename: string; contentType: string; ownerId: string }) {
    const safeName = filename.replace(/[^\w.\-]+/g, "_").slice(0, 80);
    const key = path.posix.join(ownerId, `${nanoid(12)}-${safeName}`);
    const abs = path.join(this.root, key);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, buffer);
    return { storageKey: key, url: this.publicUrl(key) };
  }
  async delete(storageKey: string) {
    const abs = path.join(this.root, storageKey);
    await fs.unlink(abs).catch(() => { /* already gone */ });
  }
  publicUrl(storageKey: string) {
    return `${this.publicPrefix}/${storageKey}`;
  }
}

// ---------- S3 driver (scaffolded) ----------

class S3Driver implements StorageDriver {
  async put(_: { buffer: Buffer; filename: string; contentType: string; ownerId: string }): Promise<StoredFile> {
    throw new Error("S3 storage not configured. Install @aws-sdk/client-s3 and implement S3Driver.");
    // Implementation outline:
    //   const s3 = new S3Client({ region: process.env.S3_REGION, endpoint: process.env.S3_ENDPOINT, credentials: { ... } });
    //   const key = `${ownerId}/${nanoid(12)}-${safeName}`;
    //   await s3.send(new PutObjectCommand({ Bucket, Key: key, Body: buffer, ContentType: contentType }));
    //   return { storageKey: key, url: `https://${Bucket}.s3.${region}.amazonaws.com/${key}` };
  }
  async delete(_storageKey: string) {
    throw new Error("S3 storage not configured.");
  }
  publicUrl(storageKey: string) {
    const b = process.env.S3_BUCKET; const r = process.env.S3_REGION;
    return b && r ? `https://${b}.s3.${r}.amazonaws.com/${storageKey}` : null;
  }
}

// ---------- Factory ----------

let driver: StorageDriver | null = null;
export function storage(): StorageDriver {
  if (driver) return driver;
  const which = (process.env.STORAGE_DRIVER || "local").toLowerCase();
  driver = which === "s3" ? new S3Driver() : new LocalDriver();
  return driver;
}
