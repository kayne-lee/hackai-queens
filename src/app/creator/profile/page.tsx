import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CreatorProfileEditor } from "~/components/creator/creator-profile-editor";
import { BrutalButton } from "~/components/ui/brutal-button";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";


export const metadata: Metadata = { title: "Profile & brand plan" };

export default async function CreatorProfilePage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");

  return (
    <main className="mx-auto max-w-5xl px-4 py-12">
      <SectionHeading
        eyebrow="Creator profile"
        title="Your profile & portfolio"
        subtitle="Edit your details, manage your videos, and shape your Personal Brand Plan with the strategist."
        action={
          <BrutalButton href="/creator" variant="ghost" size="sm">
            Back to dashboard
          </BrutalButton>
        }
      />
      <div className="mt-8">
        <CreatorProfileEditor />
      </div>
    </main>
  );
}
