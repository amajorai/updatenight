import { describe, expect, it } from "bun:test";
import { KEEPALIVE_PART, startKeepalive } from "./ai-keepalive.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function recorder() {
	const parts: unknown[] = [];
	return { parts, writer: { write: (part: unknown) => parts.push(part) } };
}

describe("startKeepalive", () => {
	it("sends a transient part while the stream is quiet and stops when told", async () => {
		const { parts, writer } = recorder();
		const stop = startKeepalive(writer, new AbortController().signal, 10);
		await wait(45);
		stop();
		const sent = parts.length;
		expect(sent).toBeGreaterThanOrEqual(2);
		expect(parts[0]).toEqual({
			type: KEEPALIVE_PART,
			data: null,
			transient: true,
		});
		await wait(30);
		expect(parts.length).toBe(sent);
		stop();
	});

	it("stops when the answer is aborted", async () => {
		const { parts, writer } = recorder();
		const controller = new AbortController();
		startKeepalive(writer, controller.signal, 10);
		controller.abort();
		await wait(30);
		expect(parts).toHaveLength(0);
	});

	it("never starts on an aborted answer", async () => {
		const { parts, writer } = recorder();
		startKeepalive(writer, AbortSignal.abort(), 10);
		await wait(30);
		expect(parts).toHaveLength(0);
	});

	it("stops once the stream is closed", async () => {
		let calls = 0;
		const writer = {
			write: () => {
				calls++;
				throw new Error("closed");
			},
		};
		startKeepalive(writer, new AbortController().signal, 10);
		await wait(45);
		expect(calls).toBe(1);
	});
});
