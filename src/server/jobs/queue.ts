import { stringifyJson } from "~/lib/json";
import { db } from "~/server/db";

export type JobType =
  | "SCRAPE_INSTAGRAM"
  | "SCRAPE_TIKTOK"
  | "SCRAPE_WEBSITE"
  | "PARSE_FILE"
  | "DISCOVER_LOCAL_BUSINESSES"
  | "SYNC_TIKTOK_FOLLOWERS"
  | "IMPORT_TIKTOK_VIDEOS"
  | "GENERATE_PITCH_PORTFOLIO";

export const JOB_TYPES: JobType[] = [
  "SCRAPE_INSTAGRAM",
  "SCRAPE_TIKTOK",
  "SCRAPE_WEBSITE",
  "PARSE_FILE",
  "DISCOVER_LOCAL_BUSINESSES",
  "SYNC_TIKTOK_FOLLOWERS",
  "IMPORT_TIKTOK_VIDEOS",
  "GENERATE_PITCH_PORTFOLIO",
];

export function isJobType(value: string): value is JobType {
  return (JOB_TYPES as string[]).includes(value);
}

export async function enqueueJob(
  type: JobType,
  payload: Record<string, unknown> = {},
) {
  return db.job.create({
    data: { type, payload: stringifyJson(payload) },
  });
}
