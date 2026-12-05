"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

import { BRAND, BrandLockup } from "~/components/brand";
import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";

export default function SignInPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const result = await signIn("credentials", {
      username,
      password,
      redirect: false,
    });

    setLoading(false);

    if (!result || result.error) {
      setError("Incorrect username or password.");
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <main className="mx-auto flex max-w-md flex-col px-4 py-20">
      <Link
        href="/"
        aria-label={`${BRAND.name} home`}
        className="mb-6 self-center"
      >
        <BrandLockup className="h-10" />
      </Link>
      <Card className="p-8">
        <p className="text-rose-kiss-300 text-xs font-black tracking-[0.2em] uppercase">
          Welcome back
        </p>
        <h1 className="text-ink mt-2 text-3xl font-black tracking-tight">
          Sign in
        </h1>
        <p className="text-cool-sky-200 mt-1 text-sm">
          Sign in with your username and password.
        </p>

        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
          <label className="text-ink flex flex-col gap-1.5 text-sm font-bold">
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              className={fieldClass}
            />
          </label>

          <label className="text-ink flex flex-col gap-1.5 text-sm font-bold">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className={fieldClass}
            />
          </label>

          {error ? (
            <p className="rounded-chunky border-ink bg-rose-kiss-900 text-rose-kiss-200 shadow-brutal-sm border-2 px-3 py-2 text-sm font-medium">
              {error}
            </p>
          ) : null}

          <BrutalButton
            busy={loading}
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={loading}
            className="mt-1"
          >
            {loading ? "Signing in" : "Sign in"}
          </BrutalButton>
        </form>

        <p className="text-cool-sky-200 mt-6 text-center text-sm">
          New here?{" "}
          <Link
            href="/sign-up"
            className="text-cool-sky-300 hover:text-ink font-bold underline decoration-2 underline-offset-2"
          >
            Create an account
          </Link>
        </p>
      </Card>
    </main>
  );
}
