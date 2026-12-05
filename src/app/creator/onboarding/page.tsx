import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CreatorOnboardingForm } from "~/components/creator/creator-onboarding-form";
import { BrutalButton } from "~/components/ui/brutal-button";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";
import { db } from "~/server/db";

export const metadata: Metadata = { title: "Creator onboarding" };

export default async function CreatorOnboardingPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");

  // Onboarding is "done" once they have a TikTok handle and a saved plan.
  // (No schema flag: the plan is what the funnel produces.)
  const profile = await db.creatorProfile.findUnique({
    where: { userId: session.user.id },
    select: { handleTiktok: true, brandPlan: true },
  });
  if (profile?.handleTiktok && profile?.brandPlan) redirect("/creator");

  return (
    <main className="mx-auto max-w-4xl px-4 py-12">
      <SectionHeading
        eyebrow="Creator onboarding"
        title="Let's build your circle"
        subtitle="Drop your TikTok handle. We'll read your bio, import your videos, and help you pick the community you want to grow in."
        action={
          <BrutalButton href="/creator" variant="ghost" size="sm">
            Back to Dashboard
          </BrutalButton>
        }
      />

      <div className="mt-8">
        <CreatorOnboardingForm />
      </div>
    </main>
  );
}
