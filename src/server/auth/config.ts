import { PrismaAdapter } from "@auth/prisma-adapter";
import { type DefaultSession, type NextAuthConfig } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { z } from "zod";

import { db } from "~/server/db";
import { verifyPassword } from "~/server/auth/password";

/**
 * Module augmentation for `next-auth` types so we can expose `id` and
 * `username` on the session with full type safety. Every account is a creator.
 */
declare module "next-auth" {
  interface Session extends DefaultSession {
    user: {
      id: string;
      username: string;
    } & DefaultSession["user"];
  }

  interface User {
    username?: string;
  }
}

const credentialsSchema = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(1).max(128),
});

export const authConfig = {
  trustHost: true,
  session: { strategy: "jwt" },
  adapter: PrismaAdapter(db),
  providers: [
    CredentialsProvider({
      name: "Username and password",
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const { username, password } = parsed.data;
        const user = await db.user.findUnique({
          where: { username },
          include: { creatorProfile: { select: { id: true } } },
        });
        // Creators only: accounts without a creator profile can't sign in.
        if (!user?.creatorProfile) return null;

        const valid = await verifyPassword(password, user.passwordHash);
        if (!valid) return null;

        return {
          id: user.id,
          name: user.name,
          username: user.username,
        };
      },
    }),
  ],
  callbacks: {
    // Sessions are stateless JWTs, so a cookie can outlive its user: the
    // shared demo database gets re-seeded / swapped, which recreates users.
    // Returning null signs that browser out instead of every query failing
    // with "Creator profile not found".
    jwt: async ({ token, user }) => {
      if (user) {
        token.id = user.id;
        token.username = user.username ?? "";
        return token;
      }
      if (typeof token.id !== "string") return null;
      const exists = await db.user
        .findUnique({ where: { id: token.id }, select: { creatorProfile: { select: { id: true } } } })
        .catch(() => undefined);
      // On a DB error keep the session (don't sign everyone out on a hiccup).
      if (exists === undefined) return token;
      return exists?.creatorProfile ? token : null;
    },
    session: ({ session, token }) => ({
      ...session,
      user: {
        ...session.user,
        id: (token.id as string | undefined) ?? "",
        username: (token.username as string | undefined) ?? "",
      },
    }),
  },
  pages: {
    signIn: "/sign-in",
  },
} satisfies NextAuthConfig;
