import type { Metadata } from "next";

import { BrandMessage } from "~/components/brand-message";
import { Badge } from "~/components/ui/badge";
import { BrutalButton } from "~/components/ui/brutal-button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <BrandMessage
      meta={<Badge tone="snow">404</Badge>}
      title="Page not found"
      actions={
        <>
          <BrutalButton href="/" variant="primary">
            Back Home
          </BrutalButton>
          <BrutalButton href="/dashboard" variant="ghost">
            Go to Dashboard
          </BrutalButton>
        </>
      }
    >
      The page or portfolio you&apos;re looking for doesn&apos;t exist, or it
      isn&apos;t public anymore.
    </BrandMessage>
  );
}
