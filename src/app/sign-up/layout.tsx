import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { auth } from "~/server/auth";

// The page is a client component, so its title lives here.
export const metadata: Metadata = { title: "Create your account" };

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Already signed in? Registration isn't for you — go to the dashboard.
  const session = await auth();
  if (session?.user) redirect("/dashboard");

  return children;
}
