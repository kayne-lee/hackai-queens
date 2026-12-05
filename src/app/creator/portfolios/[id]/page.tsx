import { redirect } from "next/navigation";

import { PortfolioEditor } from "~/components/portfolio/portfolio-editor";
import { auth } from "~/server/auth";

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
      <p className="text-sm font-semibold uppercase tracking-wide text-rose-kiss-400">
        Portfolio editor
      </p>
      <h1 className="mb-8 mt-2 text-3xl font-bold text-cool-sky-100">
        Customise your portfolio
      </h1>
      <PortfolioEditor id={id} />
    </main>
  );
}
