import { redirect } from "next/navigation";

import { BusinessDashboard } from "~/components/business/business-dashboard";
import { auth } from "~/server/auth";

export default async function BusinessDashboardPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "CREATOR") redirect("/creator");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <p className="text-sm font-semibold uppercase tracking-wide text-rose-kiss-400">
        Business dashboard
      </p>
      <h1 className="mt-2 text-3xl font-bold text-cool-sky-100">
        Find local UGC creators
      </h1>
      <p className="mb-8 mt-2 text-cool-sky-200">
        Creators on the platform are matched first, then local discovery runs.
      </p>
      <BusinessDashboard />
    </main>
  );
}
