import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { IntrosClient } from "~/components/creator/intros-client";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";

export const metadata: Metadata = { title: "Warm intros" };

export default async function IntrosPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <SectionHeading
        title="Warm intros"
        subtitle="Mutuals who've worked with local brands, and a message asking them to introduce you."
        className="mb-8"
      />
      <IntrosClient />
    </main>
  );
}
