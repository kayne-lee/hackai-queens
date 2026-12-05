"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

import { Button } from "~/components/liquikit/button";
import { api } from "~/trpc/react";

type Role = "CREATOR" | "BUSINESS";

export default function SignUpPage() {
  const router = useRouter();
  const [role, setRole] = useState<Role>("CREATOR");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const register = api.auth.register.useMutation({
    onError: (mutationError) => {
      setError(mutationError.message);
    },
  });

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    await register.mutateAsync({ role, name, username, password });

    const result = await signIn("credentials", {
      username,
      password,
      redirect: false,
    });

    if (!result || result.error) {
      setError("Account created, but sign-in failed. Please sign in.");
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <main className="mx-auto flex max-w-md flex-col px-4 py-16">
      <div className="glass-surface rounded-3xl p-8">
        <h1 className="text-2xl font-bold text-cool-sky-100">Create your account</h1>
        <p className="mt-1 text-sm text-cool-sky-300">
          Choose how you&apos;ll use UGC Connections.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-2 rounded-xl bg-cool-sky-900 p-1">
          {(["CREATOR", "BUSINESS"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setRole(option)}
              className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                role === option
                  ? "bg-white text-cool-sky-200 shadow-sm"
                  : "text-cool-sky-300 hover:text-cool-sky-200"
              }`}
            >
              {option === "CREATOR" ? "Creator" : "Business"}
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-cool-sky-200">
            {role === "BUSINESS" ? "Business name" : "Display name"}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="rounded-xl border border-cool-sky-800 bg-white px-3 py-2.5 text-cool-sky-100 outline-none focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-700/40"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-medium text-cool-sky-200">
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              pattern="[a-zA-Z0-9_]+"
              className="rounded-xl border border-cool-sky-800 bg-white px-3 py-2.5 text-cool-sky-100 outline-none focus:border-cool-sky-400 focus:ring-2 focus:ring-cool-sky-700/40"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-medium text-cool-sky-200">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
              minLength={6}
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
            disabled={register.isPending}
            className="mt-1"
          >
            {register.isPending ? "Creating account…" : "Create account"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-cool-sky-300">
          Already have an account?{" "}
          <Link href="/sign-in" className="font-semibold text-cool-sky-400">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
