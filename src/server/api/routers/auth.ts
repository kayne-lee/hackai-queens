import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { hashPassword } from "~/server/auth/password";

const usernameSchema = z
  .string()
  .min(3, "Username must be at least 3 characters")
  .max(32, "Username must be at most 32 characters")
  .regex(/^[a-zA-Z0-9_]+$/, "Use only letters, numbers and underscores");

const registerSchema = z.object({
  username: usernameSchema,
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(128),
  name: z.string().min(1).max(80).optional(),
  role: z.enum(["CREATOR", "BUSINESS"]),
});

export const authRouter = createTRPCRouter({
  register: publicProcedure
    .input(registerSchema)
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.db.user.findUnique({
        where: { username: input.username },
        select: { id: true },
      });
      if (existing) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "That username is already taken.",
        });
      }

      const passwordHash = await hashPassword(input.password);
      const displayName = input.name ?? input.username;

      const user = await ctx.db.user.create({
        data: {
          username: input.username,
          passwordHash,
          name: displayName,
          role: input.role,
          ...(input.role === "CREATOR"
            ? { creatorProfile: { create: {} } }
            : { businessProfile: { create: { name: displayName } } }),
        },
        select: { id: true, username: true, role: true },
      });

      return user;
    }),

  me: publicProcedure.query(({ ctx }) => ctx.session?.user ?? null),
});
