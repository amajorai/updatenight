import { beforeEach, describe, expect, it } from "bun:test";
import {
	callAdmin,
	resetMocks,
	runDiscordImport,
	runGithubImport,
	runJob,
} from "./admin-mutations-route-check.harness.ts";
import {
	responseDocument,
	state,
	stringField,
	type TestDocument,
} from "./admin-mutations-route-check.store.ts";

const HOUR_MS = 60 * 60 * 1000;
const ID_LIVE_JOB = "dddddddddddddddddddddddd";
const ID_DEAD_JOB = "eeeeeeeeeeeeeeeeeeeeeeee";
const ID_DONE_JOB = "ffffffffffffffffffffffff";
const ID_GONE_JOB = "abababababababababababab";

const ago = (ms: number) => new Date(Date.now() - ms);
const link = (name: string) => `https://links.example.test/${name}`;

function rowOf(name: string): TestDocument | undefined {
	return state.rawSources.find((row) => row.url === link(name));
}

async function startImport(kind: string): Promise<string> {
	const response = await callAdmin("admin", `/scrape/${kind}-import`, "POST", {
		count: 5,
	});
	expect(response.status).toBe(200);
	return stringField(await responseDocument(response), "jobId");
}

beforeEach(resetMocks);

describe("admin import jobs", () => {
	it("gives a pasted link whose job is over to the new job and leaves the others", async () => {
		state.jobs.push(
			{ _id: ID_LIVE_JOB, status: "running", aliveAt: ago(60_000) },
			{
				_id: ID_DEAD_JOB,
				status: "running",
				aliveAt: ago(HOUR_MS),
				createdAt: ago(2 * HOUR_MS),
			},
			{ _id: ID_DONE_JOB, status: "done", aliveAt: ago(1000) }
		);
		const row = (name: string, ref: string, fields: TestDocument = {}) => ({
			_id: `row-${name}`,
			kind: "manual",
			processed: false,
			ref,
			url: link(name),
			...fields,
		});
		state.rawSources.push(
			row("live", ID_LIVE_JOB),
			row("dead", ID_DEAD_JOB),
			row("over", ID_DONE_JOB),
			row("gone", ID_GONE_JOB),
			row("done", ID_DONE_JOB, { processed: true }),
			row("chat", "channel-1", { kind: "discord" }),
			row("starred", "channel-2", { kind: "github", processed: true })
		);

		const pasted = await callAdmin("admin", "/scrape/text-paste", "POST", {
			text: ["new", "live", "dead", "over", "gone", "done", "chat", "starred"]
				.map(link)
				.join(" "),
		});

		expect(pasted.status).toBe(200);
		const result = await responseDocument(pasted);
		expect(result).toMatchObject({
			urlCount: 8,
			newCount: 1,
			retryCount: 3,
			doneCount: 2,
			waitingCount: 2,
		});
		const jobId = stringField(result, "jobId");
		for (const name of ["new", "dead", "over", "gone"]) {
			expect(rowOf(name)).toMatchObject({
				kind: "manual",
				processed: false,
				ref: jobId,
			});
		}
		expect(rowOf("live")?.ref).toBe(ID_LIVE_JOB);
		expect(rowOf("done")).toMatchObject({ processed: true, ref: ID_DONE_JOB });
		expect(rowOf("chat")).toMatchObject({ kind: "discord", ref: "channel-1" });
		expect(rowOf("starred")?.ref).toBe("channel-2");
		expect(runJob).toHaveBeenCalledWith(jobId);
	});

	it("gives a link to one of two pastes in the same instant", async () => {
		state.rawSources.push({
			_id: "row-both",
			kind: "manual",
			processed: false,
			ref: ID_GONE_JOB,
			url: link("both"),
		});
		const paste = async () =>
			responseDocument(
				await callAdmin("admin", "/scrape/text-paste", "POST", {
					text: link("both"),
				})
			);

		const results = await Promise.all([paste(), paste()]);

		expect(results.map(({ retryCount }) => retryCount).sort()).toEqual([0, 1]);
		const winner = results.find(({ retryCount }) => retryCount === 1);
		expect(rowOf("both")?.ref).toBe(winner?.jobId);
	});

	it("queues a pasted link without the signs of its sentence", async () => {
		const pasted = await callAdmin("admin", "/scrape/text-paste", "POST", {
			text: `Look at ${link("list")}, ${link("list")} and (${link("end")}).`,
		});

		expect(await responseDocument(pasted)).toMatchObject({
			urlCount: 2,
			newCount: 2,
		});
		expect(state.rawSources.map((row) => row.url)).toEqual([
			link("list"),
			link("end"),
		]);
	});

	it("answers a second start with the running import and starts nothing", async () => {
		const both = await Promise.all([
			startImport("github"),
			startImport("github"),
		]);
		expect(both[0]).toBe(both[1]);
		expect(await startImport("github")).toBe(both[0]);
		expect(runGithubImport).toHaveBeenCalledTimes(1);

		// Another source is not held up.
		expect(await startImport("discord")).not.toBe(both[0]);
		expect(runDiscordImport).toHaveBeenCalledTimes(1);
	});

	it("starts again after the import ended, and when its process stopped", async () => {
		const first = await startImport("github");
		const firstJob = state.jobs.find((job) => job._id === first);
		Object.assign(firstJob ?? {}, { status: "done" });

		const second = await startImport("github");
		expect(second).not.toBe(first);
		const secondJob = state.jobs.find((job) => job._id === second);
		Object.assign(secondJob ?? {}, {
			aliveAt: ago(10 * 60_000),
			status: "running",
		});

		const third = await startImport("github");
		expect(third).not.toBe(second);
		expect(secondJob).toMatchObject({
			errors: ["Stopped without finishing (the process ended)"],
			status: "failed",
		});
		expect(firstJob?.status).toBe("done");
		expect(runGithubImport).toHaveBeenCalledTimes(3);
	});
});
