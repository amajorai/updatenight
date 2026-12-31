import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServerStop } from "@updatenight/config/server-stop";
import { sleep, spawn } from "bun";
import type { Outbox } from "./stop-server.fixture.ts";
import { stopServer, stopTimes } from "./stop-server.ts";

const TIMES = { limitMs: 300, listenMs: 10 };
const FIXTURE = join(import.meta.dir, "stop-server.fixture.ts");
const PORT_RE = /port (\d+)/;

const idle = () => ({
	pendingRequests: 0,
	stop: mock(() => Promise.resolve()),
});

describe("the time a stop may take", () => {
	it("fits the 10 seconds of Docker unless the server says more", () => {
		expect(stopTimes({})).toEqual({ limitMs: 8000, listenMs: 3000 });
		expect(stopTimes({ SERVER_STOP_MS: "70000" }).limitMs).toBe(70_000);
		expect(stopTimes({ SERVER_STOP_MS: "2000" }).listenMs).toBe(1000);
		for (const wrong of ["", "soon", "-1", "0"]) {
			expect(stopTimes({ SERVER_STOP_MS: wrong }).limitMs).toBe(8000);
		}
	});
});

describe("stopping the server", () => {
	it("waits for the job step in hand and ends well", async () => {
		const stop = createServerStop();
		const server = idle();
		let saved = false;
		stop.hold("mail", async () => {
			await sleep(80);
			saved = true;
		});
		expect(await stopServer(server, TIMES, stop)).toBe(0);
		expect(saved).toBe(true);
		expect(server.stop).toHaveBeenCalledTimes(1);
	});

	it("waits for a request that runs, but not for ever", async () => {
		const server = { ...idle(), pendingRequests: 1 };
		setTimeout(() => {
			server.pendingRequests = 0;
		}, 80);
		const start = Date.now();
		expect(await stopServer(server, TIMES, createServerStop())).toBe(0);
		expect(Date.now() - start).toBeGreaterThanOrEqual(75);
		const stuck = { ...idle(), pendingRequests: 1 };
		expect(await stopServer(stuck, TIMES, createServerStop())).toBe(0);
	});

	it("says so when a job step takes too long", async () => {
		const stop = createServerStop();
		stop.hold("mail", () => new Promise(() => undefined));
		expect(await stopServer(idle(), TIMES, stop)).toBe(1);
	});
});

// Windows has no SIGTERM: the process would just be gone.
const onWindows = process.platform === "win32";

describe.skipIf(onWindows)("a server that gets SIGTERM", () => {
	let folder = "";

	beforeEach(() => {
		folder = mkdtempSync(join(tmpdir(), "stop-server-"));
	});
	afterEach(() => {
		rmSync(folder, { force: true, recursive: true });
	});

	function start() {
		const child = spawn(
			["bun", FIXTURE, join(folder, "outbox.json"), join(folder, "sent.txt")],
			{ stderr: "inherit", stdout: "pipe" }
		);
		const reader = child.stdout.getReader();
		const decoder = new TextDecoder();
		let output = "";
		/** Reads on until the process said this. */
		const said = async (text: string): Promise<string> => {
			while (!output.includes(text)) {
				const { done, value } = await reader.read();
				if (done) {
					throw new Error(`It ended without "${text}": ${output}`);
				}
				output += decoder.decode(value, { stream: true });
			}
			return output;
		};
		return { child, said };
	}

	const outbox = (): Outbox =>
		JSON.parse(readFileSync(join(folder, "outbox.json"), "utf8"));

	it("finishes the step and the request, and the next one sends the rest once", async () => {
		const waiting: Outbox = { a: "waiting", b: "waiting", c: "waiting" };
		writeFileSync(join(folder, "outbox.json"), JSON.stringify(waiting));

		const old = start();
		const port = PORT_RE.exec(await old.said("sent a"))?.[1];
		const answer = fetch(`http://127.0.0.1:${port}/`).then((r) => r.text());
		await old.said("request");
		// "a" is sent and not saved yet: a forced stop would lose that.
		expect(outbox().a).toBe("sending");
		old.child.kill("SIGTERM");
		expect(await answer).toBe("answered");
		expect(await old.child.exited).toBe(0);
		expect(outbox()).toEqual({ a: "saved", b: "waiting", c: "waiting" });

		const next = start();
		await next.said("job ended");
		next.child.kill("SIGTERM");
		expect(await next.child.exited).toBe(0);
		expect(outbox()).toEqual({ a: "saved", b: "saved", c: "saved" });
		expect(readFileSync(join(folder, "sent.txt"), "utf8")).toBe("a\nb\nc\n");
	}, 20_000);
});
