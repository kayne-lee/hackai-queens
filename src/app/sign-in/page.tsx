"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

import { Button } from "~/components/liquikit/button";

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
      <div className="glass-surface rounded-3xl p-8">
        <h1 className="text-2xl font-bold text-cool-sky-100">Welcome back</h1>
        <p className="mt-1 text-sm text-cool-sky-300">
          Sign in with your username and password.
        </p>

        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-cool-sky-200">
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              className="rounded-xl border border-cool-sky-800 bg-white px-3 py-2.5 text-cool-sky-100 outline-none focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-700/40"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-medium text-cool-sky-200">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className="rounded-xl border border-cool-sky-800 bg-white px-3 py-2.5 text-cool-sky-100 outline-none focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-700/40"
            />
          </label>

          {error ? (
            <p className="rounded-lg bg-rose-kiss-900 px-3 py-2 text-sm text-rose-kiss-300">
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            variant="prominent"
            size="large"
            block
            disabled={loading}
            className="mt-1"
          >
            {loading ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-cool-sky-300">
          New here?{" "}
          <Link href="/sign-up" className="font-semibold text-cool-sky-400">
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}
