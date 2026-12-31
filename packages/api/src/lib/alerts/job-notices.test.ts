import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { MatchCandidate } from "../job-match.ts";
import type { JobMail } from "./job-mail.ts";
import {
	type JobNoticeDeps,
	NEW_JOB_MS,
	type NewJob,
	noticeNewJobs,
} from "./job-notices.ts";
import type { AlertMessage, SendOutcome } from "./messages.ts";

const NOW = new Date("2026-12-30T10:00:00.000Z");
const JOB: NewJob = {
	_id: "64b7f0c2a1b2c3d4e5f60718",
	companyDomain: "acme.example",
	companyName: "Acme",
	createdBy: "poster",
	description: "Run the systems.",
	expiresAt: new Date("2027-02-28T10:00:00.000Z"),
	orgId: "org-1",
	remote: "remote",
	role: "engineering",
	slug: "platform-engineer-a1b2c3",
	stack: ["Go", "Postgres"],
	status: "open",
	title: "Platform engineer",
};

const skilled = (...skills: string[]): MatchCandidate => ({
	location: "",
	projects: [],
	skills,
	stack: [],
});

let claims: Set<string>;
let told: { message: AlertMessage; userId: string }[];
let mailed: JobMail[];
let finished: string[];

beforeEach(() => {
	claims = new Set();
	told = [];
	mailed = [];
	finished = [];
});

function setup(overrides: Partial<JobNoticeDeps> = {}) {
	const people: Record<string, MatchCandidate> = {
		ada: skilled("Go"),
		grace: skilled("Figma"),
		poster: skilled("Go"),
	};
	const deps: JobNoticeDeps = {
		candidate: (userId) => Promise.resolve(people[userId] ?? null),
		channelsOn: () => true,
		claim: (jobId, userId) => {
			const key = `${jobId}:${userId}`;
			const first = !claims.has(key);
			claims.add(key);
			return Promise.resolve(first);
		},
		deliver: (userId, message) => {
			told.push({ message, userId });
			return Promise.resolve("sent");
		},
		finish: (jobs) => {
			finished.push(...jobs.map((job) => String(job._id)));
			return Promise.resolve();
		},
		giveBack: mock<JobNoticeDeps["giveBack"]>((jobId, userId) => {
			claims.delete(`${jobId}:${userId}`);
			return Promise.resolve(true);
		}),
		logFailure: mock(() => undefined),
		mail: (input) => {
			mailed.push(input);
			return Promise.resolve("sent");
		},
		mailsOn: () => false,
		newJobs: mock(() => Promise.resolve([JOB])),
		openToWork: () => Promise.resolve(Object.keys(people)),
		reachable: () => Promise.resolve(["ada", "grace", "poster", "other"]),
		teams: () => Promise.resolve([]),
		...overrides,
	};
	return deps;
}

describe("the notices about a new job", () => {
	it("go to members it fits, never to the one who posted it", async () => {
		const deps = setup();
		await noticeNewJobs(deps, NOW);
		expect(told.map((one) => one.userId)).toEqual(["ada"]);
		expect(told[0]?.message).toEqual({
			body: "Platform engineer at Acme. Your skills include Go",
			path: "/jobs/platform-engineer-a1b2c3",
			tag: "job-platform-engineer-a1b2c3",
			title: "A new job fits you",
			type: "job",
		});
		expect(mailed).toEqual([]);
		expect(finished).toEqual([String(JOB._id)]);
		expect(deps.newJobs).toHaveBeenCalledWith(
			new Date(NOW.getTime() - NEW_JOB_MS),
			NOW
		);
	});

	it("never go to anybody in the team that posted it, by any way", async () => {
		await noticeNewJobs(
			setup({
				mailsOn: () => true,
				teams: async (userId) => (userId === "ada" ? ["org-0", "org-1"] : []),
			}),
			NOW
		);
		expect(told).toEqual([]);
		expect(mailed).toEqual([]);
		expect([...claims]).toEqual([]);
		expect(finished).toEqual([String(JOB._id)]);
	});

	it("wait for the next run when a member's teams could not be read", async () => {
		const deps = setup({
			teams: () => Promise.reject(new Error("read failed")),
		});
		await noticeNewJobs(deps, NOW);
		expect(told).toEqual([]);
		expect(finished).toEqual([]);
	});

	it("never come twice, also with two runs at once", async () => {
		const deps = setup();
		await Promise.all([noticeNewJobs(deps, NOW), noticeNewJobs(deps, NOW)]);
		await noticeNewJobs(deps, NOW);
		expect(told).toHaveLength(1);
	});

	it("stop between two members when the server stops, the rest is told later", async () => {
		const names = Array.from({ length: 30 }, (_, i) => `m${i}`);
		const deps = setup({
			candidate: () => Promise.resolve(skilled("Go")),
			openToWork: () => Promise.resolve(names),
			reachable: () => Promise.resolve(names),
		});
		await noticeNewJobs({ ...deps, stopping: () => told.length > 0 }, NOW);
		expect(told.length).toBeGreaterThan(0);
		expect(told.length).toBeLessThan(names.length);
		expect(finished).toEqual([]);
		await noticeNewJobs(deps, NOW);
		expect(told.map(({ userId }) => userId).toSorted()).toEqual(
			names.toSorted()
		);
		expect(finished).toEqual([String(JOB._id)]);
	});

	it("go out in the next run when the send failed", async () => {
		const outcomes: SendOutcome[] = ["failed", "sent"];
		const asked: string[] = [];
		const deps = setup({
			deliver: (userId) => {
				asked.push(userId);
				return Promise.resolve(outcomes.shift() ?? "sent");
			},
		});
		await noticeNewJobs(deps, NOW);
		expect(finished).toEqual([]);

		await noticeNewJobs(deps, NOW);
		expect(asked).toEqual(["ada", "ada"]);
		expect(finished).toEqual([String(JOB._id)]);

		await noticeNewJobs(deps, NOW);
		expect(asked).toHaveLength(2);
	});

	it("are not sent again when one way got through or none is wanted", async () => {
		for (const [alert, mail] of [
			["failed", "sent"],
			["sent", "failed"],
			["skipped", "skipped"],
		] satisfies [SendOutcome, SendOutcome][]) {
			claims.clear();
			finished = [];
			const deps = setup({
				deliver: async () => alert,
				mail: async () => mail,
				mailsOn: () => true,
			});
			await noticeNewJobs(deps, NOW);
			expect(deps.giveBack).not.toHaveBeenCalled();
			expect(finished).toHaveLength(1);
		}
	});

	it("are given up after the last try, so the job does not stay open", async () => {
		const deps = setup({
			deliver: async () => "failed",
			giveBack: async () => false,
		});
		await noticeNewJobs(deps, NOW);
		expect(finished).toHaveLength(1);
	});

	it("claim nobody an alert cannot reach, so nothing is lost for them", async () => {
		await noticeNewJobs(setup({ reachable: async () => ["grace"] }), NOW);
		expect(told).toEqual([]);
		expect([...claims]).toEqual([]);
	});

	it("are mailed only with the switch for it, also as the only way", async () => {
		await noticeNewJobs(
			setup({
				channelsOn: () => false,
				mailsOn: () => true,
				reachable: async () => [],
			}),
			NOW
		);
		expect(told).toEqual([]);
		expect(mailed).toEqual([
			{
				companyName: "Acme",
				jobId: String(JOB._id),
				ownerId: "ada",
				reasons: ["Your skills include Go", "Fully remote"],
				slug: JOB.slug,
				title: JOB.title,
			},
		]);
	});

	it("leave the jobs alone while nothing can be sent", async () => {
		const deps = setup({ channelsOn: () => false });
		await noticeNewJobs(deps, NOW);
		expect(deps.newJobs).not.toHaveBeenCalled();
		expect(finished).toEqual([]);
	});

	it("skip a member who is not open to work any more", async () => {
		await noticeNewJobs(setup({ candidate: async () => null }), NOW);
		expect(told).toEqual([]);
		expect(finished).toHaveLength(1);
	});

	it("go on after a failure and leave the job for the next run", async () => {
		const candidate = mock<JobNoticeDeps["candidate"]>((userId) =>
			userId === "grace"
				? Promise.reject(new Error("read failed"))
				: Promise.resolve(skilled("Go"))
		);
		const deps = setup({ candidate });
		await noticeNewJobs(deps, NOW);
		expect(told.map((one) => one.userId)).toEqual(["ada"]);
		expect(deps.logFailure).toHaveBeenCalledTimes(1);
		expect(finished).toEqual([]);

		candidate.mockImplementation(() => Promise.resolve(skilled("Go")));
		await noticeNewJobs(deps, NOW);
		expect(told.map((one) => one.userId)).toEqual(["ada", "grace"]);
		expect(finished).toHaveLength(1);
	});
});
