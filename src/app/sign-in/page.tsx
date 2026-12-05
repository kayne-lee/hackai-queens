"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

import { BRAND, BrandLockup } from "~/components/brand";
import { BrutalButton } from "~/components/ui/brutal-button";
import { GlassCard } from "~/components/ui/glass-card";

const inputClass =
  "w-full rounded-xl border-2 border-ink bg-white px-3 py-2.5 text-sm font-medium text-ink shadow-brutal-sm outline-none transition placeholder:text-cool-sky-300 focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-400/40";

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
      <GlassCard brutal className="p-8">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-rose-kiss-300">
          Welcome back
        </p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-ink">
          Sign in
        </h1>
        <p className="mt-1 text-sm text-cool-sky-200">
          Sign in with your username and password.
        </p>

        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              className={inputClass}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-bold text-ink">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className={inputClass}
            />
          </label>

          {error ? (
            <p className="rounded-xl border-2 border-ink bg-rose-kiss-900 px-3 py-2 text-sm font-medium text-rose-kiss-200 shadow-brutal-sm">
              {error}
            </p>
          ) : null}

          <BrutalButton
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={loading}
            className="mt-1"
          >
            {loading ? "Signing in…" : "Sign in"}
          </BrutalButton>
        </form>

        <p className="mt-6 text-center text-sm text-cool-sky-200">
          New here?{" "}
          <Link
            href="/sign-up"
            className="font-bold text-cool-sky-300 underline decoration-2 underline-offset-2 hover:text-ink"
          >
            Create an account
          </Link>
        </p>
      </GlassCard>
    </main>
  );
}
