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

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <SectionHeading
        title="Your profile & portfolio"
        subtitle="Edit your details, manage your videos and write your brand plan."
        action={
          <BrutalButton href="/creator" variant="ghost" size="sm">
            Back to Dashboard
          </BrutalButton>
        }
      />
      <div className="mt-8">
        <CreatorProfileEditor />
      </div>
    </main>
  );
}
