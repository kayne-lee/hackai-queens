import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BusinessOnboardingForm } from "~/components/business/business-onboarding-form";
import { BrutalButton } from "~/components/ui/brutal-button";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";


export const metadata: Metadata = { title: "Brand onboarding" };

export default async function BusinessOnboardingPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "CREATOR") redirect("/creator");

  return (
    <main className="mx-auto max-w-4xl px-4 py-12">
      <SectionHeading
        eyebrow="Business onboarding"
        title="Tell us about your brand"
        subtitle="Add your links and budget, then answer a couple of questions. We'll match you with local UGC creators — on-platform creators first."
        action={
          <BrutalButton href="/business" variant="ghost" size="sm">
            Back to dashboard
          </BrutalButton>
        }
      />

      <div className="mt-8">
        <BusinessOnboardingForm />
      </div>
    </main>
  );
}
