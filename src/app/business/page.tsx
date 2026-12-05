import { redirect } from "next/navigation";

import { auth } from "~/server/auth";

export default async function BusinessDashboard() {
  const session = await auth();

  if (!session?.user) {
    redirect("/sign-in");
  }
  if (session.user.role === "CREATOR") {
    redirect("/creator");
  }

  const steps = [
    {
      title: "Add your business",
      body: "Paste your Instagram, TikTok, website or Google Maps link.",
    },
    {
      title: "Tell us what you need",
      body: "Answer a few questions while we study your business.",
    },
    {
      title: "Review matched creators",
      body: "See local creators ranked by fit, with the reasons why.",
    },
    {
      title: "Reach out",
      body: "Contact creators through a warm intro or a ready-made pitch.",
    },
  ];

  return (
    <main className="mx-auto max-w-5xl px-4 py-14">
      <p className="text-sm font-semibold uppercase tracking-wide text-rose-kiss-400">
        Business dashboard
      </p>
      <h1 className="mt-2 text-3xl font-bold text-cool-sky-100">
        {session.user.name ?? session.user.username}
      </h1>
      <p className="mt-2 text-cool-sky-200">
        Find local UGC creators who already make the content you need.
      </p>

      <section className="mt-10 grid gap-4 sm:grid-cols-2">
        {steps.map((step, index) => (
          <article key={step.title} className="glass-surface rounded-3xl p-6">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-rose-kiss-500 text-sm font-bold text-white">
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
