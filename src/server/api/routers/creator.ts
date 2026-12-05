import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { parseStringArray, stringifyJson } from "~/lib/json";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { runAgentPrompt } from "~/server/opencode/client";
import { scraperService } from "~/server/scrape";

const chatMessage = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(4000),
});

function transcript(messages: { role: string; content: string }[]): string {
  return messages
    .map((m) => `${m.role === "user" ? "Creator" : "Strategist"}: ${m.content}`)
    .join("\n");
}

// Developer-authored persona for the Personal Brand Plan coach. This lives in
// code on purpose: creators never see or edit these instructions.
const BRAND_PLAN_AGENT = {
  name: "Nova",
  instructions: `You are Nova, a warm but decisive brand strategist for a UGC creator. You help them define a "Personal Brand Plan": the niche/direction they're heading, the kinds of brands they want to work with, their content style, their audience, and their goals.

How you work:
- This is one continuous conversation. Be curious first: ask ONE focused question at a time and react to what they say.
- Keep each reply short (2-4 sentences). No markdown headings, bold, or bullet lists.
- Never invent facts about the creator; use what they tell you and the profile context.

When you have enough to write a solid plan, OR when the creator asks you to change/edit their current plan:
- Write the COMPLETE plan in the creator's own first-person voice (4-6 sentences).
- Wrap ONLY the plan in <plan> and </plan> tags, e.g. "<plan>I make ...</plan>". Never put anything else inside the tags.
- After the closing tag, ask them to approve it (e.g. "Does this feel right? Approve it and I'll save it to your portfolio.").
- Never claim the plan is already saved — the app saves it when they approve.
- If they want changes after you proposed, propose a new <plan>...</plan> with the revisions.

If you don't have enough yet, do NOT propose a plan — just keep the conversation going.`,
} as const;

const portfolioInput = z.object({
  type: z.enum(["VIDEO", "IMAGE", "PDF", "LINK"]),
  url: z.string().min(1).max(2000),
  thumbnailUrl: z.string().max(2000).optional(),
  title: z.string().max(160).optional(),
  description: z.string().max(1000).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
});

type Db = typeof import("~/server/db").db;

async function requireCreatorId(db: Db, userId: string): Promise<string> {
  const profile = await db.creatorProfile.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (!profile) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Creator profile not found. Please sign up as a creator.",
    });
  }
  return profile.id;
}

export const creatorRouter = createTRPCRouter({
  getProfile: protectedProcedure.query(async ({ ctx }) => {
    const profile = await ctx.db.creatorProfile.findUnique({
      where: { userId: ctx.session.user.id },
      include: {
        portfolioItems: { orderBy: { createdAt: "desc" } },
        connections: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!profile) return null;

    return {
      ...profile,
      niche: parseStringArray(profile.niche),
      portfolioItems: profile.portfolioItems.map((item) => ({
        ...item,
        tags: parseStringArray(item.tags),
      })),
    };
  }),

  updateProfile: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(80).optional(),
        handleTiktok: z.string().max(120).optional(),
        bio: z.string().max(2000).optional(),
        niche: z.array(z.string().min(1).max(40)).max(12).optional(),
        city: z.string().max(120).optional(),
        followerCount: z.number().int().min(0).max(2_000_000_000).optional(),
        avgViews: z.number().int().min(0).max(2_000_000_000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { niche, ...rest } = input;
      const profile = await ctx.db.creatorProfile.upsert({
        where: { userId: ctx.session.user.id },
        update: {
          ...rest,
          ...(niche !== undefined ? { niche: stringifyJson(niche) } : {}),
        },
        create: {
          userId: ctx.session.user.id,
          ...rest,
          niche: stringifyJson(niche ?? []),
        },
        select: { id: true },
      });
      return profile;
    }),

  addPortfolioItem: protectedProcedure
    .input(portfolioInput)
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const item = await ctx.db.portfolioItem.create({
        data: {
          creatorId,
          type: input.type,
          url: input.url,
          thumbnailUrl: input.thumbnailUrl,
          title: input.title,
          description: input.description,
          tags: stringifyJson(input.tags ?? []),
        },
      });
      return { ...item, tags: parseStringArray(item.tags) };
    }),

  removePortfolioItem: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const item = await ctx.db.portfolioItem.findFirst({
        where: { id: input.id, creatorId },
        select: { id: true },
      });
      if (!item) throw new TRPCError({ code: "NOT_FOUND" });
      await ctx.db.portfolioItem.delete({ where: { id: item.id } });
      return { ok: true };
    }),

  /**
   * Bulk-import scraped TikTok videos into the portfolio. Dedupes by URL so
   * re-running a scrape never creates duplicates. Videos are created as VIDEO
   * items with the poster as the thumbnail (so the grid never loads the video).
   */
  importPortfolioItems: protectedProcedure
    .input(
      z.object({
        items: z
          .array(
            z.object({
              url: z.string().min(1).max(2000),
              thumbnailUrl: z.string().max(2000).optional(),
              title: z.string().max(200).optional(),
              caption: z.string().max(2000).optional(),
              tags: z.array(z.string().max(40)).max(20).optional(),
            }),
          )
          .max(20),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const existing = await ctx.db.portfolioItem.findMany({
        where: { creatorId },
        select: { id: true, url: true, thumbnailUrl: true },
      });
      const byUrl = new Map(existing.map((item) => [item.url, item]));

      const creates = [];
      const updates = [];
      const touched = new Set<string>();

      for (const item of input.items.slice(0, 10)) {
        if (!item.url || touched.has(item.url)) continue;
        touched.add(item.url);

        const localThumb = item.thumbnailUrl?.startsWith("/uploads/")
          ? item.thumbnailUrl
          : undefined;
        const current = byUrl.get(item.url);

        if (current) {
          // Already imported: refresh a stale CDN thumbnail with the stored copy.
          if (localThumb && localThumb !== current.thumbnailUrl) {
            updates.push(
              ctx.db.portfolioItem.update({
                where: { id: current.id },
                data: { thumbnailUrl: localThumb },
              }),
            );
          }
          continue;
        }

        const label = (item.title ?? item.caption ?? "").slice(0, 160);
        creates.push(
          ctx.db.portfolioItem.create({
            data: {
              creatorId,
              type: "VIDEO",
              url: item.url,
              thumbnailUrl: item.thumbnailUrl,
              title: label || undefined,
              description: item.caption,
              tags: stringifyJson(item.tags ?? []),
            },
          }),
        );
      }

      if (!creates.length && !updates.length) {
        return { imported: 0, updated: 0 };
      }
      await ctx.db.$transaction([...creates, ...updates]);
      return { imported: creates.length, updated: updates.length };
    }),

  /** Try to prefill the profile from a live TikTok scrape. */
  previewSocial: protectedProcedure
    .input(z.object({ handle: z.string().min(1).max(120) }))
    .mutation(async ({ input }) => {
      return scraperService.tiktok(input.handle);
    }),

  /** Save the creator's Personal Brand Plan. */
  updateBrandPlan: protectedProcedure
    .input(z.object({ plan: z.string().max(4000) }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      await ctx.db.creatorProfile.update({
        where: { id: creatorId },
        data: { brandPlan: input.plan.trim() || null },
      });
      return { ok: true };
    }),

  /** One turn of the brand-plan coaching chat. */
  brandPlanChat: protectedProcedure
    .input(
      z.object({
        messages: z.array(chatMessage).min(1).max(40),
        currentPlan: z.string().max(4000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireCreatorId(ctx.db, ctx.session.user.id);
      const profile = await ctx.db.creatorProfile.findUnique({
        where: { userId: ctx.session.user.id },
        select: {
          name: true,
          niche: true,
          bio: true,
          followerCount: true,
          avgViews: true,
        },
      });
      const niche = profile ? parseStringArray(profile.niche).join(", ") : "";
      const currentPlan = input.currentPlan?.trim();
      const prompt = `${BRAND_PLAN_AGENT.instructions}

You are ${BRAND_PLAN_AGENT.name}. Speak in first person as ${BRAND_PLAN_AGENT.name}.
Creator context: name=${profile?.name ?? "unknown"}; niche=${niche || "unknown"}; bio=${profile?.bio ?? "n/a"}; followers=${profile?.followerCount ?? "n/a"}; avg views=${profile?.avgViews ?? "n/a"}.
${currentPlan ? `The creator's saved plan is:\n"""${currentPlan}"""` : "The creator has no saved plan yet."}

Conversation so far:
${transcript(input.messages)}

Reply now as ${BRAND_PLAN_AGENT.name}. Do not repeat the transcript.`;
      try {
        const reply = await runAgentPrompt(prompt, 60_000);
        return {
          reply:
            reply.trim() ||
            "Tell me a bit more about the brands you'd love to work with.",
        };
      } catch {
        return {
          reply: "I couldn't reach the assistant just now — try again in a moment.",
        };
      }
    }),

  addConnection: protectedProcedure
    .input(
      z.object({
        otherHandle: z.string().min(1).max(120),
        platform: z.enum(["INSTAGRAM", "TIKTOK"]),
        displayName: z.string().max(120).optional(),
        isMutual: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      return ctx.db.connection.upsert({
        where: {
          creatorId_platform_otherHandle: {
            creatorId,
            platform: input.platform,
            otherHandle: input.otherHandle,
          },
        },
        update: {
          displayName: input.displayName,
          isMutual: input.isMutual,
        },
        create: {
          creatorId,
          otherHandle: input.otherHandle,
          platform: input.platform,
          displayName: input.displayName,
          isMutual: input.isMutual,
        },
      });
    }),
});
