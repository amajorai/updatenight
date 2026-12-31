import { describe, expect, test } from "bun:test";
import {
	aiCheckText,
	draftForm,
	draftProblem,
	formDraft,
	NOT_REVIEWED,
	nextWaiting,
	splitList,
	verdictLabel,
	waitingIds,
} from "./tool-requests";

const DRAFT = {
	categories: ["Testing", "CI"],
	description: "Runs tests in the cloud.",
	homepageUrl: "https://example.test",
	kind: "tool" as const,
	name: "Example",
	pricing: "free" as const,
	tagline: "Cloud tests",
	tags: ["tests"],
};

describe("admin tool request helpers", () => {
	test("the AI column shows the verdict, or that no check ran", () => {
		expect(verdictLabel({ state: "done", verdict: "add" })).toBe("Add");
		expect(verdictLabel({ state: "done", verdict: "not_real" })).toBe(
			"Not a real product"
		);
		expect(verdictLabel({ state: "unavailable", reason: "No model" })).toBe(
			NOT_REVIEWED
		);
		expect(verdictLabel(null)).toBe(NOT_REVIEWED);
	});

	test("the AI box says the reason, or why there is none", () => {
		expect(
			aiCheckText({ state: "done", verdict: "add", reason: "Real tool." })
		).toBe("Real tool.");
		expect(aiCheckText({ state: "unavailable" })).toBe(
			"The AI check could not run. Review this one by hand."
		);
		expect(aiCheckText(null)).toBe(
			"The AI check has not run yet. It starts when a request comes in."
		);
	});

	test("only chosen requests that wait can be marked reviewed", () => {
		const rows = [
			{ _id: "a", status: "pending" },
			{ _id: "b", status: "approved" },
			{ _id: "c", status: "rejected" },
			{ _id: "d", status: "pending" },
		];
		expect(waitingIds(rows, ["a", "b", "c"])).toEqual(["a"]);
		expect(waitingIds(rows, ["b", "c"])).toEqual([]);
	});

	test("lists are trimmed, kept once and capped", () => {
		expect(splitList(" a, b ,, a ,c", 10)).toEqual(["a", "b", "c"]);
		expect(splitList("a,b,c", 2)).toEqual(["a", "b"]);
		expect(splitList("  ", 5)).toEqual([]);
	});

	test("a draft survives the form and back, without empty links", () => {
		const form = draftForm(DRAFT);
		expect(form.categories).toBe("Testing, CI");
		expect(form.repoUrl).toBe("");
		expect(formDraft(form)).toEqual(DRAFT);
		expect(
			formDraft({ ...form, name: "  Example  ", docsUrl: " https://d.test " })
		).toEqual({ ...DRAFT, docsUrl: "https://d.test" });
	});

	test("approving needs a name, a tagline and a web address", () => {
		const form = draftForm(DRAFT);
		expect(draftProblem(form)).toBeNull();
		expect(draftProblem({ ...form, name: " " })).toBe("Add a name.");
		expect(draftProblem({ ...form, tagline: "" })).toBe("Add a tagline.");
		expect(draftProblem({ ...form, homepageUrl: "ftp://example.test" })).toBe(
			"The homepage must be an http or https address."
		);
		expect(draftProblem({ ...form, homepageUrl: "example" })).toBe(
			"The homepage must be an http or https address."
		);
	});

	test("the queue offers the next waiting request, then wraps", () => {
		const rows = [
			{ _id: "a", status: "pending" },
			{ _id: "b", status: "approved" },
			{ _id: "c", status: "pending" },
		];
		expect(nextWaiting(rows)?._id).toBe("a");
		expect(nextWaiting(rows, "a")?._id).toBe("c");
		expect(nextWaiting(rows, "c")?._id).toBe("a");
		expect(nextWaiting(rows, "b")?._id).toBe("a");
		expect(nextWaiting([{ _id: "a", status: "pending" }], "a")).toBeNull();
		expect(nextWaiting([{ _id: "b", status: "rejected" }])).toBeNull();
	});
});
