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
      title="Something Went Wrong"
      actions={
        <>
          <BrutalButton onClick={reset} variant="primary">
            Try Again
          </BrutalButton>
          <BrutalButton href="/dashboard" variant="ghost">
            Go to Dashboard
          </BrutalButton>
        </>
      }
    >
      This page failed to load. Try again, or go back to your dashboard.
    </BrandMessage>
  );
}
