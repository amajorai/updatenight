/**
 * A small server with a job that sends what waits in a file, for
 * stop-server.test.ts, which runs it as a process of its own and stops it
 * with SIGTERM. `node:fs` writes at once, so the files show how far it was.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { serverStop } from "@updatenight/config/server-stop";
import { serve, sleep } from "bun";
import { stopOnSignal } from "./stop-server.ts";

const STEP_MS = 400;
const [, , outbox = "", sent = ""] = process.argv;

export type Outbox = Record<string, "saved" | "sending" | "waiting">;

const read = (): Outbox => JSON.parse(readFileSync(outbox, "utf8"));
const save = (id: string, state: Outbox[string]) =>
	writeFileSync(outbox, JSON.stringify({ ...read(), [id]: state }));

async function sendWaiting(): Promise<void> {
	while (!serverStop.stopping()) {
		const next = Object.entries(read()).find(
			([, state]) => state === "waiting"
		);
		if (!next) {
			return;
		}
		const [id] = next;
		save(id, "sending");
		appendFileSync(sent, `${id}\n`);
		console.log(`sent ${id}`);
		// Between "sent" and "saved": here a kill loses that it was sent.
		await sleep(STEP_MS);
		save(id, "saved");
	}
}

const server = serve({
	fetch: async () => {
		console.log("request");
		await sleep(STEP_MS);
		return new Response("answered");
	},
	port: 0,
});
stopOnSignal(server, { limitMs: 8000, listenMs: 100 });
console.log(`port ${server.port}`);
serverStop.hold("outbox", sendWaiting).then(() => console.log("job ended"));
