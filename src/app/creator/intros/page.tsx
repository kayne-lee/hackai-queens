import { redirect } from "next/navigation";

import { IntrosClient } from "~/components/creator/intros-client";
import { auth } from "~/server/auth";

export default async function IntrosPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-rose-kiss-400">
        Warm intros
      </p>
      <h1 className="mt-2 text-3xl font-bold text-cool-sky-100">
        Reach brands through people you know
      </h1>
      <p className="mb-8 mt-2 max-w-2xl text-cool-sky-200">
        We connect your mutuals to the local businesses they&apos;ve worked with,
        so you can ask for a warm introduction instead of a cold DM.
      </p>
      <IntrosClient />
    </main>
  );
}
