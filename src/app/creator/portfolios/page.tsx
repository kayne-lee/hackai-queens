import { redirect } from "next/navigation";

import { PortfolioList } from "~/components/portfolio/portfolio-list";
import { auth } from "~/server/auth";

export default async function PortfoliosPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-rose-kiss-400">
        UGC portfolios
      </p>
      <h1 className="mt-2 text-3xl font-bold text-cool-sky-100">
        Targeted portfolios
      </h1>
      <p className="mb-8 mt-2 max-w-2xl text-cool-sky-200">
        Build a short, name-branded portfolio. Generate one tailored to a
        specific business — we reorder your work to match their brand.
      </p>
      <PortfolioList />
    </main>
  );
}
