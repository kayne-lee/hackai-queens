/**
 * Next.js instrumentation: runs once when the server process boots.
 * We use it to start the in-process job poller (scraping / LLM jobs).
 *
 * The app must run under Bun because the OpenCode SDK uses `await using`.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { startJobWorker } = await import("./server/jobs/worker");
  startJobWorker();
}
