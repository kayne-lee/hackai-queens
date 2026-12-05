import { redirect } from "next/navigation";

import { CreatorOnboardingForm } from "~/components/creator/creator-onboarding-form";
import { auth } from "~/server/auth";

export default async function CreatorOnboardingPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-rose-kiss-400">
        Creator onboarding
      </p>
      <h1 className="mt-2 text-3xl font-bold text-cool-sky-100">
        Build your portfolio
      </h1>
      <p className="mt-2 max-w-2xl text-cool-sky-200">
        Add your details and past work. We use this to match you with local brand
        deals and to build targeted UGC portfolios.
      </p>

      <div className="mt-8">
        <CreatorOnboardingForm />
      </div>
    </main>
  );
}
