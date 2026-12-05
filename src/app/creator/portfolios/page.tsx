import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PortfolioList } from "~/components/portfolio/portfolio-list";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";


export const metadata: Metadata = { title: "Portfolios" };

export default async function PortfoliosPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <SectionHeading
        eyebrow="UGC portfolios"
        title="Targeted portfolios"
        subtitle="Build a short, name-branded portfolio. Generate one tailored to a specific business — we reorder your work to match their brand."
        className="mb-8"
      />
      <PortfolioList />
    </main>
  );
}
