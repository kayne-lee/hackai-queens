import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PortfolioList } from "~/components/portfolio/portfolio-list";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";


export const metadata: Metadata = { title: "Portfolios" };

export default async function PortfoliosPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <SectionHeading
        eyebrow="UGC portfolios"
        title="Pitch portfolios"
        subtitle="Build a short, name-branded portfolio of your best UGC and share the link when you pitch a brand."
        className="mb-8"
      />
      <PortfolioList />
    </main>
  );
}
