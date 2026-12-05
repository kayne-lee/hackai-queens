/**
 * Backfill empty TikTok captions in a committed creator snapshot by having a
 * vision model transcribe the cached cover frames (TikTok "dynamic covers",
 * i.e. animated WebP) — far more accurate than OCR on those tiny ~248x330
 * images.
 *
 *   pnpm ocr:captions                  # write captions into the snapshot
 *   pnpm ocr:captions --dry-run        # preview only (no writes)
 *   pnpm ocr:captions --frames 5       # send more frames per video
 *   pnpm ocr:captions --only 77153...  # process a single video id
 *   pnpm ocr:captions --handle naveini # pick a different snapshot
 *   pnpm ocr:captions --model qwen4-max
 *
 * Frames are extracted with system ImageMagick (`magick`). Transcription goes
 * through the OpenCode Go endpoint the app already uses (`EXTRACTOR_BASE_URL`
 * + `EXTRACTOR_API_KEY`, Bun auto-loads `.env`); we create an OpenCode host
 * session and pass it as `x-opencode-session` so the gateway can route it.
 *
 * Runs under Bun (the SDK uses `await using`), like `pnpm db:seed`.
 */
import { execFile } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { OpenCode } from "@opencode/sdk";

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "prisma", "data");
const PUBLIC_DIR = path.join(ROOT, "public");

const PROMPT =
  "These are frames from a single TikTok video. Transcribe the on-screen " +
  "caption/text exactly as it appears, preserving the original wording. If " +
  "different frames show different text, combine them into the most complete " +
  "caption. Output only the caption text — no quotes, labels, or commentary.";

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function flagValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

const dryRun = hasFlag("--dry-run");
const onlyId = flagValue("--only");
const handle = (flagValue("--handle") ?? "naveini").replace(/^@/, "").toLowerCase();
const model = flagValue("--model") ?? "minimax-m4";
const maxFrames = Math.max(1, Number.parseInt(flagValue("--frames") ?? "3", 10) || 3);
const concurrency = Math.max(1, Number.parseInt(flagValue("--concurrency") ?? "3", 10) || 3);

const snapshotPath = path.join(DATA_DIR, `tiktok-creator.${handle}.json`);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Post = {
  caption?: string;
  url: string;
  thumbnail?: string;
  views?: number;
  likes?: number;
  shares?: number;
  postedAt?: string;
  taggedHandles?: string[];
};

type Snapshot = {
  handle: string;
  posts?: Post[];
  [key: string]: unknown;
};

type Target = { post: Post; index: number };

// ---------------------------------------------------------------------------
// Frames
// ---------------------------------------------------------------------------

async function magick(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("magick", args, {
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

/**
 * Resolve a snapshot thumbnail to a real file. Committed covers live in
 * `prisma/data/seed-tiktok.zip` and are extracted into `public/seed/tiktok/`;
 * during local dev a cover may still be only in `public/uploads/`.
 */
async function resolveCover(thumb: string): Promise<string | null> {
  const name = path.basename(thumb);
  const candidates = [
    path.join(PUBLIC_DIR, thumb.replace(/^\//, "")),
    path.join(PUBLIC_DIR, "uploads", name),
    path.join(PUBLIC_DIR, "seed", "tiktok", name),
  ];
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // try the next location
    }
  }
  return null;
}

async function frameCount(file: string): Promise<number> {
  const out = await magick(["identify", "-format", "%n\n", file]);
  const count = Number.parseInt(out.trim().split("\n")[0] ?? "1", 10);
  return Number.isFinite(count) && count > 0 ? count : 1;
}

/** Extract up to `limit` frames from a (possibly animated) cover to PNG files. */
async function extractFrames(
  source: string,
  limit: number,
  workDir: string,
): Promise<string[]> {
  const count = await frameCount(source);
  const frames: string[] = [];
  for (let frame = 0; frame < Math.min(count, limit); frame += 1) {
    const out = path.join(workDir, `f${frame}.png`);
    await magick([`${source}[${frame}]`, out]);
    frames.push(out);
  }
  return frames;
}

// ---------------------------------------------------------------------------
// Transcription
// ---------------------------------------------------------------------------

type ChatResponse = {
  choices?: Array<{ message?: { content?: string | null } }>;
};

async function transcribe(
  frames: string[],
  sessionID: string,
): Promise<string> {
  // Retry once on an empty reply (occasional transient model hiccup).
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const text = await transcribeOnce(frames, sessionID);
    if (text.trim()) return text;
  }
  return "";
}

async function transcribeOnce(
  frames: string[],
  sessionID: string,
): Promise<string> {
  const base = (process.env.EXTRACTOR_BASE_URL ?? "").replace(/\/$/, "");
  const key = process.env.EXTRACTOR_API_KEY ?? "";
  if (!base || !key) {
    throw new Error("EXTRACTOR_BASE_URL / EXTRACTOR_API_KEY are not set (.env).");
  }

  const content: unknown[] = [{ type: "text", text: PROMPT }];
  for (const frame of frames) {
    const base64 = (await readFile(frame)).toString("base64");
    content.push({
      type: "image_url",
      image_url: { url: `data:image/png;base64,${base64}` },
    });
  }

  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
      "x-opencode-session": sessionID,
    },
    body: JSON.stringify({
      model,
      max_tokens: 2000,
      messages: [{ role: "user", content }],
    }),
  });

  if (!res.ok) {
    throw new Error(`model ${res.status}: ${(await res.text()).slice(0, 180)}`);
  }
  const json = (await res.json()) as ChatResponse;
  return json.choices?.[0]?.message?.content ?? "";
}

/** Normalize the model's reply into a one-line caption. */
function cleanCaption(raw: string): string {
  return raw
    .replace(/```[a-z]*\n?/gi, "")
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim();
}

function letterCount(text: string): number {
  return (text.match(/[A-Za-z]/g) ?? []).length;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const raw = await readFile(snapshotPath, "utf8");
  const snapshot = JSON.parse(raw) as Snapshot;
  const posts = snapshot.posts ?? [];

  const targets: Target[] = posts
    .map((post, index) => ({ post, index }))
    .filter(({ post }) => !post.caption || post.caption.trim().length === 0)
    .filter(({ post, index }) => {
      if (!onlyId) return true;
      return post.url.includes(onlyId) || String(index) === onlyId;
    });

  console.log(
    `Snapshot: ${path.relative(ROOT, snapshotPath)} · ${posts.length} posts · ` +
      `${targets.length} empty caption(s) · model ${model}` +
      (dryRun ? " · DRY RUN" : ""),
  );
  if (targets.length === 0) return;

  const work = await mkdtemp(path.join(os.tmpdir(), "ocr-captions-"));
  const host = await OpenCode.create();
  let sessionID: string;
  try {
    const session = await host.sessions.create({
      title: "caption backfill",
      location: { directory: ROOT },
    });
    sessionID = session.id;
  } catch (error) {
    await host.close();
    await rm(work, { recursive: true, force: true });
    throw error;
  }

  const results = new Map<number, string>();
  const skipped: Array<{ index: number; reason: string }> = [];

  try {
    let cursor = 0;
    async function worker(): Promise<void> {
      while (true) {
        const current = cursor;
        cursor += 1;
        const target = targets[current];
        if (!target) return;
        const { post, index } = target;

        if (!post.thumbnail || post.thumbnail.startsWith("http")) {
          skipped.push({ index, reason: "no local thumbnail" });
          continue;
        }
        const source = await resolveCover(post.thumbnail);
        if (!source) {
          skipped.push({ index, reason: `missing ${post.thumbnail}` });
          continue;
        }

        try {
          const dir = await mkdtemp(path.join(work, "v-"));
          const frames = await extractFrames(source, maxFrames, dir);
          const caption = cleanCaption(await transcribe(frames, sessionID));
          if (letterCount(caption) < 3) {
            skipped.push({ index, reason: `empty transcription` });
          } else {
            results.set(index, caption);
          }
        } catch (error) {
          skipped.push({
            index,
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()),
    );
  } finally {
    await Promise.allSettled([host.close(), rm(work, { recursive: true, force: true })]);
  }

  for (const [index, caption] of [...results].sort((a, b) => a[0] - b[0])) {
    const post = posts[index]!;
    post.caption = caption;
    post.taggedHandles = [...new Set(caption.match(/@[A-Za-z0-9_.]+/g) ?? [])];
    if (dryRun) console.log(`  [${index}] ${JSON.stringify(caption)}`);
  }

  if (!dryRun && results.size > 0) {
    await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
  }

  console.log(
    `\n${dryRun ? "Would fill" : "Filled"} ${results.size} caption(s); ` +
      `${skipped.length} skipped.`,
  );
  if (skipped.length) {
    console.log("Skipped:");
    for (const item of skipped.slice(0, 40)) {
      console.log(`  [${item.index}] ${item.reason.slice(0, 160)}`);
    }
    if (skipped.length > 40) console.log(`  …and ${skipped.length - 40} more`);
  }
  if (!dryRun && results.size > 0) {
    console.log(`\nWrote ${path.relative(ROOT, snapshotPath)}`);
  }
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
