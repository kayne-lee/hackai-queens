"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => void signOut({ callbackUrl: "/" })}
      className="rounded-full border border-cool-sky-800 px-3 py-1.5 font-medium text-cool-sky-200 transition hover:bg-cool-sky-900"
    >
      Sign out
    </button>
  );
}
