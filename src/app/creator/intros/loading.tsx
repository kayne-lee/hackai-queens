import { IntrosPageSkeleton } from "~/components/creator/intro-skeletons";
import { SectionHeading } from "~/components/ui/section-heading";

/**
 * Same layout as page.tsx with the intro skeletons, so navigating here shows
 * one loader (not the full-page loader followed by the card skeletons).
 */
export default function Loading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12">
      <SectionHeading
        title="Warm Intros"
        subtitle="Mutuals who've worked with local brands, and a message asking them to introduce you."
        className="mb-8"
      />
      <IntrosPageSkeleton />
    </main>
  );
}
