"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

import { BrutalButton } from "~/components/ui/brutal-button";
import { fieldClass, labelClass } from "~/components/ui/field";
import { Card } from "~/components/ui/card";
import { DemoAccountNote } from "~/components/demo-account-note";
import { WizardNotice } from "~/components/onboarding/wizard";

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
    <main className="mx-auto flex max-w-md flex-col px-4 py-16">
      <Card className="p-8">
        <h1 className="text-ink text-3xl font-black tracking-tight">
          Sign In
        </h1>

        <DemoAccountNote />

        <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
          <label className={labelClass}>
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              className={fieldClass}
            />
          </label>

          <label className={labelClass}>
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

          {error ? <WizardNotice tone="error">{error}</WizardNotice> : null}

          <BrutalButton
            busy={loading}
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={loading}
            className="mt-1"
          >
            {loading ? "Signing In" : "Sign In"}
          </BrutalButton>
        </form>

        <p className="text-cool-sky-200 mt-6 text-center text-sm">
          No account yet?{" "}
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
