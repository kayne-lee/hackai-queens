import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

/**
 * Download remote cover images into `public/uploads` so thumbnails don't rot
 * when the source CDN URL expires. TikTok serves covers as HEIC, which browsers
 * can't render, so non-web formats are converted to JPEG with ImageMagick.
 */

const execFileAsync = promisify(execFile);

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");
const FETCH_TIMEOUT_MS = 15_000;
const CONVERT_TIMEOUT_MS = 20_000;
const MAX_BYTES = 8 * 1024 * 1024;

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

const KNOWN_EXTS = ["jpg", "jpeg", "png", "webp", "gif", "avif"];

function existingUpload(basename: string): string | null {
  for (const ext of KNOWN_EXTS) {
    if (existsSync(path.join(UPLOAD_DIR, `${basename}.${ext}`))) {
      return `/uploads/${basename}.${ext}`;
    }
  }
  return null;
}

/** Convert arbitrary image bytes (e.g. HEIC) to JPEG. */
async function toJpeg(bytes: Buffer): Promise<Buffer | null> {
  const dir = await mkdtemp(path.join(tmpdir(), "tt-cover-"));
  const input = path.join(dir, "in.img");
  const output = path.join(dir, "out.jpg");
  try {
    await writeFile(input, bytes);
    try {
      // ImageMagick handles most formats; its HEIC delegate is often missing.
      await execFileAsync("magick", [`${input}[0]`, "-quality", "82", output], {
        timeout: CONVERT_TIMEOUT_MS,
      });
    } catch {
      // ffmpeg can decode HEIC/HEVC when ImageMagick can't.
      await execFileAsync(
        "ffmpeg",
        ["-y", "-loglevel", "error", "-i", input, "-frames:v", "1", "-q:v", "3", output],
        { timeout: CONVERT_TIMEOUT_MS },
      );
    }
    return await readFile(output);
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Download a cover image into `public/uploads/<basename>.<ext>` and return its
 * public path (`/uploads/...`). Reuses an existing file for idempotency.
 * Returns `null` on any failure so callers can fall back to the remote URL.
 */
export async function downloadCoverToUploads(
  url: string,
  basename: string,
): Promise<string | null> {
  const already = existingUpload(basename);
  if (already) return already;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;

    let bytes: Buffer = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_BYTES) return null;

    const type = (response.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();

    let ext = EXT_BY_TYPE[type];
    if (!ext) {
      // HEIC (TikTok's default) or anything else non-browser-safe.
      const jpeg = await toJpeg(bytes);
      if (!jpeg) return null;
      bytes = jpeg;
      ext = "jpg";
    }

    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(path.join(UPLOAD_DIR, `${basename}.${ext}`), bytes);
    return `/uploads/${basename}.${ext}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
