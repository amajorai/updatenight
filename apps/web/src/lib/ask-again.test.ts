import { describe, expect, it } from "bun:test";
import { askOnce } from "./ask-again";

/** Calls that are answered by hand, in order. */
function byHand() {
	const calls: { fail: () => void; done: () => void }[] = [];
	const load = () =>
		new Promise<void>((done, reject) => {
			calls.push({ done, fail: () => reject(new Error("no answer")) });
		});
	return { calls, load };
}

const tick = () => new Promise((done) => setTimeout(done, 0));

describe("askOnce", () => {
	it("gives everybody who asks at once the same answer", async () => {
		const { calls, load } = byHand();
		const ask = askOnce(load);
		const both = Promise.all([ask.join(), ask.join()]);
		expect(calls).toHaveLength(1);
		calls[0]?.done();
		await both;
		ask.join();
		expect(calls).toHaveLength(2);
	});

	it("asks once more after a change, when an answer is on its way", async () => {
		const { calls, load } = byHand();
		const ask = askOnce(load);
		ask.join();
		let settled = false;
		const after = Promise.all([ask.after(), ask.after()]).then(() => {
			settled = true;
		});
		calls[0]?.done();
		await tick();
		expect(calls).toHaveLength(2);
		expect(settled).toBe(false);
		calls[1]?.done();
		await after;
		expect(calls).toHaveLength(2);
	});

	it("asks again also when the answer on its way fails", async () => {
		const { calls, load } = byHand();
		const ask = askOnce(load);
		const first = ask.join().catch(() => "failed");
		const after = ask.after();
		calls[0]?.fail();
		expect(await first).toBe("failed");
		await tick();
		calls[1]?.done();
		await after;
		expect(calls).toHaveLength(2);
	});

	it("asks at once when nothing is on its way", () => {
		const { calls, load } = byHand();
		askOnce(load).after();
		expect(calls).toHaveLength(1);
	});
});
