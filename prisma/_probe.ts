import { getOpenCodeHost } from "../src/server/opencode/client";

const host: any = await getOpenCodeHost();
const session = await host.sessions.create({
  title: "probe",
  location: { directory: process.cwd() },
});

const iter = host.sessions
  .log({ sessionID: session.id, follow: true })
  [Symbol.asyncIterator]();

await host.sessions.prompt({
  sessionID: session.id,
  text: "Say hello in exactly five words.",
});

let n = 0;
const deadline = Date.now() + 30000;
while (n < 60 && Date.now() < deadline) {
  const { value, done } = await iter.next();
  if (done) break;
  n += 1;
  const v: any = value;
  console.log(
    "EVENT",
    n,
    "type=",
    v?.type ?? v?.event?.type ?? "?",
    JSON.stringify(v).slice(0, 240),
  );
}
process.exit(0);
