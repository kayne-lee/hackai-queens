import { NextResponse } from "next/server";

import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { recordPitchView } from "~/server/pitches";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Tracked pitch link: /r/<token>?via=email|tiktok. Logs an anonymous open
 * (skipping the creator themselves and link-preview bots), then redirects to
 * the pitch's destination.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const url = new URL(request.url);

  let viewerCreatorId: string | null = null;
  try {
    const session = await auth();
    if (session?.user) {
      const profile = await db.creatorProfile.findUnique({
        where: { userId: session.user.id },
        select: { id: true },
      });
      viewerCreatorId = profile?.id ?? null;
    }
  } catch {
    // anonymous
  }

  const destination = await recordPitchView({
    token,
    via: url.searchParams.get("via"),
    userAgent: request.headers.get("user-agent"),
    viewerCreatorId,
  });
  return NextResponse.redirect(new URL(destination, url.origin), 302);
}
