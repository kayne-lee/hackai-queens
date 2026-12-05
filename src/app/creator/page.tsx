import { redirect } from "next/navigation";

import { auth } from "~/server/auth";

export default async function CreatorDashboard() {
  const session = await auth();

  if (!session?.user) {
    redirect("/sign-in");
  }
  if (session.user.role === "BUSINESS") {
    redirect("/business");
  }

  const steps = [
    {
      title: "Build your creator profile",
      body: "Add your handles, intro, view/follower counts and city.",
    },
    {
      title: "Upload your portfolio",
      body: "Link a website, or upload a PDF / image of your past work.",
    },
    {
      title: "Find warm intros",
      body: "We surface mutuals who have worked with local brands.",
    },
    {
      title: "Generate a targeted portfolio",
      body: "Create a business-specific UGC page with a short link.",
    },
  ];

  return (
    <main className="mx-auto max-w-5xl px-4 py-14">
      <p className="text-sm font-semibold uppercase tracking-wide text-rose-kiss-400">
        Creator dashboard
      </p>
      <h1 className="mt-2 text-3xl font-bold text-cool-sky-100">
        Hi {session.user.name ?? session.user.username} 👋
      </h1>
      <p className="mt-2 text-cool-sky-200">
        Let&apos;s get you in front of local brands — the warm way.
      </p>

      <section className="mt-10 grid gap-4 sm:grid-cols-2">
        {steps.map((step, index) => (
          <article key={step.title} className="glass-surface rounded-3xl p-6">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-cool-sky-500 text-sm font-bold text-white">
              {index + 1}
            </span>
            <h2 className="mt-3 text-lg font-semibold text-cool-sky-100">
              {step.title}
            </h2>
            <p className="mt-1 text-sm text-cool-sky-200">{step.body}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
