/**
 * Backfill empty TikTok captions in a committed creator snapshot by OCR-ing
 * the cached cover images (TikTok "dynamic covers", i.e. animated WebP).
 *
 *   pnpm ocr:captions                  # write captions into the snapshot
 *   pnpm ocr:captions --dry-run        # preview only (no writes)
 *   pnpm ocr:captions --frames 6       # OCR more frames per animated cover
 *   pnpm ocr:captions --only 77153...  # process a single video id
 *   pnpm ocr:captions --handle naveini # pick a different snapshot
 *
 * Frame extraction + preprocessing use system ImageMagick (`magick`), already
 * required elsewhere in this project. OCR is tesseract.js (JS/WASM) with the
 * bundled `@tesseract.js-data/eng` traineddata, so there is no system OCR
 * install and no runtime download.
 *
 * The covers are tiny (~248x330), so OCR is best-effort: for each video we OCR
 * several frames through a few preprocessing variants + page-segmentation
 * modes and keep the most word-like result. Empty captions stay empty when no
 * readable text is found.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { createWorker, OEM, PSM, type Worker } from "tesseract.js";

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const engData = require("@tesseract.js-data/eng") as {
  code: string;
  gzip: boolean;
  langPath: string;
};

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "prisma", "data");
const PUBLIC_DIR = path.join(ROOT, "public");

/** Preprocessing variants rendered for each frame (see `prepareFrames`). */
const VARIANT_NAMES = ["raw", "gray", "sharp"] as const;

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
const maxFrames = Math.max(1, Number.parseInt(flagValue("--frames") ?? "4", 10) || 4);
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

type OcrTask = {
  postIndex: number;
  frameIndex: number;
  image: string;
  psm: string;
  variant: string;
};

type OcrResult = {
  text: string;
  score: number;
  confidence: number;
  variant: string;
  psm: string;
};

type OcrWord = { text: string; confidence: number };

// ---------------------------------------------------------------------------
// Image helpers
// ---------------------------------------------------------------------------

async function magick(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("magick", args, {
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

/** Number of frames in a (possibly animated) image. */
async function frameCount(file: string): Promise<number> {
  const out = await magick(["identify", "-format", "%n\n", file]);
  const first = out.trim().split("\n")[0];
  const count = Number.parseInt(first ?? "1", 10);
  return Number.isFinite(count) && count > 0 ? count : 1;
}

/**
 * Extract `count` frames and render three preprocessed variants of each:
 *  - raw:   the untouched frame
 *  - gray:  4x Lanczos upscale + grayscale + normalize
 *  - sharp: gray + unsharp + white padding (helps tesseract on low-res text)
 */
async function prepareFrames(
  source: string,
  count: number,
  workDir: string,
): Promise<string[][]> {
  const variants: string[][] = [];
  for (let frame = 0; frame < count; frame += 1) {
    const raw = path.join(workDir, `f${frame}_raw.png`);
    const gray = path.join(workDir, `f${frame}_gray.png`);
    const sharp = path.join(workDir, `f${frame}_sharp.png`);

    await magick([`${source}[${frame}]`, raw]);
    await magick([raw, "-resize", "400%", "-colorspace", "Gray", "-normalize", gray]);
    await magick([
      raw,
      "-resize",
      "400%",
      "-colorspace",
      "Gray",
      "-normalize",
      "-unsharp",
      "0x2+0.8+0.02",
      "-bordercolor",
      "white",
      "-border",
      "20",
      sharp,
    ]);
    variants.push([raw, gray, sharp]);
  }
  return variants;
}

// ---------------------------------------------------------------------------
// Text quality
// ---------------------------------------------------------------------------

/** Parse tesseract's TSV output into per-word confidence pairs. */
function parseWords(tsv: string | null): OcrWord[] {
  if (!tsv) return [];
  const words: OcrWord[] = [];
  const rows = tsv.split("\n").slice(1); // drop the header row
  for (const row of rows) {
    const cols = row.split("\t");
    if (cols.length < 12) continue;
    if (Number(cols[0]) !== 5) continue; // level 5 = word
    const confidence = Number(cols[10]);
    const text = cols.slice(11).join(" ").trim();
    if (text) words.push({ text, confidence });
  }
  return words;
}

/** Drop low-confidence and symbol-only words that are usually cover noise. */
function keepWord(word: OcrWord): boolean {
  if (word.confidence < 65) return false;
  const text = word.text;
  if (!/^[A-Za-z0-9@#%'’,.!?&+-]+$/.test(text)) return false;
  if (/^[0-9%+-]+$/.test(text)) return /\d/.test(text);
  // Real words start with a letter (or an @/# handle) and contain a letter.
  return /^[A-Za-z@#]/.test(text) && /[A-Za-z]/.test(text);
}

/** Rebuild a caption from confident words and score it by confidence×letters. */
function buildCaption(words: OcrWord[]): { text: string; score: number } {
  const kept = words.filter(keepWord);
  const text = cleanText(kept.map((word) => word.text).join(" "));
  let score = 0;
  for (const word of kept) {
    const letters = (word.text.match(/[A-Za-z]/g) ?? []).length;
    score += letters * (word.confidence / 100);
  }
  return { text, score };
}

/** Trim obvious OCR noise but keep punctuation that reads like a caption. */
function cleanText(text: string): string {
  return text
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[|~^`_\\]+/g, " ")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/^[^A-Za-z0-9@#]+/, "")
    .replace(/[^A-Za-z0-9@#%'’,.!?&+-]+$/, "")
    .trim();
}

function letterCount(text: string): number {
  return (text.match(/[A-Za-z]/g) ?? []).length;
}

// ---------------------------------------------------------------------------
// OCR
// ---------------------------------------------------------------------------

async function runOcr(workers: Worker[], tasks: OcrTask[]): Promise<OcrResult[]> {
  const results: OcrResult[] = new Array(tasks.length);
  let cursor = 0;

  async function runOne(worker: Worker): Promise<void> {
    while (true) {
      const index = cursor;
      cursor += 1;
      const task = tasks[index];
      if (!task) return;
      await worker.setParameters({
        tessedit_pageseg_mode: task.psm as PSM,
        user_defined_dpi: "300",
        preserve_interword_spaces: "1",
      });
      const { data } = await worker.recognize(task.image, {}, { tsv: true });
      const built = buildCaption(parseWords(data.tsv));
      results[index] = {
        text: built.text,
        score: built.score,
        confidence: data.confidence ?? 0,
        variant: task.variant,
        psm: task.psm,
      };
    }
  }

  await Promise.all(workers.map((worker) => runOne(worker)));
  return results;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const raw = await readFile(snapshotPath, "utf8");
  const snapshot = JSON.parse(raw) as Snapshot;
  const posts = snapshot.posts ?? [];

  const targets = posts
    .map((post, index) => ({ post, index }))
    .filter(({ post }) => !post.caption || post.caption.trim().length === 0)
    .filter(({ post, index }) => {
      if (!onlyId) return true;
      return post.url.includes(onlyId) || String(index) === onlyId;
    });

  console.log(
    `Snapshot: ${path.relative(ROOT, snapshotPath)} · ${posts.length} posts · ` +
      `${targets.length} empty caption(s) to OCR` +
      (dryRun ? " · DRY RUN" : ""),
  );

  if (targets.length === 0) return;

  const work = await mkdtemp(path.join(os.tmpdir(), "ocr-captions-"));
  const workers = await Promise.all(
    Array.from({ length: Math.min(concurrency, targets.length) }, () =>
      createWorker("eng", OEM.LSTM_ONLY, {
        langPath: engData.langPath,
        gzip: engData.gzip,
        cacheMethod: "none",
        logger: () => {},
      }),
    ),
  );

  try {
    const tasks: OcrTask[] = [];
    const emptyThumb: Array<{ index: number; reason: string }> = [];

    for (const { post, index } of targets) {
      const thumb = post.thumbnail;
      if (!thumb || thumb.startsWith("http")) {
        emptyThumb.push({ index, reason: "no local thumbnail" });
        continue;
      }
      const source = path.join(PUBLIC_DIR, thumb.replace(/^\//, ""));
      let count: number;
      try {
        count = await frameCount(source);
      } catch {
        emptyThumb.push({ index, reason: `missing ${thumb}` });
        continue;
      }
      const frames = await prepareFrames(source, Math.min(count, maxFrames), work);
      frames.forEach((files, frameIndex) => {
        VARIANT_NAMES.forEach((variant, variantIndex) => {
          const image = files[variantIndex];
          if (!image) return;
          for (const psm of [PSM.SINGLE_BLOCK, PSM.SPARSE_TEXT]) {
            tasks.push({ postIndex: index, frameIndex, image, psm, variant });
          }
        });
      });
    }

    console.log(
      `Prepared ${tasks.length} OCR job(s) across ${targets.length} video(s); ` +
        `using ${workers.length} worker(s).`,
    );

    const results = await runOcr(workers, tasks);

    const better = (a: OcrResult, b: OcrResult | undefined): boolean => {
      if (!b) return true;
      if (a.text !== b.text) return a.score > b.score;
      return a.confidence > b.confidence;
    };

    // Best result per (post, frame).
    const byFrame = new Map<string, OcrResult>();
    for (let i = 0; i < results.length; i += 1) {
      const task = tasks[i];
      const result = results[i];
      if (!task || !result) continue;
      const key = `${task.postIndex}:${task.frameIndex}`;
      if (better(result, byFrame.get(key))) byFrame.set(key, result);
    }

    // Best frame per post.
    const byPost = new Map<number, { result: OcrResult; frameIndex: number }>();
    for (const [key, result] of byFrame) {
      const [postIndexRaw, frameIndexRaw] = key.split(":");
      const postIndex = Number.parseInt(postIndexRaw ?? "", 10);
      const frameIndex = Number.parseInt(frameIndexRaw ?? "", 10);
      const current = byPost.get(postIndex);
      if (!current || better(result, current.result)) {
        byPost.set(postIndex, { result, frameIndex });
      }
    }

    let filled = 0;
    let unchanged = 0;
    const skipped = [...emptyThumb];

    for (const { post, index } of targets) {
      const best = byPost.get(index);
      const caption = best ? cleanText(best.result.text) : "";
      if (!best || letterCount(caption) < 3) {
        skipped.push({
          index,
          reason: best ? `weak OCR: ${JSON.stringify(caption)}` : "no text found",
        });
        continue;
      }

      const taggedHandles = [
        ...new Set(caption.match(/@[A-Za-z0-9_.]+/g) ?? []),
      ];
      post.caption = caption;
      post.taggedHandles = taggedHandles;
      filled += 1;

      const meta = `conf ${best.result.confidence.toFixed(0)} · ${best.result.variant}/psm${best.result.psm} · frame ${best.frameIndex}`;
      if (dryRun) {
        console.log(`  [${index}] ${JSON.stringify(caption)}  (${meta})`);
      }
    }

    if (!dryRun && filled > 0) {
      await writeFile(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
    }

    unchanged = targets.length - filled - skipped.length;
    console.log(
      `\n${dryRun ? "Would fill" : "Filled"} ${filled} caption(s); ` +
        `${skipped.length} skipped; ${unchanged} unchanged.`,
    );
    if (skipped.length) {
      console.log("Skipped:");
      for (const item of skipped.slice(0, 40)) {
        console.log(`  [${item.index}] ${item.reason}`);
      }
      if (skipped.length > 40) {
        console.log(`  …and ${skipped.length - 40} more`);
      }
    }
    if (!dryRun && filled > 0) {
      console.log(`\nWrote ${path.relative(ROOT, snapshotPath)}`);
    }
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
    await rm(work, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exitCode = 1;
});
