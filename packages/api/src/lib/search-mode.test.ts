import { beforeEach, describe, expect, it, mock, spyOn } from "bun:test";

const hasEntryVectors = mock(() => Promise.resolve(true));
mock.module("@updatenight/db", () => ({ hasEntryVectors }));

const {
	createFailureLog,
	createVectorCheck,
	describeFailure,
	resetSemanticSearchReady,
	semanticSearchReady,
} = await import("./search-mode.ts");

const CONFIGURED = {
	GOOGLE_GENERATIVE_AI_API_KEY: "test-embedding-key",
	POSTGRES_URL: "postgres://vectors.test/db",
};
const MINUTE = 60_000;

beforeEach(() => {
	hasEntryVectors.mockClear();
	hasEntryVectors.mockImplementation(() => Promise.resolve(true));
	resetSemanticSearchReady();
});

describe("describing a failure for the log", () => {
	it("gives the name, the code and the message", () => {
		const error = Object.assign(new Error("relation does not exist"), {
			code: "42P01",
		});

		expect(describeFailure(error)).toBe(
			"Error (42P01): relation does not exist"
		);
		expect(describeFailure(new TypeError("bad input"))).toBe(
			"TypeError: bad input"
		);
	});

	it("withholds a message that holds the text of the user, whatever the case", () => {
		const error = new Error('Provider refused the input "Secret Project X"');

		expect(describeFailure(error, "  secret project x ")).toBe(
			"Error: message withheld"
		);
		expect(describeFailure(error, "secret project x")).not.toContain("Secret");
	});

	it("withholds a message that repeats only a part of the text of the user", () => {
		const error = Object.assign(new Error('input too long: "secret proj..."'), {
			code: 400,
		});

		expect(describeFailure(error, "Secret Project X launch plan")).toBe(
			"Error (400): message withheld"
		);
		// Short words of the user do not hide a message that tells the cause.
		expect(describeFailure(new Error("connection refused"), "a db in go")).toBe(
			"Error: connection refused"
		);
	});

	it("cuts a long message and copes with what is no error", () => {
		const line = describeFailure(new Error("x".repeat(5000)));

		expect(line.length).toBeLessThan(250);
		expect(describeFailure("a string")).toBe("unknown failure");
		expect(describeFailure(undefined)).toBe("unknown failure");
	});
});

describe("the failure log", () => {
	it("writes a failure of one kind once per minute at most", () => {
		let time = 1_000_000;
		const lines: string[] = [];
		const log = createFailureLog({
			now: () => time,
			write: (line) => lines.push(line),
		});

		expect(log("semantic", new Error("first"))).toBe(true);
		for (let i = 0; i < 50; i++) {
			time += 1000;
			expect(log("semantic", new Error("again"))).toBe(false);
		}
		expect(lines).toEqual(["[search] semantic: Error: first"]);

		time += MINUTE;
		expect(log("semantic", new Error("later"))).toBe(true);
		expect(lines).toHaveLength(2);
	});

	it("keeps the kinds apart", () => {
		const lines: string[] = [];
		const log = createFailureLog({
			now: () => 5,
			write: (line) => lines.push(line),
		});

		expect(log("semantic", new Error("one"))).toBe(true);
		expect(log("text index", new Error("two"))).toBe(true);
		expect(lines).toHaveLength(2);
	});

	it("never writes the text of the user", () => {
		const lines: string[] = [];
		const log = createFailureLog({ write: (line) => lines.push(line) });

		log(
			"semantic",
			new Error("cannot embed: my private query"),
			"my private query"
		);

		expect(lines).toEqual(["[search] semantic: Error: message withheld"]);
	});
});

describe("remembering whether the vector store holds vectors", () => {
	it("asks the store once and then answers from memory", async () => {
		const probe = mock(() => Promise.resolve(true));
		const vectors = createVectorCheck(probe, { now: () => 0 });

		expect(await vectors.check()).toBe(true);
		expect(await vectors.check()).toBe(true);
		expect(probe).toHaveBeenCalledTimes(1);
	});

	it("shares one question between requests that come together", async () => {
		const probe = mock(() => Promise.resolve(true));
		const vectors = createVectorCheck(probe);

		const answers = await Promise.all([
			vectors.check(),
			vectors.check(),
			vectors.check(),
		]);

		expect(answers).toEqual([true, true, true]);
		expect(probe).toHaveBeenCalledTimes(1);
	});

	it("asks an empty store again after a minute, a filled one after ten", async () => {
		let time = 0;
		let filled = false;
		const probe = mock(() => Promise.resolve(filled));
		const vectors = createVectorCheck(probe, { now: () => time });

		expect(await vectors.check()).toBe(false);
		time = MINUTE - 1;
		expect(await vectors.check()).toBe(false);
		expect(probe).toHaveBeenCalledTimes(1);

		filled = true;
		time = MINUTE;
		expect(await vectors.check()).toBe(true);
		expect(probe).toHaveBeenCalledTimes(2);

		filled = false;
		time = MINUTE + 10 * MINUTE - 1;
		expect(await vectors.check()).toBe(true);
		expect(probe).toHaveBeenCalledTimes(2);
		time = MINUTE + 10 * MINUTE;
		expect(await vectors.check()).toBe(false);
		expect(probe).toHaveBeenCalledTimes(3);
	});

	it("counts a failing check as no vectors and reports it", async () => {
		const failure = new Error("connection refused");
		const onFailure = mock((_error: unknown) => undefined);
		const vectors = createVectorCheck(() => Promise.reject(failure), {
			onFailure,
		});

		expect(await vectors.check()).toBe(false);
		expect(onFailure).toHaveBeenCalledWith(failure);
	});

	it("counts a store that does not answer in time as no vectors", async () => {
		let time = 0;
		const onFailure = mock((_error: unknown) => undefined);
		const probe = mock(() => new Promise<boolean>(() => undefined));
		const vectors = createVectorCheck(probe, {
			now: () => time,
			onFailure,
			timeoutMs: 20,
		});

		expect(await vectors.check()).toBe(false);
		expect(onFailure).toHaveBeenCalledTimes(1);
		expect((onFailure.mock.calls[0]?.[0] as Error).message).toBe(
			"vector store check timed out"
		);
		// Remembered for a minute: the hanging store is not asked per request.
		time = MINUTE - 1;
		expect(await vectors.check()).toBe(false);
		expect(probe).toHaveBeenCalledTimes(1);
	});

	it("does not report a store that answers in time", async () => {
		const onFailure = mock((_error: unknown) => undefined);
		const vectors = createVectorCheck(() => Promise.resolve(true), {
			onFailure,
			timeoutMs: 20,
		});

		expect(await vectors.check()).toBe(true);
		await new Promise((resolve) => setTimeout(resolve, 40));
		expect(onFailure).not.toHaveBeenCalled();
	});
});

describe("whether a search can be answered by meaning", () => {
	it("is off without a provider key or a vector store, and asks nothing", async () => {
		expect(await semanticSearchReady({})).toBe(false);
		expect(
			await semanticSearchReady({ POSTGRES_URL: CONFIGURED.POSTGRES_URL })
		).toBe(false);
		expect(
			await semanticSearchReady({
				GOOGLE_GENERATIVE_AI_API_KEY: CONFIGURED.GOOGLE_GENERATIVE_AI_API_KEY,
			})
		).toBe(false);
		expect(
			await semanticSearchReady({ ...CONFIGURED, POSTGRES_URL: "  " })
		).toBe(false);
		expect(hasEntryVectors).not.toHaveBeenCalled();
	});

	it("is on when both are configured and the store holds vectors", async () => {
		expect(await semanticSearchReady(CONFIGURED)).toBe(true);
		expect(hasEntryVectors).toHaveBeenCalledTimes(1);
	});

	it("is off when the store holds no vectors", async () => {
		hasEntryVectors.mockImplementation(() => Promise.resolve(false));

		expect(await semanticSearchReady(CONFIGURED)).toBe(false);
	});

	it("is off when the store cannot be asked", async () => {
		const errorLog = spyOn(console, "error").mockImplementation(
			() => undefined
		);
		hasEntryVectors.mockImplementation(() =>
			Promise.reject(new Error("relation entry_chunks does not exist"))
		);
		const ready = await semanticSearchReady(CONFIGURED);
		errorLog.mockRestore();

		expect(ready).toBe(false);
	});
});
