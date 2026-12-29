import { describe, expect, test } from "bun:test";
import type { PublicJob } from "@updatenight/types/jobs";
import {
	draftOf,
	draftProblem,
	EMPTY_JOB_DRAFT,
	isDraftField,
	type JobDraft,
} from "./job-draft";

const GOOD: JobDraft = {
	...EMPTY_JOB_DRAFT,
	applyEmail: "jobs@acme.test",
	description: "Build the editor with us. ".repeat(5),
	remote: "remote",
	role: "engineering",
	title: "Editor engineer",
};

const problemField = (change: Partial<JobDraft>) =>
	draftProblem({ ...GOOD, ...change })?.field ?? null;

describe("the job form", () => {
	test("a whole draft has no problem", () => {
		expect(draftProblem(GOOD)).toBeNull();
	});

	test("an empty form asks for the title first", () => {
		expect(draftProblem(EMPTY_JOB_DRAFT)?.field).toBe("title");
	});

	test("names the field to fix", () => {
		expect(problemField({ title: " ab " })).toBe("title");
		expect(problemField({ role: "" })).toBe("role");
		expect(problemField({ remote: "" })).toBe("remote");
		expect(problemField({ description: "Too short." })).toBe("description");
		expect(problemField({ applyUrl: "acme.test/jobs" })).toBe("applyUrl");
		expect(problemField({ applyUrl: "javascript:alert(1)" })).toBe("applyUrl");
		expect(problemField({ applyEmail: "not an address" })).toBe("applyEmail");
		expect(problemField({ applyEmail: "" })).toBe("applyUrl");
	});

	test("takes 12 tools and says so past that", () => {
		const tools = (count: number) =>
			Array.from({ length: count }, (_, i) => `tool${i}`).join(", ");
		expect(problemField({ stack: `${tools(12)}, , TOOL1` })).toBeNull();
		expect(problemField({ stack: tools(13) })).toBe("stack");
	});

	test("a posted job fills the form and comes back unchanged", () => {
		const job: PublicJob = {
			applyUrl: "https://acme.test/apply",
			company: { domain: "acme.test", name: "Acme" },
			createdAt: "2026-12-01T00:00:00.000Z",
			description: GOOD.description,
			expiresAt: "2027-01-30T00:00:00.000Z",
			id: "1",
			location: "Berlin",
			open: true,
			remote: "hybrid",
			role: "design",
			salary: "",
			slug: "designer-1",
			stack: ["Figma", "React"],
			title: "Designer",
			type: "contract",
		};
		const draft = draftOf(job);
		expect(draft.stack).toBe("Figma, React");
		expect(draft.applyEmail).toBe("");
		expect(draftProblem(draft)).toBeNull();
	});

	test("knows its own fields", () => {
		expect(isDraftField("applyUrl")).toBe(true);
		expect(isDraftField("status")).toBe(false);
		expect(isDraftField(null)).toBe(false);
	});
});
