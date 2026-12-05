import { redirect } from "next/navigation";

import { CreatorOnboardingForm } from "~/components/creator/creator-onboarding-form";
import { BrutalButton } from "~/components/ui/brutal-button";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";

export default async function CreatorOnboardingPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");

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
