import "~/styles/globals.css";

import { type Metadata } from "next";
import { Geist } from "next/font/google";

import { GlassProvider } from "~/components/glass-provider";
import { SiteHeader } from "~/components/site-header";
import { TRPCReactProvider } from "~/trpc/react";

export const metadata: Metadata = {
  title: "UGC Connections — warm intros for creators & local brands",
  description:
    "Find warm intros through mutuals, discover local brand deals, and build targeted UGC portfolios.",
  icons: [{ rel: "icon", url: "/favicon.ico" }],
};

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
});

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={geist.variable}>
      <body className="min-h-screen antialiased">
        <TRPCReactProvider>
          <GlassProvider>
            <SiteHeader />
            {children}
          </GlassProvider>
        </TRPCReactProvider>
      </body>
    </html>
  );
}
