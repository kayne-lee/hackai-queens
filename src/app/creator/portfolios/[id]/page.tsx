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
  if (session.user.role === "BUSINESS") redirect("/business");

  const { id } = await params;

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <SectionHeading
        eyebrow="Portfolio editor"
        title="Customise your portfolio"
        className="mb-8"
      />
      <PortfolioEditor id={id} />
    </main>
  );
}
