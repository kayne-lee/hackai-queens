import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PortfolioList } from "~/components/portfolio/portfolio-list";
import { BrutalButton } from "~/components/ui/brutal-button";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";


export const metadata: Metadata = { title: "Portfolios" };

export default async function PortfoliosPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <SectionHeading
        title="Portfolios"
        subtitle="A page of your best videos, picked for one brand. Send the link when you pitch."
        action={
          <BrutalButton href="/creator/portfolios/new" variant="primary">
            New Portfolio
          </BrutalButton>
        }
        className="mb-8"
      />
      <PortfolioList />
    </main>
  );
}
