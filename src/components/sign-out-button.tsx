"use client";

import { signOut } from "next-auth/react";

import { BrutalButton } from "~/components/ui/brutal-button";

export function SignOutButton() {
  return (
    <BrutalButton
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => void signOut({ callbackUrl: "/" })}
    >
      Sign Out
    </BrutalButton>
  );
}
