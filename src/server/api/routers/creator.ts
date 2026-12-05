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

function agentGuidance(
  name: string | null | undefined,
  instructions: string | null | undefined,
): string {
  const agentName = name?.trim() || "Nova";
  const extra = instructions?.trim();
  return `You are ${agentName}, the creator's brand strategist. Speak in first person as ${agentName}.${
    extra ? `\nThe creator's custom instructions for you:\n${extra}` : ""
  }`;
}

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

  /** Save the brand-plan agent's name + custom instructions. */
  updateBrandPlanAgent: protectedProcedure
    .input(
      z.object({
        name: z.string().max(40).optional(),
        instructions: z.string().max(2000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      await ctx.db.creatorProfile.update({
        where: { id: creatorId },
        data: {
          brandPlanAgentName: input.name?.trim() || null,
          brandPlanAgentInstructions: input.instructions?.trim() || null,
        },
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
          brandPlanAgentName: true,
          brandPlanAgentInstructions: true,
        },
      });
      const niche = profile ? parseStringArray(profile.niche).join(", ") : "";
      const currentPlan = input.currentPlan?.trim();
      const prompt = `${agentGuidance(
        profile?.brandPlanAgentName,
        profile?.brandPlanAgentInstructions,
      )}
You help a UGC creator shape their "Personal Brand Plan".
Creator context: name=${profile?.name ?? "unknown"}; niche=${niche || "unknown"}; bio=${profile?.bio ?? "n/a"}; followers=${profile?.followerCount ?? "n/a"}; avg views=${profile?.avgViews ?? "n/a"}.
${
  currentPlan
    ? `Their current plan:\n"""${currentPlan}"""\nIf they ask for changes, propose a tightened version inline.`
    : "They don't have a plan yet — help them shape one."
}
Help them get clear on the direction they want to head in: their niche, the kinds of brands they want to work with, their content style, their audience, and their goals. Ask ONE good question at a time, or make a concrete suggestion/rewrite when asked.
Keep replies to 2-4 sentences, conversational. No markdown, no bullet lists, no headings.
Conversation so far:
${transcript(input.messages)}
Reply now as ${profile?.brandPlanAgentName?.trim() || "Nova"}. Do not repeat the transcript.`;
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

  /** Generate a fresh plan from the conversation. */
  generateBrandPlan: protectedProcedure
    .input(z.object({ messages: z.array(chatMessage).max(40).optional() }))
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const profile = await ctx.db.creatorProfile.findUnique({
        where: { userId: ctx.session.user.id },
        select: {
          name: true,
          niche: true,
          bio: true,
          brandPlanAgentName: true,
          brandPlanAgentInstructions: true,
        },
      });
      const niche = profile ? parseStringArray(profile.niche).join(", ") : "";
      const conversation = input.messages?.length
        ? `\nConversation:\n${transcript(input.messages)}`
        : "";
      const prompt = `${agentGuidance(
        profile?.brandPlanAgentName,
        profile?.brandPlanAgentInstructions,
      )}
Write a concise "Personal Brand Plan" for the creator.
Context: name=${profile?.name ?? "the creator"}; niche=${niche || "not set"}; bio=${profile?.bio ?? "n/a"}.${conversation}
Write 4-6 sentences in the creator's own voice (first person), covering the niche/direction they're heading, the kinds of brands they want to work with, their content style, and their goal. Plain text only, no headings, no markdown. Output ONLY the plan text.`;
      try {
        const plan = (await runAgentPrompt(prompt, 60_000)).trim();
        if (plan) {
          await ctx.db.creatorProfile.update({
            where: { id: creatorId },
            data: { brandPlan: plan.slice(0, 4000) },
          });
          return { plan };
        }
      } catch {
        // fall through to the null return
      }
      return { plan: null };
    }),

  /** Edit/rewrite the existing plan with the agent's help. */
  editBrandPlan: protectedProcedure
    .input(
      z.object({
        currentPlan: z.string().min(1).max(4000),
        instruction: z.string().min(1).max(1000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const creatorId = await requireCreatorId(ctx.db, ctx.session.user.id);
      const profile = await ctx.db.creatorProfile.findUnique({
        where: { userId: ctx.session.user.id },
        select: {
          name: true,
          niche: true,
          bio: true,
          brandPlanAgentName: true,
          brandPlanAgentInstructions: true,
        },
      });
      const niche = profile ? parseStringArray(profile.niche).join(", ") : "";
      const prompt = `${agentGuidance(
        profile?.brandPlanAgentName,
        profile?.brandPlanAgentInstructions,
      )}
You are editing a UGC creator's existing "Personal Brand Plan".
Context: name=${profile?.name ?? "the creator"}; niche=${niche || "not set"}; bio=${profile?.bio ?? "n/a"}.
Current plan:
"""${input.currentPlan}"""
The creator's instruction: ${input.instruction}
Rewrite the plan following the instruction. Keep it first-person, 4-6 sentences, plain text, no headings, no markdown. Output ONLY the revised plan.`;
      try {
        const plan = (await runAgentPrompt(prompt, 60_000)).trim();
        if (plan) {
          await ctx.db.creatorProfile.update({
            where: { id: creatorId },
            data: { brandPlan: plan.slice(0, 4000) },
          });
          return { plan };
        }
      } catch {
        // fall through to the null return
      }
      return { plan: null };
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
