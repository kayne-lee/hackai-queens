import { z } from "zod";

import { parseJobProgress, parseJson, parseStringArray, parseUgcEvidence } from "~/lib/json";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { followerDealHandles } from "~/server/connections/tiktok-followers";
import { scrapeCreatorsKey } from "~/server/discovery/scrapecreators";
import { getCity } from "~/server/discovery/cities";
import { brandBrief, cachedBrandBriefs } from "~/server/intros/brand-brief";
import { cachedIntroDrafts, introDraftKey } from "~/server/intros/draft";
import {
  RECOMMENDED_AT,
  SKIP_BELOW,
  ensureRanking,
  quickScore,
  type IntroCandidate,
} from "~/server/intros/rank";
import { mapsSearchUrl } from "~/server/pitches/contact";
import { enqueueJob } from "~/server/jobs/queue";

type Db = typeof import("~/server/db").db;

async function requireCreator(db: Db, userId: string) {
  const creator = await db.creatorProfile.findUnique({ where: { userId } });
  if (!creator) throw new Error("Creator profile not found");
  return creator;
}

const zSyncResult = z.object({ total: z.number().optional() }).passthrough();

function normalize(handle: string): string {
  return handle.replace(/^@/, "").trim().toLowerCase();
}

export const connectionRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const creator = await requireCreator(ctx.db, ctx.session.user.id);
    // Follower-only rows (imported from TikTok, often thousands) are summarised
    // by `followerStatus` instead of listed.
    const connections = await ctx.db.connection.findMany({
      where: { creatorId: creator.id, OR: [{ isMutual: true }, { followsYou: false }] },
      orderBy: { createdAt: "desc" },
    });
    return connections;
  }),

  add: protectedProcedure
    .input(
      z.object({
        otherHandle: z.string().min(1).max(120),
        platform: z.enum(["INSTAGRAM", "TIKTOK"]),
        displayName: z.string().max(120).optional(),
        isMutual: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      return ctx.db.connection.upsert({
        where: {
          creatorId_platform_otherHandle: {
            creatorId: creator.id,
            platform: input.platform,
            otherHandle: input.otherHandle,
          },
        },
        update: { displayName: input.displayName, isMutual: input.isMutual },
        create: {
          creatorId: creator.id,
          otherHandle: input.otherHandle,
          platform: input.platform,
          displayName: input.displayName,
          isMutual: input.isMutual,
        },
      });
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      await ctx.db.connection.deleteMany({
        where: { id: input.id, creatorId: creator.id },
      });
      return { ok: true };
    }),

  /** Bulk import parsed from an Instagram data export. */
  import: protectedProcedure
    .input(
      z.object({
        connections: z
          .array(
            z.object({
              otherHandle: z.string().min(1).max(120),
              platform: z.enum(["INSTAGRAM", "TIKTOK"]).default("INSTAGRAM"),
              displayName: z.string().max(120).optional(),
              isMutual: z.boolean().default(true),
            }),
          )
          .max(5000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creator = await requireCreator(ctx.db, ctx.session.user.id);
      let imported = 0;
      for (const connection of input.connections) {
        await ctx.db.connection.upsert({
          where: {
            creatorId_platform_otherHandle: {
              creatorId: creator.id,
              platform: connection.platform,
              otherHandle: connection.otherHandle,
            },
          },
          update: {},
          create: {
            creatorId: creator.id,
            otherHandle: connection.otherHandle,
            platform: connection.platform,
            displayName: connection.displayName,
            isMutual: connection.isMutual,
          },
        });
        imported += 1;
      }
      return { imported };
    }),

  /** Import the creator's TikTok followers in the background (1 credit / 50). */
  syncTikTokFollowers: protectedProcedure.mutation(async ({ ctx }) => {
    const creator = await requireCreator(ctx.db, ctx.session.user.id);
    if (!creator.handleTiktok) throw new Error("Add your TikTok handle first");
    if (!scrapeCreatorsKey()) throw new Error("TikTok follower import isn't configured");
    const pending = await ctx.db.job.findFirst({
      where: {
        type: "SYNC_TIKTOK_FOLLOWERS",
        status: { in: ["PENDING", "RUNNING"] },
        payload: { contains: creator.id },
      },
    });
    if (pending) return { jobId: pending.id, alreadyQueued: true };
    const job = await enqueueJob("SYNC_TIKTOK_FOLLOWERS", { creatorId: creator.id });
    return { jobId: job.id, alreadyQueued: false };
  }),

  /** Follower import summary + latest sync job (status, live progress). */
  followerStatus: protectedProcedure.query(async ({ ctx }) => {
    const creator = await requireCreator(ctx.db, ctx.session.user.id);
    const [followers, job, matched] = await Promise.all([
      ctx.db.connection.count({ where: { creatorId: creator.id, followsYou: true } }),
      ctx.db.job.findFirst({
        where: { type: "SYNC_TIKTOK_FOLLOWERS", payload: { contains: creator.id } },
        orderBy: { createdAt: "desc" },
      }),
      followerDealHandles(creator.id),
    ]);
    const result = parseJson(job?.result, zSyncResult, null);
    return {
      handle: creator.handleTiktok,
      available: Boolean(scrapeCreatorsKey()),
      followers,
      total: result?.total ?? null,
      matched: matched.length,
      job: job
        ? {
            id: job.id,
            status: job.status,
            error: job.error,
            finishedAt: job.finishedAt,
            steps: parseJobProgress(job.progress).steps,
          }
        : null,
    };
  }),

  /** Agent-written "what is this place" brief for a local brand (cached 30d). */
  brandBrief: protectedProcedure
    .input(z.object({ localBusinessId: z.string().min(1) }))
    .query(({ input }) => brandBrief(input.localBusinessId)),

  /**
   * Warm-intro suggestions: mutuals and TikTok followers who have worked with
   * a known business.
   */
  suggestions: protectedProcedure.query(async ({ ctx }) => {
    const creator = await requireCreator(ctx.db, ctx.session.user.id);
    const connections = await ctx.db.connection.findMany({
      where: { creatorId: creator.id, OR: [{ isMutual: true }, { followsYou: true }] },
    });
    if (!connections.length) return [];

    // Prefer the mutual row when someone is both a mutual and a follower.
    const byHandle = new Map<string, (typeof connections)[number]>();
    for (const connection of connections) {
      const key = normalize(connection.otherHandle);
      const prev = byHandle.get(key);
      if (!prev || (connection.isMutual && !prev.isMutual)) byHandle.set(key, connection);
    }

    const deals = await ctx.db.knownDeal.findMany({ orderBy: { seenAt: "desc" } });

    // Name + link deals that came from local business discovery.
    const localBusinesses = await ctx.db.localBusiness.findMany({
      where: { OR: [{ igHandle: { not: null } }, { tiktokHandle: { not: null } }] },
      select: {
        id: true,
        name: true,
        category: true,
        address: true,
        cityKey: true,
        websiteUrl: true,
        igHandle: true,
        tiktokHandle: true,
        igFollowers: true,
        ugcStatus: true,
        ugcCreators: true,
        ugcEvidence: true,
      },
    });
    type Local = (typeof localBusinesses)[number];
    const localByHandle = new Map<string, Local>();
    for (const business of localBusinesses) {
      for (const handle of [business.igHandle, business.tiktokHandle]) {
        if (handle) localByHandle.set(normalize(handle), business);
      }
    }

    /** The person's own video about the brand (durable thumbnail when we have one). */
    const videoFor = (local: Local | undefined, person: string, postUrl: string | null, caption: string | null) => {
      const evidence = local
        ? parseUgcEvidence(local.ugcEvidence).filter((e) => normalize(e.creatorHandle) === person)
        : [];
      const best = evidence.find((e) => e.url && e.url === postUrl) ?? evidence[0];
      if (best) {
        return {
          url: best.url ?? postUrl ?? undefined,
          thumbnail: best.thumbnail ?? null,
          caption: best.caption ?? caption,
          views: best.views,
          postedAt: best.postedAt ?? null,
          sponsored: best.sponsored,
          platform: best.platform,
          count: evidence.length,
        };
      }
      if (!postUrl) return null;
      return {
        url: postUrl,
        thumbnail: null,
        caption,
        views: undefined,
        postedAt: null,
        sponsored: false,
        platform: /instagram\.com/.test(postUrl) ? ("INSTAGRAM" as const) : ("TIKTOK" as const),
        count: 1,
      };
    };

    /** Facts about the brand we already know (no fetching here). */
    const self = creator.handleTiktok ? normalize(creator.handleTiktok) : null;
    const brandFor = (local: Local, person: string) => {
      const city = getCity(local.cityKey);
      const creators = parseStringArray(local.ugcCreators).map(normalize);
      return {
        id: local.id,
        name: local.name,
        category: local.category,
        address: local.address,
        cityName: city?.name ?? null,
        websiteUrl: local.websiteUrl,
        igHandle: local.igHandle ? normalize(local.igHandle) : null,
        tiktokHandle: local.tiktokHandle ? normalize(local.tiktokHandle) : null,
        igFollowers: local.igFollowers,
        ugcStatus: local.ugcStatus,
        creatorCount: new Set([...creators, person]).size,
        otherCreators: creators.filter((h) => h !== person && h !== self).slice(0, 3),
        mapsUrl: mapsSearchUrl(local.name, local.address, city?.name ?? ""),
      };
    };

    const suggestions = [];
    const seen = new Set<string>();
    for (const deal of deals) {
      const connection = byHandle.get(normalize(deal.creatorHandle));
      if (!connection) continue;
      const key = `${normalize(deal.businessHandle)}:${normalize(deal.creatorHandle)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const local = localByHandle.get(normalize(deal.businessHandle));
      const brand = local?.name ?? deal.businessHandle;
      const nicheList = parseStringArray(creator.niche).slice(0, 3);
      const niche =
        nicheList.length > 1
          ? `${nicheList.slice(0, -1).join(", ")} and ${nicheList.at(-1)}`
          : (nicheList[0] ?? "UGC");
      const name = connection.displayName ?? connection.otherHandle;
      const greeting = connection.displayName?.trim().split(/\s+/)[0] ?? `@${connection.otherHandle.replace(/^@/, "")}`;
      const message = `Hey ${greeting}! I saw you've made content for ${brand}. I make ${niche} content and would love to work with them. Would you be open to introducing me? Happy to share my portfolio.`;

      suggestions.push({
        id: `${deal.id}`,
        businessHandle: deal.businessHandle,
        businessName: local?.name ?? null,
        localBusinessId: local?.id ?? null,
        creatorHandle: deal.creatorHandle,
        mutual: name,
        /** Their display name (TikTok nickname), when it isn't just the handle. */
        personName:
          connection.displayName?.trim() &&
          normalize(connection.displayName) !== normalize(connection.otherHandle)
            ? connection.displayName.trim()
            : null,
        /** How they know the creator: a mutual, or someone who follows them on TikTok. */
        relation: connection.isMutual ? ("MUTUAL" as const) : ("FOLLOWER" as const),
        stage: deal.stage,
        postUrl: deal.postUrl,
        video: videoFor(local, normalize(deal.creatorHandle), deal.postUrl, deal.caption),
        brand: local ? brandFor(local, normalize(deal.creatorHandle)) : null,
        /** Instant template; the agent's personal draft replaces it once written. */
        message,
        draftKey: introDraftKey(creator.id, deal.creatorHandle, local?.id ?? normalize(deal.businessHandle)),
      });
    }

    // Attach any personal drafts the agent already wrote (no research here).
    const drafts = await cachedIntroDrafts(suggestions.map((s) => s.draftKey));
    // And the "Known for" tags, so cards render complete instead of growing.
    const briefs = await cachedBrandBriefs(
      suggestions.map((s) => s.localBusinessId).filter((id): id is string => Boolean(id)),
    );

    // Curated order: the ranking agent (background, cached) scores each intro
    // on content similarity, brand fit, deal quality and whether the brand is
    // still open. Until it's ready, a quick score from the deal facts orders them.
    const candidates: IntroCandidate[] = suggestions.map((s) => ({
      id: s.id,
      personHandle: s.creatorHandle,
      relation: s.relation,
      businessHandle: s.businessHandle,
      localBusinessId: s.localBusinessId,
      businessName: s.businessName ?? s.businessHandle,
      stage: s.stage,
      postedAt: s.video?.postedAt ?? null,
      sponsored: s.video?.sponsored ?? false,
      views: s.video?.views,
    }));
    const ranking = await ensureRanking(creator.id, candidates);
    const byId = new Map(candidates.map((c) => [c.id, c]));
    const scoreOf = (id: string) => ranking.ranks[id]?.score ?? quickScore(byId.get(id)!) - 100;

    return suggestions
      .map(({ draftKey, ...suggestion }) => ({
        ...suggestion,
        draft: drafts.get(draftKey) ?? null,
        /** Cached "Known for" tags; null means not written yet (the card fetches it). */
        knownFor: suggestion.localBusinessId ? (briefs.get(suggestion.localBusinessId)?.knownFor ?? null) : null,
        /** Why this intro fits the creator (from the ranking agent). */
        fit: ranking.ranks[suggestion.id] ?? null,
        recommended: (ranking.ranks[suggestion.id]?.score ?? 0) >= RECOMMENDED_AT,
        rankingPending: ranking.status === "pending",
      }))
      // The ranker's "skip it" intros (closed/closing brands, no fit) aren't shown.
      .filter((item) => !item.fit || item.fit.score >= SKIP_BELOW)
      .sort((a, b) => scoreOf(b.id) - scoreOf(a.id) || a.id.localeCompare(b.id));
  }),
});
