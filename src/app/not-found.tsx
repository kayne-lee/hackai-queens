import type { Metadata } from "next";

import { BrandMessage } from "~/components/brand-message";
import { BrutalButton } from "~/components/ui/brutal-button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <BrandMessage
      eyebrow="404"
      title="This one's outside the circle."
      actions={
        <>
          <BrutalButton href="/" variant="primary">
            Back Home
          </BrutalButton>
          <BrutalButton href="/dashboard" variant="ghost">
            Go to My Dashboard
          </BrutalButton>
        </>
      }
    >
      The page or portfolio you&apos;re looking for doesn&apos;t exist, or it
      isn&apos;t public anymore.
    </BrandMessage>
  );
}
