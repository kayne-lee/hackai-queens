import { z } from "zod";

import { parseStringArray } from "~/lib/json";
import {
  buildBrandPlanPrompt,
  chatMessageSchema,
} from "~/server/agents/brand-plan";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { runAgentPromptTextStream } from "~/server/opencode/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  messages: z.array(chatMessageSchema).min(1).max(40),
  currentPlan: z.string().max(4000).optional(),
});

/**
 * Streams the brand-plan coach's reply as newline-delimited JSON:
 *   {"text": "<accumulated assistant text>"}   (repeated while generating)
 *   {"done": true, "text": "<final text>"}      (once, at the end)
 *   {"error": "<message>"}                      (on failure with no text)
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const json = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return new Response("Bad request", { status: 400 });
  }

  const profile = await db.creatorProfile.findUnique({
    where: { userId: session.user.id },
    select: {
      name: true,
      niche: true,
      bio: true,
      city: true,
      followerCount: true,
      avgViews: true,
    },
  });

  const prompt = buildBrandPlanPrompt({
    name: profile?.name ?? null,
    niche: profile ? parseStringArray(profile.niche).join(", ") : "",
    bio: profile?.bio ?? null,
    city: profile?.city ?? null,
    followerCount: profile?.followerCount ?? null,
    avgViews: profile?.avgViews ?? null,
    currentPlan: parsed.data.currentPlan,
    messages: parsed.data.messages,
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };
      let latest = "";
      try {
        const text = await runAgentPromptTextStream(prompt, {
          timeoutMs: 90_000,
          onDelta: (_delta, accumulated) => {
            latest = accumulated;
            send({ text: accumulated });
          },
        });
        send({ done: true, text: text || latest });
      } catch (error) {
        // If we already streamed some text, hand it back so the turn isn't lost.
        if (latest) {
          send({ done: true, text: latest });
        } else {
          send({
            error: error instanceof Error ? error.message : "Agent failed",
          });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}
