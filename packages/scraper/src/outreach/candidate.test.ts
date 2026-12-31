import { describe, expect, it } from "bun:test";
import { PublicFetchError } from "../component-libraries-fetch.ts";
import { pickCandidate } from "./candidate.ts";
import type { OutreachDirectory } from "./directory.ts";
import { FIXED_NOW, newTarget, sendDeps } from "./memory-fixtures.ts";
import { checkMx } from "./mx.ts";
import type { SendDeps } from "./run-send.ts";

const CATEGORY = "https://updatenight.example/libraries/developer-tools";
const OLD_READING = new Date(FIXED_NOW.getTime() - 30 * 24 * 60 * 60 * 1000);

const directory = {
	isListed: () => Promise.resolve(false),
} as unknown as OutreachDirectory;

function http(status: number): Error {
	return new PublicFetchError(
		`Component page returned HTTP ${status}`,
		"http",
		status
	);
}

/** Picks from two queued projects while every page read fails like this. */
async function pickWhile(
	overrides: Partial<SendDeps>,
	options: { categoryUrl?: string | null; readAt?: Date } = {}
) {
	const { deps, memory } = sendDeps(
		{},
		{
			directory,
			mx: () => Promise.resolve([{ exchange: "mx.example", priority: 1 }]),
			...overrides,
		}
	);
	for (const email of ["hello@one.dev", "hello@two.dev"]) {
		await memory.store.insertTarget({
			...newTarget(email, "P2", options.readAt),
			categoryUrl: options.categoryUrl ?? null,
		});
	}
	const candidate = await pickCandidate(deps, {
		allows: () => true,
		followUpBefore: FIXED_NOW,
		now: FIXED_NOW,
		state: await memory.store.getState(),
	});
	return {
		candidate,
		emails: memory.targets.map((target) => target.email),
		statuses: memory.targets.map((target) => target.status),
	};
}

const reading = (error: Error): Partial<SendDeps> => ({
	pages: { read: () => Promise.reject(error) },
});
const KEPT = {
	candidate: null,
	emails: ["hello@one.dev", "hello@two.dev"],
	statuses: ["queued", "queued"],
};

describe("an outage while outreach picks the next email", () => {
	it("keeps the queue while our own site does not answer", async () => {
		for (const error of [http(502), new Error("socket hang up")]) {
			expect(
				await pickWhile(reading(error), { categoryUrl: CATEGORY })
			).toEqual(KEPT);
		}
	});

	it("still rejects when our page is gone", async () => {
		const { statuses } = await pickWhile(reading(http(404)), {
			categoryUrl: CATEGORY,
		});
		expect(statuses).toEqual(["rejected", "rejected"]);
	});

	it("keeps a project whose mail domain can not be looked up now", async () => {
		const failing = (code: string) => () =>
			Promise.reject(Object.assign(new Error(code), { code }));
		expect(await pickWhile({ mx: failing("ESERVFAIL") })).toEqual(KEPT);
		expect(await checkMx("one.dev", failing("ENOTFOUND"))).toBe("no-mx");
	});

	it("keeps a project whose own page is down, not one that took it away", async () => {
		const reset = Object.assign(new Error("reset"), { code: "ECONNRESET" });
		for (const error of [http(503), http(429), reset]) {
			expect(await pickWhile(reading(error), { readAt: OLD_READING })).toEqual(
				KEPT
			);
		}
		const gone = await pickWhile(reading(http(404)), { readAt: OLD_READING });
		expect(gone.statuses).toEqual(["rejected", "rejected"]);
	});
});
