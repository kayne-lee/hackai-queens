import { authRouter } from "~/server/api/routers/auth";
import { connectionRouter } from "~/server/api/routers/connection";
import { creatorRouter } from "~/server/api/routers/creator";
import { pitchRouter } from "~/server/api/routers/pitch";
import { portfolioRouter } from "~/server/api/routers/portfolio";
import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";

/**
 * This is the primary router for your server.
 *
 * All routers added in /api/routers should be manually added here.
 */
export const appRouter = createTRPCRouter({
  auth: authRouter,
  creator: creatorRouter,
  portfolio: portfolioRouter,
  connection: connectionRouter,
  pitch: pitchRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
