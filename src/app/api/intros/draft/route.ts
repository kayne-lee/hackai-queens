import { z } from "zod";

import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { draftWarmIntro } from "~/server/intros/draft";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    personHandle: z.string().min(1).max(120),
    localBusinessId: z.string().min(1).max(64).optional(),
    businessHandle: z.string().min(1).max(120).optional(),
    force: z.boolean().optional(),
  })
  .refine((body) => body.localBusinessId ?? body.businessHandle, "A business is required");

/**
 * Drafts a personal warm-intro DM, streaming the agent's research as NDJSON:
 *   {"step": "<what it's doing>"}   (repeated)
 *   {"done": true, "draft": IntroDraft}
 *   {"error": "<message>"}
 */
export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response("Bad request", { status: 400 });

  const creator = await db.creatorProfile.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });
  if (!creator) return new Response("Creator profile not found", { status: 404 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        } catch {
          // client went away
        }
      };
      try {
        const draft = await draftWarmIntro({
          creatorId: creator.id,
          ...parsed.data,
          onStep: (step) => send({ step: step.label }),
        });
        send({ done: true, draft });
      } catch (error) {
        send({ error: error instanceof Error ? error.message : "Couldn't draft the message" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
