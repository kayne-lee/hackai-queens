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
  if (session.user.role === "BUSINESS") redirect("/business");

  // Once a creator has a handle, they've started onboarding — send them to the
  // profile/portfolio editor instead of replaying the wizard.
  const profile = await db.creatorProfile.findUnique({
    where: { userId: session.user.id },
    select: { handleTiktok: true },
  });
  if (profile?.handleTiktok) redirect("/creator/profile");

  return (
    <main className="mx-auto max-w-4xl px-4 py-12">
      <SectionHeading
        eyebrow="Creator onboarding"
        title="Build your portfolio"
        subtitle="Add your details and past work. We use this to match you with local brand deals and to build targeted UGC portfolios."
        action={
          <BrutalButton href="/creator" variant="ghost" size="sm">
            Back to dashboard
          </BrutalButton>
        }
      />

      <div className="mt-8">
        <CreatorOnboardingForm />
      </div>
    </main>
  );
}
