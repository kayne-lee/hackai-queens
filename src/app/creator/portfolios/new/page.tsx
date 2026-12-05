import { redirect } from "next/navigation";

import { BuildPortfolio } from "~/components/portfolio/build-portfolio";
import { auth } from "~/server/auth";

export default async function NewPortfolioPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");

  return (
    <main className="mx-auto max-w-[1400px] px-4 py-8">
      <BuildPortfolio />
    </main>
  );
}
