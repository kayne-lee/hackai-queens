import { env } from "~/env";
import { PrismaClient } from "../../generated/prisma";

const createPrismaClient = () =>
  new PrismaClient({
    // Query logging spams the console because the job poller runs every few
    // seconds. Enable it explicitly with DEBUG_PRISMA=1 when needed.
    log:
      process.env.DEBUG_PRISMA === "1" ? ["query", "error", "warn"] : ["error", "warn"],
  });

const globalForPrisma = globalThis as unknown as {
  prisma: ReturnType<typeof createPrismaClient> | undefined;
};

export const db = globalForPrisma.prisma ?? createPrismaClient();

if (env.NODE_ENV !== "production") globalForPrisma.prisma = db;
