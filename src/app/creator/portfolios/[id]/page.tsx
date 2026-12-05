import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PortfolioEditor } from "~/components/portfolio/portfolio-editor";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";


export const metadata: Metadata = { title: "Edit portfolio" };

export default async function PortfolioEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");

  const { id } = await params;

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-8">
      <SectionHeading
        eyebrow="Portfolio editor"
        title="Design your portfolio"
        subtitle="Drag to reorder, edit inline, and watch the live preview update as you go."
        className="mb-6"
      />
      <PortfolioEditor id={id} />
    </main>
  );
}
