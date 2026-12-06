import { cn } from "~/lib/utils";

/**
 * Demo credentials shown on the auth pages so people can sign in without
 * creating an account. Mirrors the seeded creator (`prisma/seed.ts`).
 */
export function DemoAccountNote({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "border-ink shadow-brutal-sm rounded-chunky mt-5 border-2 bg-royal-gold-900 px-3 py-2.5",
        className,
      )}
    >
      <p className="text-royal-gold-100 text-[0.7rem] font-black tracking-[0.18em] uppercase">
        Demo Account
      </p>
      <p className="text-ink mt-1 text-sm font-semibold">
        username: <span className="font-black">naveini</span>
      </p>
      <p className="text-ink text-sm font-semibold">
        password: <span className="font-black">demo1234</span>
      </p>
    </div>
  );
}
