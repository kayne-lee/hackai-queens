/**
 * OpenCode SDK host.
 *
 * The SDK is ESM using `await using`, so it only parses under Bun. The app is
 * therefore run with `bun --bun next dev|start` (see package.json). We import it
 * dynamically so Node-only tooling (tsc, prisma) never has to parse it.
 *
 * The host is a process-wide singleton guarded on globalThis so Next.js HMR
 * doesn't create a new host on every reload.
 */

import type { JobProgress, JobProgressStep } from "~/lib/json";

async function createHost() {
  const { OpenCode } = await import("@opencode/sdk");
  return OpenCode.create();
}

type OpenCodeHost = Awaited<ReturnType<typeof createHost>>;

const globalForOpenCode = globalThis as unknown as {
  opencodeHost?: Promise<OpenCodeHost>;
};

export function getOpenCodeHost(): Promise<OpenCodeHost> {
  globalForOpenCode.opencodeHost ??= createHost();
  return globalForOpenCode.opencodeHost;
}

export async function closeOpenCodeHost(): Promise<void> {
  const existing = globalForOpenCode.opencodeHost;
  if (!existing) return;
  globalForOpenCode.opencodeHost = undefined;
  try {
    const host = await existing;
    await host.close();
  } catch {
    // best-effort shutdown
  }
}

export async function isOpenCodeAvailable(): Promise<boolean> {
  try {
    await getOpenCodeHost();
    return true;
  } catch {
    return false;
  }
}

const WORKSPACE = process.cwd();
const DEFAULT_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 1_000;
const MAX_TEXT_STEP = 160;

/** A single progress step, shared with the Job progress payload. */
export type ProgressStep = JobProgressStep;
/** New steps discovered since the previous poll (plus a timestamp). */
export type ProgressUpdate = JobProgress;
export type ProgressHandler = (update: ProgressUpdate) => void;

export type RunAgentPromptStreamOptions = {
  onProgress?: ProgressHandler;
  timeoutMs?: number;
};

/**
 * Thrown when a streamed agent run exceeds its timeout. Carries whatever the
 * agent text we saw before giving up, so scrapers can keep partial results.
 */
export class AgentTimeoutError extends Error {
  readonly partialText: string;

  constructor(message: string, partialText: string) {
    super(message);
    this.name = "AgentTimeoutError";
    this.partialText = partialText;
  }
}

/**
 * Run a full agent turn (including tool/MCP calls) and return the assistant's
 * final text.
 *
 * Note: `sessions.generate()` only returns the first assistant message and does
 * not wait for tool execution. The correct flow is prompt → wait for idle →
 * read messages.
 */
export async function runAgentPrompt(
  prompt: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<string> {
  const host = await getOpenCodeHost();
  const session = await host.sessions.create({
    title: "UGC Connections job",
    location: { directory: WORKSPACE },
  });

  const run = async () => {
    await host.sessions.prompt({ sessionID: session.id, text: prompt });
    await host.sessions.wait({ sessionID: session.id });
    const messages = await host.sessions.context({ sessionID: session.id });
    return assistantText(messages);
  };

  return withTimeout(run(), timeoutMs);
}

/**
 * Streaming variant of {@link runAgentPrompt}: identical agent flow, but polls
 * `sessions.context()` (~1s) while the turn is active and reports new tool calls
 * / narration through `onProgress`.
 *
 * We deliberately use polling rather than the Effect-Stream `sessions.log`
 * API: it is simpler, has no extra runtime dependency, and `context()` is
 * already the source of truth for the final answer.
 */
export async function runAgentPromptStream(
  prompt: string,
  options: RunAgentPromptStreamOptions = {},
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const host = await getOpenCodeHost();
  const session = await host.sessions.create({
    title: "UGC Connections job",
    location: { directory: WORKSPACE },
  });

  const tracker = new ProgressTracker(options.onProgress);
  tracker.report([{ at: Date.now(), label: "Agent started", kind: "info" }]);

  const deadline = Date.now() + timeoutMs;
  let waitSettled = false;
  let timedOut = false;

  const run = async () => {
    await host.sessions.prompt({ sessionID: session.id, text: prompt });

    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      try {
        await host.sessions.interrupt({ sessionID: session.id });
      } catch {
        // best-effort
      }
      throw new AgentTimeoutError(
        `OpenCode prompt timed out after ${timeoutMs}ms`,
        tracker.partialText(),
      );
    }

    const waitPromise = host.sessions
      .wait({ sessionID: session.id })
      .finally(() => {
        waitSettled = true;
      });

    // Poll context until `wait` settles (or the deadline passes). Context reads
    // are cheap and always reflect the latest message/part state.
    const poller = (async () => {
      while (!waitSettled) {
        await sleep(POLL_INTERVAL_MS);
        if (waitSettled) break;
        if (Date.now() > deadline) break;
        try {
          const messages = await host.sessions.context({
            sessionID: session.id,
          });
          tracker.ingest(messages);
        } catch {
          // Transient read failure — the next poll (or the final read) fixes it.
        }
      }
    })();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(
          new AgentTimeoutError(
            `OpenCode prompt timed out after ${timeoutMs}ms`,
            tracker.partialText(),
          ),
        );
      }, remaining);
    });

    try {
      await Promise.race([waitPromise, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
      waitSettled = true;
      await poller.catch(() => undefined);
    }

    if (timedOut) {
      // Stop the abandoned run so it doesn't keep driving the shared browser
      // while the single-threaded job worker moves on to the next job.
      try {
        await host.sessions.interrupt({ sessionID: session.id });
      } catch {
        // best-effort
      }
      throw new AgentTimeoutError(
        `OpenCode prompt timed out after ${timeoutMs}ms`,
        tracker.partialText(),
      );
    }

    const messages = await host.sessions.context({ sessionID: session.id });
    tracker.ingest(messages, { final: true });
    return assistantText(messages);
  };

  return run();
}

export type RunAgentTextStreamOptions = {
  /** Called for each incremental text delta (and the accumulated text so far). */
  onDelta?: (delta: string, text: string) => void;
  timeoutMs?: number;
};

type WireEvent = {
  type?: string;
  data?: { sessionID?: string; delta?: string; text?: string };
};

/**
 * Token-streaming variant of {@link runAgentPrompt}.
 *
 * Subscribes to the host's global `events` stream and forwards
 * `session.text.delta` events for this session. This is the correct streaming
 * API: `sessions.log({ follow: true })` only carries **durable** events (it
 * emits `log.synced` and never the ephemeral text deltas). Returns the full
 * assistant text so callers can still parse it.
 */
export async function runAgentPromptTextStream(
  prompt: string,
  options: RunAgentTextStreamOptions = {},
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const host = await getOpenCodeHost();
  const session = await host.sessions.create({
    title: "Brand plan chat",
    location: { directory: WORKSPACE },
  });
  const sessionID = session.id;

  const events = host.events.subscribe() as unknown as AsyncIterable<WireEvent>;
  const iterator = events[Symbol.asyncIterator]();
  let text = "";
  let stopped = false;

  const consume = (async () => {
    try {
      while (!stopped) {
        const { value, done } = await iterator.next();
        if (done) break;
        if (value?.data?.sessionID !== sessionID) continue;
        if (
          value.type === "session.text.delta" &&
          typeof value.data?.delta === "string"
        ) {
          text += value.data.delta;
          options.onDelta?.(value.data.delta, text);
        } else if (
          value.type === "session.text.ended" &&
          typeof value.data?.text === "string" &&
          !text
        ) {
          // Provider didn't emit deltas — fall back to the final text.
          text = value.data.text;
          options.onDelta?.(text, text);
        }
      }
    } catch {
      // The event stream closed; the final text is read from the session below.
    }
  })();

  try {
    await host.sessions.prompt({ sessionID, text: prompt });
    try {
      await withTimeout(host.sessions.wait({ sessionID }), timeoutMs);
    } catch {
      // Timed out — return whatever streamed so far.
    }
  } finally {
    stopped = true;
    try {
      await iterator.return?.();
    } catch {
      // best-effort
    }
    await Promise.race([consume.catch(() => undefined), sleep(50)]);
  }

  if (!text) {
    try {
      const messages = await host.sessions.context({ sessionID });
      text = assistantText(messages);
    } catch {
      // ignore
    }
  }

  return text.trim();
}

function assistantText(
  messages: Awaited<ReturnType<OpenCodeHost["sessions"]["context"]>>,
): string {
  const parts: string[] = [];
  for (const message of messages) {
    if (message.type === "assistant") {
      for (const part of message.content) {
        if (part.type === "text") parts.push(part.text);
      }
    }
  }
  return parts.join("\n").trim();
}

// ---------------------------------------------------------------------------
// Progress derivation
// ---------------------------------------------------------------------------

/** Minimal structural view of `sessions.context()` messages (SDK-agnostic). */
type WirePart = {
  id?: string;
  type?: string;
  text?: string;
  name?: string;
  state?: { status?: string; input?: unknown };
};
type WireMessage = {
  id?: string;
  type?: string;
  content?: WirePart[];
};

const SUMMARY_KEYS = [
  "url",
  "uri",
  "query",
  "handle",
  "path",
  "filename",
  "pattern",
  "command",
  "text",
  "description",
];

const TOOL_LABELS: Array<[RegExp, string]> = [
  [/(^|_)navigate$/, "Opening the page"],
  [/(^|_)snapshot$/, "Reading the page"],
  [/(^|_)screenshot$/, "Taking a screenshot"],
  [/(^|_)click$/, "Clicking on the page"],
  [/(^|_)fill$/, "Entering text"],
  [/(^|_)type$/, "Typing"],
  [/(^|_)evaluate$|(^|_)eval$/, "Inspecting the page"],
  [/(^|_)scroll$/, "Scrolling the page"],
  [/(^|_)webfetch$|(^|_)fetch$/, "Fetching a URL"],
  [/(^|_)read$/, "Reading a file"],
  [/(^|_)glob$|(^|_)grep$|(^|_)search$/, "Searching"],
  [/(^|_)bash$|(^|_)shell$/, "Running a command"],
  [/(^|_)look$|(^|_)view$/, "Looking at the image"],
];

class ProgressTracker {
  private readonly seen = new Map<string, string>();
  private readonly textSeen = new Set<string>();
  private readonly textByKey = new Map<string, string>();
  private lastLabel: string | undefined;

  constructor(private readonly onProgress?: ProgressHandler) {}

  /** Emit steps discovered in the latest context snapshot. */
  ingest(
    messages: readonly unknown[],
    options: { final?: boolean } = {},
  ): void {
    const fresh: JobProgressStep[] = [];
    const now = Date.now();
    const wire = messages as readonly WireMessage[];

    for (let messageIndex = 0; messageIndex < wire.length; messageIndex++) {
      const message = wire[messageIndex];
      if (
        !message ||
        message.type !== "assistant" ||
        !Array.isArray(message.content)
      ) {
        continue;
      }

      for (let partIndex = 0; partIndex < message.content.length; partIndex++) {
        const part = message.content[partIndex];
        if (!part) continue;
        const key = `${message.id ?? messageIndex}:${part.id ?? partIndex}`;

        if (part.type === "tool" && part.name) {
          const status = part.state?.status ?? "unknown";
          const label = toolLabel(part.name, part.state?.input);
          const signature = `${status}:${label}`;
          if (this.seen.get(key) === signature) continue;
          this.seen.set(key, signature);
          fresh.push({ at: now, label, kind: "tool" });
          continue;
        }

        if (part.type === "text" && typeof part.text === "string") {
          const text = part.text.trim();
          if (!text) continue;
          this.textByKey.set(key, text);

          if (!options.final && !this.textSeen.has(key) && text.length >= 24) {
            this.textSeen.add(key);
            const label = narrate(text);
            if (label) fresh.push({ at: now, label, kind: "text" });
          }
        }
      }
    }

    this.report(fresh);
  }

  /** Concatenated assistant text seen so far (for partial results on timeout). */
  partialText(): string {
    return [...this.textByKey.values()].join("\n").trim();
  }

  /** Emit a batch of steps, dropping immediate duplicates and never throwing. */
  report(steps: JobProgressStep[]): void {
    if (!steps.length) return;

    const fresh: JobProgressStep[] = [];
    for (const step of steps) {
      if (step.label === this.lastLabel) continue;
      this.lastLabel = step.label;
      fresh.push(step);
    }
    if (!fresh.length || !this.onProgress) return;

    try {
      this.onProgress({ steps: fresh, updatedAt: Date.now() });
    } catch {
      // Progress reporting must never break the agent run.
    }
  }
}

function toolLabel(name: string, input: unknown): string {
  const label =
    TOOL_LABELS.find(([pattern]) => pattern.test(name))?.[1] ?? `Using ${name}`;
  const summary = inputSummary(input);
  return summary ? `${label} · ${summary}` : label;
}

/** Pull a short, human-meaningful value out of a tool's input object/JSON. */
function inputSummary(input: unknown): string | undefined {
  if (!input) return undefined;

  // `streaming` tool parts expose a partial JSON string, not an object.
  if (typeof input === "string") {
    const match = /"(?:url|uri|query|handle|path)"\s*:\s*"([^"]{1,160})"/.exec(
      input,
    );
    return match?.[1] ? truncate(match[1], 90) : undefined;
  }

  if (typeof input !== "object" || Array.isArray(input)) return undefined;
  const record = input as Record<string, unknown>;
  for (const key of SUMMARY_KEYS) {
    const value = record[key];
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (trimmed) return truncate(trimmed, 90);
  }
  return undefined;
}

/** Turn assistant prose into a one-line narration step. */
function narrate(text: string): string | undefined {
  const firstLine = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) return undefined;
  if (/^[[{]/.test(firstLine)) return undefined; // raw JSON / arrays are results
  if (/^```/.test(firstLine)) return undefined;
  return truncate(firstLine.replace(/[*_`#>]+/g, ""), MAX_TEXT_STEP);
}

function truncate(value: string, max: number): string {
  const singleLine = value.replace(/\s+/g, " ").trim();
  return singleLine.length > max
    ? `${singleLine.slice(0, max - 1)}…`
    : singleLine;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`OpenCode prompt timed out after ${ms}ms`)),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
