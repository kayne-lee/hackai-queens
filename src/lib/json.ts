import { z } from "zod";

/** SQLite has no native arrays/JSON, so we store JSON strings and validate with Zod. */

export const zStringArray = z.array(z.string());

export const portfolioThemeSchema = z.object({
  template: z.string().optional(),
  background: z.string().optional(),
  foreground: z.string().optional(),
  accent: z.string().optional(),
  palette: z.string().optional(),
  /** Google Font id from `src/lib/fonts.ts` (defaults to Geist). */
  font: z.string().optional(),
  /** Extra tokens for the richer templates (Figma / editorial). */
  surface: z.string().optional(),
  muted: z.string().optional(),
  accent2: z.string().optional(),
  accentSoft: z.string().optional(),
  border: z.string().optional(),
});
export type PortfolioTheme = z.infer<typeof portfolioThemeSchema>;

export const portfolioMetricSchema = z.object({
  label: z.string(),
  value: z.string(),
});
export type PortfolioMetric = z.infer<typeof portfolioMetricSchema>;

export const portfolioSectionSchema = z.object({
  id: z.string(),
  type: z.enum([
    "about",
    "videos",
    "stats",
    "charts",
    "brands",
    "testimonials",
    "contact",
    "custom",
  ]),
  title: z.string().optional(),
  body: z.string().optional(),
  itemIds: z.array(z.string()).optional(),
  /** Optional stat tiles for the `stats` section (pre-populated from cache). */
  metrics: z.array(portfolioMetricSchema).optional(),
});
export type PortfolioSection = z.infer<typeof portfolioSectionSchema>;

export const zPortfolioSections = z.array(portfolioSectionSchema);

export const businessSummarySchema = z.object({
  summary: z.string().optional(),
  category: z.string().optional(),
  contentTypes: z.array(z.string()).optional(),
  pastPartnerships: z.array(z.string()).optional(),
  tone: z.string().optional(),
  targetCreator: z.string().optional(),
});
export type BusinessSummary = z.infer<typeof businessSummarySchema>;

export const scrapeResultSchema = z.object({
  platform: z.string(),
  handle: z.string(),
  displayName: z.string().optional(),
  bio: z.string().optional(),
  followerCount: z.number().optional(),
  followingCount: z.number().optional(),
  avgViews: z.number().optional(),
  totalVideos: z.number().optional(),
  totalLikes: z.number().optional(),
  city: z.string().optional(),
  posts: z
    .array(
      z.object({
        caption: z.string().optional(),
        url: z.string().optional(),
        thumbnail: z.string().optional(),
        likes: z.number().optional(),
        views: z.number().optional(),
        shares: z.number().optional(),
        postedAt: z.string().optional(),
        taggedHandles: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  images: z.array(z.string()).optional(),
  text: z.string().optional(),
  degraded: z.boolean().optional(),
  note: z.string().optional(),
});
export type ScrapeResult = z.infer<typeof scrapeResultSchema>;

/**
 * One piece of evidence that an off-platform `LocalBusiness` works with UGC
 * creators. Stored as JSON on `LocalBusiness.ugcEvidence`.
 * - COAUTHOR: the business posted an IG collab post with a creator
 * - TAGGED_POST: another account posted and tagged the business on IG
 * - BUSINESS_TAG: the business's own post tags a person/creator
 * - TIKTOK_MENTION: a TikTok video by someone else names the business
 */
export const ugcEvidenceSchema = z.object({
  kind: z.enum(["COAUTHOR", "TAGGED_POST", "BUSINESS_TAG", "TIKTOK_MENTION"]),
  platform: z.enum(["INSTAGRAM", "TIKTOK"]),
  creatorHandle: z.string(),
  url: z.string().optional(),
  caption: z.string().optional(),
  thumbnail: z.string().optional(),
  views: z.number().optional(),
  postedAt: z.string().optional(),
  sponsored: z.boolean(),
  weight: z.number(),
});
export type UgcEvidence = z.infer<typeof ugcEvidenceSchema>;
export const zUgcEvidenceList = z.array(ugcEvidenceSchema);

export function parseUgcEvidence(value: string | null | undefined): UgcEvidence[] {
  return parseJson(value, zUgcEvidenceList, []);
}

/**
 * Live job progress. Stored as a JSON string on `Job.progress` because SQLite
 * has no JSON column. `steps` is append-only and ordered oldest → newest.
 */
export const jobProgressStepSchema = z.object({
  at: z.number(),
  label: z.string(),
  kind: z.enum(["tool", "text", "info", "result"]).optional(),
});
export type JobProgressStep = z.infer<typeof jobProgressStepSchema>;

export const jobProgressSchema = z.object({
  steps: z.array(jobProgressStepSchema),
  updatedAt: z.number().optional(),
});
export type JobProgress = z.infer<typeof jobProgressSchema>;

/** Backward-compatible: null / `{}` / malformed → `{ steps: [] }`. */
export function parseJobProgress(
  value: string | null | undefined,
): JobProgress {
  return parseJson(value, jobProgressSchema, { steps: [] });
}

/** Safely parse a JSON string against a schema, returning `fallback` on any failure. */
export function parseJson<T>(
  value: string | null | undefined,
  schema: z.ZodType<T>,
  fallback: T,
): T {
  if (!value) return fallback;
  try {
    const parsed: unknown = JSON.parse(value);
    const result = schema.safeParse(parsed);
    return result.success ? result.data : fallback;
  } catch {
    return fallback;
  }
}

export function parseStringArray(value: string | null | undefined): string[] {
  return parseJson(value, zStringArray, []);
}

export function stringifyJson(value: unknown): string {
  return JSON.stringify(value ?? null);
}

/** Pull the first JSON value out of an LLM response and validate it. */
export function extractJson<T>(text: string, schema: z.ZodType<T>): T | null {
  const candidates: string[] = [text.trim()];

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced?.[1]) candidates.push(fenced[1].trim());

  const braced = /(\{[\s\S]*\})/.exec(text);
  if (braced?.[1]) candidates.push(braced[1]);

  for (const candidate of candidates) {
    try {
      const result = schema.safeParse(JSON.parse(candidate) as unknown);
      if (result.success) return result.data;
    } catch {
      // try next candidate
    }
  }

  return null;
}
