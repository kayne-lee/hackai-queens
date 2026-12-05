"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { use, useState } from "react";

import { BRAND, BrandLockup } from "~/components/brand";
import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";
import { api } from "~/trpc/react";

type Role = "CREATOR" | "BUSINESS";

/** `?role=business` / `?role=creator` preselects the account type (landing CTAs). */
function roleFromParam(value: string | string[] | undefined): Role {
  return value === "business" ? "BUSINESS" : "CREATOR";
}

export default function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string | string[] }>;
}) {
  const { role: roleParam } = use(searchParams);
  const router = useRouter();
  const [role, setRole] = useState<Role>(() => roleFromParam(roleParam));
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
      <Link
        href="/"
        aria-label={`${BRAND.name} home`}
        className="mb-6 self-center"
      >
        <BrandLockup className="h-10" />
      </Link>
      <Card className="p-8">
        <p className="text-rose-kiss-300 text-xs font-black tracking-[0.2em] uppercase">
          Get started
        </p>
        <h1 className="text-ink mt-2 text-3xl font-black tracking-tight">
          Create your account
        </h1>
        <p className="text-cool-sky-200 mt-1 text-sm">
          Choose how you&apos;ll use Creator Circle.
        </p>

        <div className="rounded-chunky border-ink bg-bright-snow shadow-brutal-sm mt-6 grid grid-cols-2 gap-1 border-2 p-1">
          {(["CREATOR", "BUSINESS"] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setRole(option)}
              aria-pressed={role === option}
              className={`rounded-lg px-3 py-2 text-sm font-bold transition ${
                role === option
                  ? "bg-cool-sky-500 text-ink"
                  : "text-cool-sky-200 hover:bg-cool-sky-900"
              }`}
            >
              {option === "CREATOR" ? "Creator" : "Business"}
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
          <label className="text-ink flex flex-col gap-1.5 text-sm font-bold">
            {role === "BUSINESS" ? "Business name" : "Display name"}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className={fieldClass}
            />
          </label>

          <label className="text-ink flex flex-col gap-1.5 text-sm font-bold">
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              pattern="[a-zA-Z0-9_]+"
              className={fieldClass}
            />
          </label>

          <label className="text-ink flex flex-col gap-1.5 text-sm font-bold">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
              minLength={6}
              className={fieldClass}
            />
          </label>

          {error ? (
            <p className="rounded-chunky border-ink bg-rose-kiss-900 text-rose-kiss-200 shadow-brutal-sm border-2 px-3 py-2 text-sm font-medium">
              {error}
            </p>
          ) : null}

          <BrutalButton
            busy={register.isPending}
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={register.isPending}
            className="mt-1"
          >
            {register.isPending ? "Creating account" : "Create account"}
          </BrutalButton>
        </form>

        <p className="text-cool-sky-200 mt-6 text-center text-sm">
          Already have an account?{" "}
          <Link
            href="/sign-in"
            className="text-cool-sky-300 hover:text-ink font-bold underline decoration-2 underline-offset-2"
          >
            Sign in
          </Link>
        </p>
      </Card>
    </main>
  );
}
