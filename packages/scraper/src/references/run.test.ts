import { describe, expect, test } from "bun:test";
import { RawSource } from "@updatenight/db/models/raw-source.model";
import {
	type Doc,
	FakeLimitError,
	FIXED_NOW,
	okPage,
	payloadOf,
} from "../bulk/fake-store.ts";
import { answerWith, fakeReferences, hoursAgo } from "./fake-references.ts";
import { STORED_KINDS } from "./plan.ts";
import {
	countReferences,
	ReferenceImportBusyError,
	ReferenceImportOffError,
	type ReferenceImportOptions,
	type ReferenceTrigger,
	runReferenceImportIfDue,
	startReferenceImport,
} from "./run.ts";

type Fake = ReturnType<typeof fakeReferences>;

/** One whole run; answers its job. */
async function run(
	fake: Fake,
	options: ReferenceImportOptions = {},
	trigger: ReferenceTrigger = "hand"
): Promise<Doc> {
	const { done, jobId } = await startReferenceImport(
		trigger,
		options,
		fake.deps
	);
	await done;
	return fake.jobs.get(jobId);
}

function referenceStats(job: Doc): Doc {
	return (job.stats as { references: Doc }).references;
}

const homepages = ({ Entry }: Fake) =>
	Entry.docs.map((entry) => entry.homepageUrl).sort();

describe("reference import", () => {
	test("an unknown tool linked in a new public post becomes an entry", async () => {
		const fake = fakeReferences();
		const post = fake.publicPost("my new favourite https://acme.dev!");

		const job = await run(fake);

		expect(fake.Entry.docs).toHaveLength(1);
		expect(fake.Entry.docs[0]).toMatchObject({
			homepageUrl: "https://acme.dev",
			source: { kind: "reference", ref: `post:${post}` },
			status: "published",
		});
		expect(job).toMatchObject({
			extractedCount: 1,
			inputSize: 1,
			sourceKind: "reference",
			status: "done",
		});
		expect(referenceStats(job)).toMatchObject({ newLinks: 1, queued: 1 });
		// The page is opened once for the queue and the AI stages together.
		expect(fake.fetched).toEqual(["https://acme.dev"]);
	});

	test("the words of the post and its writer reach neither queue nor model", async () => {
		const fake = fakeReferences();
		fake.publicPost("confidential remark https://acme.dev", {
			authorId: "person-in-post",
		});
		await run(fake);

		const seen = JSON.stringify([fake.RawSource.docs, fake.prompts]);
		expect(seen).toContain("https://acme.dev");
		expect(seen).not.toContain("confidential remark");
		expect(seen).not.toContain("person-in-post");
	});

	test("a post that is not public creates nothing", async () => {
		const fake = fakeReferences();
		fake.publicPost("https://acme.dev", { ownerPublic: false });
		const job = await run(fake, { backfill: true });

		expect(job.status).toBe("done");
		expect(fake.Entry.docs).toHaveLength(0);
		expect(fake.RawSource.docs).toHaveLength(0);
		expect(fake.prompts).toHaveLength(0);
	});

	test("known links are left alone, and a second run does nothing", async () => {
		const fake = fakeReferences();
		fake.Entry.seed({
			homepageUrl: "https://known.dev",
			kind: "tool",
			slug: "known",
			status: "archived",
		});
		fake.RawSource.seed({
			kind: "discord",
			processed: true,
			url: "https://skipped.dev",
		});
		fake.publicPost("https://known.dev https://skipped.dev https://acme.dev");

		expect(referenceStats(await run(fake))).toMatchObject({
			alreadyChecked: 1,
			inDirectory: 1,
			links: 3,
			newLinks: 1,
		});
		expect(homepages(fake)).toEqual(["https://acme.dev", "https://known.dev"]);

		const asked = fake.prompts.length;
		expect(referenceStats(await run(fake))).toMatchObject({ newLinks: 0 });
		expect(fake.prompts).toHaveLength(asked);
		expect(fake.Entry.docs).toHaveLength(2);
	});

	test("a link that an admin already pasted is left alone", async () => {
		const fake = fakeReferences();
		fake.RawSource.seed({
			kind: "manual",
			processed: true,
			url: "https://pasted.dev",
		});
		fake.publicPost("https://pasted.dev");

		expect(referenceStats(await run(fake))).toMatchObject({
			alreadyChecked: 1,
			newLinks: 0,
		});
		expect(fake.prompts).toHaveLength(0);
	});

	test("every kind that the database allows is looked up", () => {
		const kind = RawSource.schema.path("kind") as unknown as {
			enumValues: string[];
		};
		expect([...STORED_KINDS].sort()).toEqual([...kind.enumValues].sort());
	});

	test("a run takes at most three new links of one person", async () => {
		const fake = fakeReferences();
		fake.publicPost(
			"https://a.dev https://b.dev https://c.dev https://d.dev https://e.dev"
		);
		fake.publicPost("https://f.dev", { authorId: "person2" });

		expect(referenceStats(await run(fake))).toMatchObject({
			newLinks: 6,
			taking: 4,
		});
		expect(homepages(fake)).toContain("https://f.dev");
	});

	test("waiting links count in the limit of the next run", async () => {
		const fake = fakeReferences();
		const old = fake.publicPost("https://a.dev", { createdAt: hoursAgo(90) });
		fake.RawSource.seed({
			kind: "reference",
			processed: false,
			rawPayload: { messageIds: [`post:${old}`] },
			sourceDate: hoursAgo(90),
			url: "https://a.dev",
		});
		fake.publicPost("https://b.dev https://c.dev");

		expect(referenceStats(await run(fake, { limit: 2 }))).toMatchObject({
			taking: 1,
			waiting: 1,
		});
		expect(homepages(fake)).toEqual(["https://a.dev", "https://b.dev"]);
	});

	test("only a backfill reads links older than a week, up to its limit", async () => {
		const fake = fakeReferences();
		for (const name of ["a", "b", "c", "d", "e"]) {
			fake.publicPost(`https://${name}.dev`, { createdAt: hoursAgo(24 * 30) });
		}
		expect(referenceStats(await run(fake))).toMatchObject({ links: 0 });
		expect(
			referenceStats(await run(fake, { backfill: true, limit: 4 }, "backfill"))
		).toMatchObject({ links: 5, newLinks: 5, taking: 4 });
		expect(fake.Entry.docs).toHaveLength(4);
	});

	test("a dead or unreadable page costs no AI and is not opened again", async () => {
		const fake = fakeReferences({
			content: (url) => ({
				meta: {},
				state: url === "https://gone.dev" ? "dead" : "unreadable",
				text: "",
				url,
			}),
		});
		fake.publicPost("https://gone.dev https://wall.dev");

		expect(referenceStats(await run(fake))).toMatchObject({
			dead: 1,
			queued: 0,
			unreadable: 1,
		});
		await run(fake);
		expect(fake.fetched).toHaveLength(2);
		expect(fake.prompts).toHaveLength(0);
		expect(fake.Entry.docs).toHaveLength(0);
	});

	test("a page that cannot be read right now is left for the next run", async () => {
		let limited = true;
		const fake = fakeReferences({
			content: (url) =>
				limited
					? { meta: {}, retryLater: true, state: "unreadable", text: "", url }
					: okPage(url),
		});
		fake.publicPost("https://github.com/acme/cli");
		expect(referenceStats(await run(fake))).toMatchObject({ putOff: 1 });
		expect(fake.RawSource.docs).toHaveLength(0);

		limited = false;
		await run(fake);
		expect(fake.Entry.docs).toHaveLength(1);
	});

	test("an article becomes neither an entry nor a news story", async () => {
		const fake = fakeReferences({
			answer: answerWith({ "https://blog.dev/launch": { type: "news" } }),
		});
		fake.publicPost("https://blog.dev/launch");

		expect((await run(fake)).stats).toMatchObject({ articles: 1 });
		expect(fake.Entry.docs).toHaveLength(0);
		expect(fake.News.docs).toHaveLength(0);
		expect(fake.RawSource.docs[0]).toMatchObject({ processed: true });
	});

	test("a waiting link leaves the queue when its post is no longer public", async () => {
		let limited = true;
		const answer = answerWith();
		const fake = fakeReferences({
			answer: (prompt) => {
				if (limited) {
					throw new FakeLimitError();
				}
				return answer(prompt);
			},
		});
		const post = fake.publicPost("https://acme.dev");
		await run(fake);
		expect(payloadOf(fake.RawSource.docs[0]).messageIds).toEqual([
			`post:${post}`,
		]);

		limited = false;
		Object.assign(fake.posts.byId(post) as Doc, { ownerPublic: false });
		expect(referenceStats(await run(fake))).toMatchObject({ withdrawn: 1 });
		expect(fake.RawSource.docs).toHaveLength(0);
		expect(fake.Entry.docs).toHaveLength(0);
	});

	test("an AI limit ends the run with the time it lifts, and the next goes on", async () => {
		const retryAt = new Date("2026-12-01T00:00:00.000Z");
		let limited = true;
		const answer = answerWith();
		const fake = fakeReferences({
			answer: (prompt) => {
				if (limited) {
					throw new FakeLimitError(retryAt);
				}
				return answer(prompt);
			},
		});
		fake.publicPost("https://acme.dev");
		const failed = await run(fake);
		expect(failed).toMatchObject({ retryAt, status: "failed" });

		limited = false;
		expect((await run(fake)).status).toBe("done");
		expect(homepages(fake)).toEqual(["https://acme.dev"]);
	});
});

/** Lets a started run end, so it does not block the next test. */
async function runsToEnd(fake: Fake): Promise<void> {
	while (fake.jobs.all().some((job) => job.status === "running")) {
		await new Promise((resolve) => setTimeout(resolve, 0));
	}
}

describe("starting a reference import", () => {
	test("a dry run counts while the switch is off and changes nothing", async () => {
		const fake = fakeReferences({ settings: { enabled: false } });
		fake.publicPost("https://a.dev https://b.dev", {
			createdAt: hoursAgo(24 * 30),
		});

		expect(
			await countReferences({ backfill: true, limit: 1 }, fake.deps)
		).toEqual({
			alreadyChecked: 0,
			inDirectory: 0,
			links: 2,
			newLinks: 2,
			posts: 1,
			projects: 0,
			taking: 1,
			waiting: 0,
		});
		expect(fake.jobs.all()).toHaveLength(0);
		expect(fake.RawSource.docs).toHaveLength(0);
		expect(fake.fetched).toHaveLength(0);
		expect(fake.prompts).toHaveLength(0);
	});

	test("a run is refused while the switch is off", async () => {
		const fake = fakeReferences({ settings: { enabled: false } });
		await expect(
			startReferenceImport("hand", {}, fake.deps)
		).rejects.toBeInstanceOf(ReferenceImportOffError);
		expect(fake.jobs.all()).toHaveLength(0);
	});

	test("two starts at the same moment make one run", async () => {
		const fake = fakeReferences();
		const first = startReferenceImport("hand", {}, fake.deps);
		await expect(
			startReferenceImport("hand", {}, fake.deps)
		).rejects.toBeInstanceOf(ReferenceImportBusyError);
		await (await first).done;
		expect(fake.jobs.all()).toHaveLength(1);
	});

	test("a run of another server blocks, a dead one is closed", async () => {
		const fake = fakeReferences();
		const running = { sourceKind: "reference", status: "running" };
		fake.jobs.seed("dead", { ...running, createdAt: hoursAgo(4) });
		fake.jobs.seed("live", { ...running, createdAt: hoursAgo(1) });

		await expect(
			startReferenceImport("hand", {}, fake.deps)
		).rejects.toMatchObject({ jobId: "live" });
		expect(fake.jobs.get("dead").status).toBe("failed");
		fake.jobs.docs.delete("live");
		expect((await run(fake)).status).toBe("done");
	});

	test("a run that a restart cut off blocks for minutes, not hours", async () => {
		const fake = fakeReferences();
		const running = { sourceKind: "reference", status: "running" };
		const silent = new Date(FIXED_NOW.getTime() - 6 * 60 * 1000);
		fake.jobs.seed("cut-off", {
			...running,
			aliveAt: silent,
			createdAt: hoursAgo(1),
		});
		const job = await run(fake);
		expect(job).toMatchObject({ claim: "reference", status: "done" });
		expect(fake.jobs.get("cut-off").status).toBe("failed");
	});

	test("a long run that still works is not closed", async () => {
		const fake = fakeReferences();
		fake.jobs.seed("long", {
			aliveAt: FIXED_NOW,
			createdAt: hoursAgo(4),
			sourceKind: "reference",
			status: "running",
		});
		await expect(
			startReferenceImport("hand", {}, fake.deps)
		).rejects.toMatchObject({ jobId: "long" });
		expect(fake.jobs.get("long").status).toBe("running");
	});

	test("the scheduler starts a run only when the interval has passed", async () => {
		const fake = fakeReferences();
		const { settings } = fake.deps;
		const last = {
			sourceKind: "reference",
			stats: { trigger: "schedule" },
			status: "done",
		};
		fake.jobs.seed("last", { ...last, createdAt: hoursAgo(3) });
		expect(await runReferenceImportIfDue(settings, fake.deps)).toBe(false);
		fake.jobs.seed("last", { ...last, createdAt: hoursAgo(5) });
		expect(await runReferenceImportIfDue(settings, fake.deps)).toBe(true);
		expect(fake.jobs.all()).toHaveLength(2);
		await runsToEnd(fake);
	});

	test("a scheduled run that broke off is tried again before the interval", async () => {
		const silent = new Date(FIXED_NOW.getTime() - 6 * 60 * 1000);
		for (const end of [
			{ status: "failed" },
			{ aliveAt: silent, status: "running" },
		]) {
			const fake = fakeReferences();
			const { settings } = fake.deps;
			const last = {
				...end,
				sourceKind: "reference",
				stats: { trigger: "schedule" },
			};
			fake.jobs.seed("last", { ...last, createdAt: hoursAgo(0.5) });
			expect(await runReferenceImportIfDue(settings, fake.deps)).toBe(false);
			fake.jobs.seed("last", { ...last, createdAt: hoursAgo(2) });
			expect(await runReferenceImportIfDue(settings, fake.deps)).toBe(true);
			await runsToEnd(fake);
		}
	});
});
