import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

/**
 * Download remote cover images into `public/uploads` so thumbnails don't rot
 * when the source CDN URL expires. TikTok serves covers as HEIC, which browsers
 * can't render, so non-web formats are converted to JPEG (ImageMagick, ffmpeg,
 * or macOS `sips`, whichever is available).
 */

const execFileAsync = promisify(execFile);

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

function existingUpload(basename: string, publicDir: string): string | null {
  for (const ext of KNOWN_EXTS) {
    if (existsSync(path.join(process.cwd(), "public", publicDir, `${basename}.${ext}`))) {
      return `/${publicDir}/${basename}.${ext}`;
    }
  }
  return null;
}

/** Convert arbitrary image bytes (e.g. HEIC) to JPEG, optionally downscaled. */
async function toJpeg(bytes: Buffer, maxDimension?: number): Promise<Buffer | null> {
  const dir = await mkdtemp(path.join(tmpdir(), "tt-cover-"));
  const input = path.join(dir, "in.img");
  const output = path.join(dir, "out.jpg");
  try {
    await writeFile(input, bytes);
    const converters: [string, string[]][] = [
      // ImageMagick handles most formats; its HEIC delegate is often missing.
      ["magick", [`${input}[0]`, ...(maxDimension ? ["-resize", `${maxDimension}x${maxDimension}>`] : []), "-quality", "82", output]],
      // ffmpeg can decode HEIC/HEVC when ImageMagick can't.
      ["ffmpeg", ["-y", "-loglevel", "error", "-i", input, "-frames:v", "1", ...(maxDimension ? ["-vf", `scale='min(${maxDimension},iw)':-2`] : []), "-q:v", "3", output]],
      // macOS ships `sips`, which decodes HEIC natively (no installs needed).
      ["sips", ["-s", "format", "jpeg", "-s", "formatOptions", "82", ...(maxDimension ? ["-Z", String(maxDimension)] : []), input, "--out", output]],
    ];
    for (const [command, args] of converters) {
      try {
        await execFileAsync(command, args, { timeout: CONVERT_TIMEOUT_MS });
        if (existsSync(output)) return await readFile(output);
      } catch {
        // try the next converter
      }
    }
    return null;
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
  /** Folder under `public/` (default "uploads", which is gitignored). */
  publicDir = "uploads",
  /** Re-encode as a JPEG no larger than this (px); keeps stored thumbs small. */
  maxDimension?: number,
): Promise<string | null> {
  const already = existingUpload(basename, publicDir);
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

    let ext = maxDimension ? undefined : EXT_BY_TYPE[type];
    if (!ext) {
      // HEIC (TikTok's default) or anything else non-browser-safe.
      // HEIC must convert; browser-safe formats fall back to the original
      // bytes if no converter is available.
      const jpeg = await toJpeg(bytes, maxDimension);
      if (jpeg) {
        bytes = jpeg;
        ext = "jpg";
      } else {
        ext = EXT_BY_TYPE[type];
        if (!ext) return null;
      }
    }

    const dir = path.join(process.cwd(), "public", publicDir);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${basename}.${ext}`), bytes);
    return `/${publicDir}/${basename}.${ext}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
