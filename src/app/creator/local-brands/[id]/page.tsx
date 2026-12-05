import { redirect } from "next/navigation";

import { LocalBrandDetail } from "~/components/creator/local-brand-detail";
import { auth } from "~/server/auth";

export default async function LocalBrandPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "BUSINESS") redirect("/business");
  const { id } = await params;

  return (
    <main className="mx-auto max-w-5xl px-4 py-12">
      <LocalBrandDetail id={id} />
    </main>
  );
}
