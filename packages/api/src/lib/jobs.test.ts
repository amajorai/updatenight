import { describe, expect, test } from "bun:test";
import {
	cleanStack,
	isJobOpen,
	type JobRow,
	jobFormIssue,
	jobInputSchema,
	jobPatchSchema,
	jobSlug,
	listedUntil,
	publicJob,
	stackKey,
} from "./jobs.ts";

const SLUG_WITH_ID = /^senior-engineer-remote-[0-9a-f]{6}$/;
const BARE_SLUG = /^job-[0-9a-f]{6}$/;

const DESCRIPTION =
	"Build the parts of our product that people touch every day, with a small team that ships weekly.";

const base = {
	title: "Senior engineer",
	role: "engineering",
	remote: "remote",
	description: DESCRIPTION,
	applyUrl: "https://acme.com/jobs/1",
};

describe("stack names", () => {
	test("different spellings of one tool compare equal", () => {
		expect(stackKey("Node.js")).toBe("nodejs");
		expect(stackKey("node")).toBe("nodejs");
		expect(stackKey("NodeJS")).toBe("nodejs");
		expect(stackKey(" React ")).toBe("react");
		expect(stackKey("reactjs")).toBe("react");
		expect(stackKey("Next.js")).toBe("nextjs");
		expect(stackKey("ts")).toBe("typescript");
	});

	test("a post's stack drops repeats and blanks and keeps 12", () => {
		expect(cleanStack(["React", "react.js", " ", "Go", "golang"])).toEqual([
			"React",
			"Go",
		]);
		const many = Array.from({ length: 20 }, (_, i) => `tool${i}`);
		expect(cleanStack(many)).toHaveLength(12);
	});
});

describe("job input", () => {
	test("takes a full post and splits a comma list of tools", () => {
		const parsed = jobInputSchema.parse({ ...base, stack: "React, Node.js" });
		expect(parsed.stack).toEqual(["React", "Node.js"]);
		expect(parsed.type).toBe("full-time");
		expect(parsed.applyEmail).toBe("");
	});

	test("needs a link or an email to apply, and a real one", () => {
		const none = jobInputSchema.safeParse({ ...base, applyUrl: "" });
		expect(none.success).toBe(false);
		if (!none.success) {
			expect(jobFormIssue(none.error)).toEqual({
				error: "Add a link or an email to apply.",
				field: "applyUrl",
			});
		}
		expect(
			jobInputSchema.safeParse({ ...base, applyUrl: "javascript:alert(1)" })
				.success
		).toBe(false);
		expect(
			jobInputSchema.safeParse({
				...base,
				applyUrl: "",
				applyEmail: "jobs@acme.com",
			}).success
		).toBe(true);
		expect(
			jobInputSchema.safeParse({ ...base, applyEmail: "not an email" }).success
		).toBe(false);
	});

	test("refuses a short description and an unknown role, in plain words", () => {
		const short = jobInputSchema.safeParse({ ...base, description: "Short." });
		expect(short.success).toBe(false);
		if (!short.success) {
			expect(jobFormIssue(short.error).field).toBe("description");
		}
		const role = jobInputSchema.safeParse({ ...base, role: "wizard" });
		expect(role.success).toBe(false);
		if (!role.success) {
			expect(jobFormIssue(role.error).error).toBe("Pick a role.");
		}
	});

	test("a change takes any field or a status, and nothing else", () => {
		expect(jobPatchSchema.parse({ status: "closed" })).toEqual({
			status: "closed",
		});
		expect(jobPatchSchema.safeParse({ orgId: "other" }).success).toBe(false);
		expect(jobPatchSchema.safeParse({ status: "deleted" }).success).toBe(false);
	});
});

describe("job shape", () => {
	test("a slug is the title's words and a short id", () => {
		expect(jobSlug("Senior Engineer (Remote)!")).toMatch(SLUG_WITH_ID);
		expect(jobSlug("!!!")).toMatch(BARE_SLUG);
	});

	test("a job lists for 60 days, and is open only while open and in date", () => {
		const now = new Date("2026-12-14T00:00:00Z");
		expect(listedUntil(now).toISOString()).toBe("2027-02-12T00:00:00.000Z");
		const row: JobRow = {
			_id: "j1",
			slug: "senior-engineer-abc123",
			title: "Senior engineer",
			role: "engineering",
			remote: "remote",
			description: DESCRIPTION,
			status: "open",
			orgId: "org-1",
			companyName: "Acme",
			companyDomain: "acme.com",
			expiresAt: listedUntil(now),
			applyUrl: "https://acme.com/jobs/1",
			applyEmail: null,
		};
		expect(isJobOpen(row, now)).toBe(true);
		expect(isJobOpen({ ...row, status: "closed" }, now)).toBe(false);
		expect(isJobOpen(row, new Date("2027-03-01T00:00:00Z"))).toBe(false);
		const shown = publicJob(row, now);
		expect(shown.company).toEqual({ name: "Acme", domain: "acme.com" });
		expect(shown.applyUrl).toBe("https://acme.com/jobs/1");
		expect("applyEmail" in shown).toBe(false);
		expect(shown.type).toBe("full-time");
		expect(shown.open).toBe(true);
	});
});
