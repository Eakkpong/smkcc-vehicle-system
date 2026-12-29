import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import sharp from "sharp";

function getStorageRoot(): string {
  return path.resolve(process.env.STORAGE_ROOT ?? "./data/storage");
}

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]/g, "_");
}

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB hard cap per uploaded image
const ALLOWED_IMAGE_FORMATS = new Set(["jpeg", "png", "webp", "heif", "gif"]);

export async function saveCompressedPhoto(
  buffer: Buffer,
  category: "baseline" | "departure" | "return" | "emergency" | "fuel",
  entityId: string
): Promise<{ relativePath: string; sha256: string; sizeBytes: number }> {
  if (buffer.byteLength === 0) {
    throw new Error("ไฟล์รูปภาพว่างเปล่า");
  }
  if (buffer.byteLength > MAX_PHOTO_BYTES) {
    throw new Error("ขนาดไฟล์รูปภาพต้องไม่เกิน 10 MB");
  }

  const meta = await sharp(buffer).metadata();
  if (!meta.format || !ALLOWED_IMAGE_FORMATS.has(meta.format)) {
    throw new Error("อนุญาตเฉพาะไฟล์รูปภาพ (JPG, PNG, WebP, HEIF) เท่านั้น");
  }

  const root = getStorageRoot();
  const dir = path.join(root, "photos", sanitizeSegment(category));
  await fs.mkdir(dir, { recursive: true });

  const compressed = await sharp(buffer)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();

  const sha256 = crypto.createHash("sha256").update(compressed).digest("hex");
  const filename = `${sanitizeSegment(entityId)}_${Date.now()}_${sha256.slice(0, 8)}.jpg`;
  const fullPath = path.join(dir, filename);
  await fs.writeFile(fullPath, compressed);

  return {
    relativePath: `photos/${sanitizeSegment(category)}/${filename}`,
    sha256,
    sizeBytes: compressed.byteLength,
  };
}

export async function savePdfSnapshot(
  pdfBytes: Uint8Array,
  filenamePrefix: string
): Promise<{ relativePath: string; sha256: string }> {
  const root = getStorageRoot();
  const dir = path.join(root, "snapshots");
  await fs.mkdir(dir, { recursive: true });

  const buf = Buffer.from(pdfBytes);
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  const filename = `${sanitizeSegment(filenamePrefix)}_${Date.now()}_${sha256.slice(0, 8)}.pdf`;
  const fullPath = path.join(dir, filename);
  await fs.writeFile(fullPath, buf);

  return {
    relativePath: `snapshots/${filename}`,
    sha256,
  };
}

export async function readStoredFile(relativePath: string): Promise<Buffer> {
  const root = getStorageRoot();
  const normalized = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, "");
  const fullPath = path.resolve(root, normalized);

  if (!fullPath.startsWith(root)) {
    throw new Error("Invalid storage path");
  }

  return fs.readFile(fullPath);
}
