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
