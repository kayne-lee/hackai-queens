import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { IntrosClient } from "~/components/creator/intros-client";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";


export const metadata: Metadata = { title: "Warm intros" };

export default async function IntrosPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <SectionHeading
        eyebrow="Warm intros"
        title="Reach brands through people you know"
        subtitle="We connect your mutuals to the local businesses they've worked with, so you can ask for a warm introduction instead of a cold DM."
        className="mb-8"
      />
      <IntrosClient />
    </main>
  );
}
