"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass, hintClass, labelClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";
import { DemoAccountNote } from "~/components/demo-account-note";
import { WizardNotice } from "~/components/onboarding/wizard";
import { api } from "~/trpc/react";

export default function SignUpPage() {
  const router = useRouter();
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

    await register.mutateAsync({ name, username, password });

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
      <Card className="p-8">
        <h1 className="text-ink text-3xl font-black tracking-tight">
          Create Your Account
        </h1>
        <p className="text-cool-sky-200 mt-1 text-sm">
          Join Creator Circle as a UGC creator.
        </p>

        <DemoAccountNote />

        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
          <label className={labelClass}>
            Display name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className={fieldClass}
            />
          </label>

          <label className={labelClass}>
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              pattern="[a-zA-Z0-9_]+"
              aria-describedby="username-hint"
              className={fieldClass}
            />
            <span id="username-hint" className={hintClass}>
              Letters, numbers and underscores. It appears in your portfolio
              links.
            </span>
          </label>

          <label className={labelClass}>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
              minLength={6}
              aria-describedby="password-hint"
              className={fieldClass}
            />
            <span id="password-hint" className={hintClass}>
              At least 6 characters.
            </span>
          </label>

          {error ? <WizardNotice tone="error">{error}</WizardNotice> : null}

          <BrutalButton
            busy={register.isPending}
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={register.isPending}
            className="mt-1"
          >
            {register.isPending ? "Creating Account" : "Create Account"}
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
