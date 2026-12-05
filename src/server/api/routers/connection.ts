import { z } from "zod";

import { parseStringArray } from "~/lib/json";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";

type Db = typeof import("~/server/db").db;

async function requireCreator(db: Db, userId: string) {
  const creator = await db.creatorProfile.findUnique({ where: { userId } });
  if (!creator) throw new Error("Creator profile not found");
  return creator;
}

function normalize(handle: string): string {
  return handle.replace(/^@/, "").trim().toLowerCase();
}

export const connectionRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const creator = await requireCreator(ctx.db, ctx.session.user.id);
    const connections = await ctx.db.connection.findMany({
      where: { creatorId: creator.id },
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

  /** Warm-intro suggestions: mutuals who have worked with a known business. */
  suggestions: protectedProcedure.query(async ({ ctx }) => {
    const creator = await requireCreator(ctx.db, ctx.session.user.id);
    const connections = await ctx.db.connection.findMany({
      where: { creatorId: creator.id, isMutual: true },
    });
    if (!connections.length) return [];

    const byHandle = new Map(
      connections.map((connection) => [normalize(connection.otherHandle), connection]),
    );

    const deals = await ctx.db.knownDeal.findMany({ orderBy: { seenAt: "desc" } });

    const suggestions = [];
    const seen = new Set<string>();
    for (const deal of deals) {
      const connection = byHandle.get(normalize(deal.creatorHandle));
      if (!connection) continue;
      const key = `${normalize(deal.businessHandle)}:${normalize(deal.creatorHandle)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const niche = parseStringArray(creator.niche).join(" & ") || "UGC";
      const message = `Hey ${connection.displayName ?? connection.otherHandle}, I saw you've worked with ${deal.businessHandle}. I make ${niche} content and I'd love a quick intro if they're still working with creators — happy to share a portfolio!`;

      suggestions.push({
        id: `${deal.id}`,
        businessHandle: deal.businessHandle,
        creatorHandle: deal.creatorHandle,
        mutual: connection.displayName ?? connection.otherHandle,
        stage: deal.stage,
        postUrl: deal.postUrl,
        message,
      });
    }
    return suggestions;
  }),
});
