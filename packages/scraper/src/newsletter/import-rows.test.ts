import { describe, expect, it } from "bun:test";
import {
	countsAfterWrite,
	type ImportOptions,
	importWrites,
	insertOutcome,
	type KnownReader,
	planSubscriberImport,
} from "./import-rows.ts";

const NOW = new Date("2026-12-05T02:00:00.000Z");
const RUN: ImportOptions = {
	dryRun: false,
	mail: "none",
	now: NOW,
	source: "substack",
};

describe("planSubscriberImport", () => {
	it("keeps each normalised address once, with its join date", () => {
		const joined = new Date("2024-03-01T00:00:00.000Z");
		const plan = planSubscriberImport([
			{ email: " Ann@Example.com", disabled: false, createdAt: joined },
			{ email: "ann@example.com", disabled: false },
		]);
		expect(plan.addresses).toEqual([
			{ email: "ann@example.com", disabled: false, createdAt: joined },
		]);
		expect(plan).toMatchObject({ total: 2, repeats: 1, invalid: 0 });
	});

	it("counts rows without a usable address as invalid, left or not", () => {
		const plan = planSubscriberImport([
			{ email: "", disabled: false },
			{ email: "nope", disabled: false },
			{ email: "broken", disabled: true },
		]);
		expect(plan).toMatchObject({ total: 3, invalid: 3, addresses: [] });
	});

	it("lets a left flag on any repeat win", () => {
		const plan = planSubscriberImport([
			{ email: "a@example.com", disabled: false },
			{ email: "A@example.com", disabled: true },
		]);
		expect(plan.addresses).toEqual([
			{ email: "a@example.com", disabled: true },
		]);
	});
});

function known(entries: [string, KnownReader][]) {
	return new Map(entries);
}

describe("importWrites", () => {
	const plan = planSubscriberImport([
		{ email: "new@example.com", disabled: false },
		{ email: "new@example.com", disabled: false },
		{ email: "there@example.com", disabled: false },
		{ email: "left-new@example.com", disabled: true },
		{ email: "left-substack@example.com", disabled: true },
		{ email: "left-site@example.com", disabled: true },
		{ email: "x", disabled: false },
	]);
	const list = known([
		["there@example.com", { id: "r1", source: "site", status: "unsubscribed" }],
		[
			"left-substack@example.com",
			{ id: "r2", source: "substack", status: "active" },
		],
		["left-site@example.com", { id: "r3", source: "site", status: "active" }],
	]);

	it("counts new, already there, unsubscribed and invalid rows", () => {
		const { counts } = importWrites(plan, list, RUN);
		expect(counts).toEqual({
			dryRun: false,
			mail: "none",
			total: 7,
			added: 1,
			existing: 2,
			unsubscribed: 3,
			invalid: 1,
			confirmationsQueued: 0,
		});
	});

	it("adds a new reader confirmed now, and stores a left one as unsubscribed", () => {
		const { inserts, unsubscribeIds } = importWrites(plan, list, RUN);
		expect(inserts).toEqual([
			{
				email: "new@example.com",
				status: "active",
				weekly: true,
				daily: false,
				source: "substack",
				confirmedAt: NOW,
			},
			{
				email: "left-new@example.com",
				status: "unsubscribed",
				weekly: false,
				daily: false,
				source: "substack",
				unsubscribedAt: NOW,
				// Never mailed again, not even by the form's confirmation.
				confirmRefusedAt: NOW,
			},
		]);
		// A reader of an earlier Substack import who left is moved; a reader
		// who joined on this site keeps their own choice.
		expect(unsubscribeIds).toEqual(["r2"]);
	});

	it("never touches a known address that did not leave", () => {
		const { inserts } = importWrites(plan, list, RUN);
		expect(inserts.map((doc) => doc.email)).not.toContain("there@example.com");
	});

	it("queues confirmation emails only when the run asks for them", () => {
		const writes = importWrites(plan, list, { ...RUN, mail: "confirm" });
		expect(writes.inserts[0]).toEqual({
			email: "new@example.com",
			status: "pending",
			weekly: true,
			daily: false,
			source: "substack",
			importConfirmQueuedAt: NOW,
		});
		expect(writes.counts.confirmationsQueued).toBe(1);
		// A left reader is never asked again.
		expect(writes.inserts[1]?.status).toBe("unsubscribed");
	});

	it("keeps the form a waitlist row came from, and never makes it active", () => {
		const waitlist = planSubscriberImport([
			{ email: "w@example.com", disabled: false, sourceDetail: "home-hero" },
		]);
		// The run asks for no email: a waitlist address is pending all the same.
		const { counts, inserts } = importWrites(waitlist, known([]), {
			...RUN,
			source: "waitlist",
		});
		expect(inserts[0]).toEqual({
			email: "w@example.com",
			status: "pending",
			weekly: true,
			daily: false,
			source: "waitlist",
			sourceDetail: "home-hero",
			importConfirmQueuedAt: NOW,
		});
		expect(counts).toMatchObject({ mail: "confirm", confirmationsQueued: 1 });
	});
});

describe("insertOutcome", () => {
	it("counts every row as written when the write did not fail", () => {
		expect([...insertOutcome(null, 3)]).toEqual([0, 1, 2]);
	});

	it("drops the rows of duplicate key errors", () => {
		const error = Object.assign(new Error("bulk"), {
			writeErrors: [
				{ code: 11_000, index: 0 },
				{ code: 11_000, index: 2 },
			],
		});
		expect([...insertOutcome(error, 3)]).toEqual([1]);
	});

	it("reads a single write error that is not in a list", () => {
		const error = Object.assign(new Error("bulk"), {
			writeErrors: { code: 11_000, index: 0 },
		});
		expect([...insertOutcome(error, 1)]).toEqual([]);
	});

	it("throws any other failure again", () => {
		const mixed = Object.assign(new Error("bulk"), {
			writeErrors: [
				{ code: 11_000, index: 0 },
				{ code: 121, index: 1 },
			],
		});
		expect(() => insertOutcome(mixed, 2)).toThrow("bulk");
		const network = new Error("connection closed");
		expect(() => insertOutcome(network, 2)).toThrow("connection closed");
	});
});

describe("countsAfterWrite", () => {
	it("moves a new address another request added meanwhile to already there", () => {
		const plan = planSubscriberImport([
			{ email: "a@example.com", disabled: false },
			{ email: "b@example.com", disabled: false },
			{ email: "c@example.com", disabled: true },
		]);
		const writes = importWrites(plan, known([]), { ...RUN, mail: "confirm" });
		expect(countsAfterWrite(writes, new Set([0, 2]))).toMatchObject({
			added: 1,
			existing: 1,
			unsubscribed: 1,
			confirmationsQueued: 1,
		});
	});
});
