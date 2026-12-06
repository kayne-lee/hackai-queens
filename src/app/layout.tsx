import "~/styles/globals.css";
import "~/styles/loaders.css";

import { type Metadata, type Viewport } from "next";
import { Geist } from "next/font/google";

import { BRAND } from "~/components/brand";
import { env } from "~/env";
import { SiteHeader } from "~/components/site-header";
import { SiteHeaderGate } from "~/components/site-header-gate";
import { TRPCReactProvider } from "~/trpc/react";

export const metadata: Metadata = {
  metadataBase: new URL(env.SITE_URL ?? "http://localhost:3000"),
  title: {
    default: `${BRAND.name} | ${BRAND.tagline}`,
    template: `%s · ${BRAND.name}`,
  },
  description: BRAND.description,
  applicationName: BRAND.name,
  icons: {
    icon: [
      { url: "/brand/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "48x48" },
    ],
    apple: [{ url: "/brand/apple-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    siteName: BRAND.name,
    title: `${BRAND.name} | ${BRAND.tagline}`,
    description: BRAND.description,
    type: "website",
    images: [
      {
        url: "/brand/meta.png",
        width: 1920,
        height: 1080,
        alt: `${BRAND.name} — ${BRAND.tagline}`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND.name} | ${BRAND.tagline}`,
    description: BRAND.description,
    images: ["/brand/meta.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#f9f9f9",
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
          <SiteHeaderGate>
            <SiteHeader />
          </SiteHeaderGate>
          {children}
        </TRPCReactProvider>
      </body>
    </html>
  );
}
