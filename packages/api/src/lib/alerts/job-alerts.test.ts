import { beforeEach, describe, expect, it, mock } from "bun:test";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// The record that lets one run tell a member about a job.

const jobs = memoryModel([]);
const notices = memoryModel([]);

mock.module("@updatenight/db", () => ({
	connectMongo: () => Promise.resolve(),
	Job: jobs,
	JobNotice: {
		...notices,
		// The id is unique, as in the database.
		create: async (doc: { _id: string }) => {
			if (await notices.exists({ _id: doc._id })) {
				throw Object.assign(new Error("E11000 duplicate key"), {
					code: 11_000,
				});
			}
			return await notices.create(doc);
		},
	},
}));

const { claim, giveBack, NOTICE_TRIES } = await import("./job-alerts.ts");

beforeEach(() => {
	jobs.rows.length = 0;
	notices.rows.length = 0;
});

describe("the claim of a job notice", () => {
	it("is given out once", async () => {
		expect(await claim("job", "ada")).toBe(true);
		expect(await claim("job", "ada")).toBe(false);
		expect(await claim("job", "grace")).toBe(true);
	});

	it("goes to one run again after the send failed", async () => {
		await claim("job", "ada");
		expect(await giveBack("job", "ada")).toBe(true);
		expect(
			await Promise.all([claim("job", "ada"), claim("job", "ada")])
		).toEqual([true, false]);
		expect(await claim("job", "ada")).toBe(false);
	});

	it("opens a job again that another run finished meanwhile", async () => {
		jobs.rows.push({ _id: "job", noticesSentAt: new Date() });
		await claim("job", "ada");
		await giveBack("job", "ada");
		expect(jobs.rows).toEqual([{ _id: "job" }]);
	});

	it("is not given back after the last try", async () => {
		await claim("job", "ada");
		for (let tries = 1; tries < NOTICE_TRIES; tries++) {
			expect(await giveBack("job", "ada")).toBe(true);
			expect(await claim("job", "ada")).toBe(true);
		}
		expect(await giveBack("job", "ada")).toBe(false);
		expect(await claim("job", "ada")).toBe(false);
	});
});
