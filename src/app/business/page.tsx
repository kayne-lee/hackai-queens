import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BusinessDashboard } from "~/components/business/business-dashboard";
import { SectionHeading } from "~/components/ui/section-heading";
import { auth } from "~/server/auth";


export const metadata: Metadata = { title: "Brand dashboard" };

export default async function BusinessDashboardPage() {
  const session = await auth();
  if (!session?.user) redirect("/sign-in");
  if (session.user.role === "CREATOR") redirect("/creator");

  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <SectionHeading
        eyebrow="Business dashboard"
        title="Find local UGC creators"
        subtitle="Creators on the platform are matched first, then local discovery runs."
        className="mb-8"
      />
      <BusinessDashboard />
    </main>
  );
}
