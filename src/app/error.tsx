"use client";

import { useEffect } from "react";

import { BrandMessage } from "~/components/brand-message";
import { BrutalButton } from "~/components/ui/brutal-button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <BrandMessage
      eyebrow="Something broke"
      title="We dropped the ball."
      actions={
        <>
          <BrutalButton onClick={reset} variant="primary">
            Try again
          </BrutalButton>
          <BrutalButton href="/" variant="ghost">
            Back home
          </BrutalButton>
        </>
      }
    >
      Something went wrong on our side. Try again, and if it keeps happening,
      head back home and start over.
    </BrandMessage>
  );
}
