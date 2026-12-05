import { redirect } from "next/navigation";

import { BusinessOnboardingForm } from "~/components/business/business-onboarding-form";
import { auth } from "~/server/auth";

export default async function BusinessOnboardingPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "CREATOR") redirect("/creator");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-rose-kiss-400">
        Business onboarding
      </p>
      <h1 className="mt-2 text-3xl font-bold text-cool-sky-100">
        Tell us about your brand
      </h1>
      <p className="mt-2 max-w-2xl text-cool-sky-200">
        Add your links and budget, then answer a couple of questions. We&apos;ll
        match you with local UGC creators — on-platform creators first.
      </p>

      <div className="mt-8">
        <BusinessOnboardingForm />
      </div>
    </main>
  );
}
