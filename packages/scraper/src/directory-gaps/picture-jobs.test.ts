import { expect, spyOn, test } from "bun:test";
import {
	MAX_PICTURE_JOB,
	PictureJobBusyError,
	type PictureJobOptions,
	type PictureJobResult,
	runPictureCommand,
	runPictureJob,
} from "./picture-jobs.ts";

function recorder(result: PictureJobResult = {}) {
	const calls: [string, PictureJobOptions][] = [];
	const start = (job: string, options: PictureJobOptions) => {
		calls.push([job, options]);
		return Promise.resolve(result);
	};
	return { calls, start };
}

test("a call takes at most its maximum, an undo as many as asked", async () => {
	const { calls, start } = recorder();
	await runPictureJob("cover", { limit: 5000 }, start);
	await runPictureJob("cover", { limit: 5000, undo: true }, start);
	await runPictureJob("preview", { limit: 3 }, start);

	expect(calls.map(([, options]) => options.limit)).toEqual([
		MAX_PICTURE_JOB,
		5000,
		3,
	]);
});

test("one run at a time, while a dry run may always count", async () => {
	const { start } = recorder();
	let finish = () => undefined as unknown;
	const first = runPictureJob(
		"cover",
		{},
		() =>
			new Promise((resolve) => {
				finish = () => resolve({});
			})
	);

	await expect(runPictureJob("preview", {}, start)).rejects.toBeInstanceOf(
		PictureJobBusyError
	);
	expect(await runPictureJob("cover", { dryRun: true }, start)).toEqual({});
	finish();
	await first;
	expect(await runPictureJob("preview", {}, start)).toEqual({});
});

test("a run that failed does not block the next one", async () => {
	const { start } = recorder();
	await expect(
		runPictureJob("cover", {}, () => Promise.reject(new Error("no database")))
	).rejects.toThrow("no database");

	expect(await runPictureJob("cover", {}, start)).toEqual({});
});

test("a command only counts without write, and its code tells how it ended", async () => {
	const log = spyOn(console, "log").mockImplementation(() => undefined);
	try {
		const { calls, start } = recorder();
		expect(await runPictureCommand("replace-cards", {}, start)).toBe(0);
		await runPictureCommand("capture-previews", { write: true }, start);
		expect(calls).toEqual([
			["cover", { dryRun: true }],
			["preview", { dryRun: false }],
		]);

		const failing = recorder({ errors: 2 }).start;
		const stopped = recorder({ errors: 0, stopped: true }).start;
		expect(await runPictureCommand("replace-cards", {}, failing)).toBe(1);
		expect(await runPictureCommand("replace-cards", {}, stopped)).toBe(2);
	} finally {
		log.mockRestore();
	}
});
