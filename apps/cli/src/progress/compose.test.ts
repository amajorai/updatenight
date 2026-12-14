import { describe, expect, test } from "bun:test";
import {
	checkProgressDraft,
	PROGRESS_DRAFT_MAX_LENGTH,
} from "@updatenight/types/progress";
import {
	cleanSubject,
	composeProgressDraft,
	joinNames,
	periodLabel,
} from "./compose.ts";
import type { GitCommit } from "./git.ts";

let clock = 1_000;
const commit = (subject: string): GitCommit => {
	clock -= 1;
	return { hash: `h${clock}`, subject, time: clock };
};

describe("cleanSubject", () => {
	test("drops the conventional prefix, issue numbers and emoji", () => {
		expect(cleanSubject("feat(web): add CSV export (#123)")).toEqual({
			rank: 0,
			text: "Add CSV export",
		});
		expect(cleanSubject(":sparkles: fix login loop #88.")?.text).toBe(
			"Fix login loop",
		);
		expect(cleanSubject("🚀 Ship the dark theme")?.text).toBe(
			"Ship the dark theme",
		);
	});

	test("ranks features before fixes before chores", () => {
		expect(cleanSubject("feat: a b")?.rank).toBe(0);
		expect(cleanSubject("fix: a b")?.rank).toBe(1);
		expect(cleanSubject("Plain subject here")?.rank).toBe(2);
		expect(cleanSubject("chore: bump deps")?.rank).toBe(4);
		expect(cleanSubject("constructor: odd prefix")?.rank).toBe(2);
	});

	test("skips merges, work in progress and subjects the rules refuse", () => {
		expect(cleanSubject("Merge branch 'main' into feature")).toBeNull();
		expect(cleanSubject("Merge pull request #12 from a/b")).toBeNull();
		expect(cleanSubject("wip")).toBeNull();
		expect(cleanSubject("fixup! feat: x")).toBeNull();
		expect(cleanSubject("feat: revolutionary new parser")).toBeNull();
		expect(cleanSubject("misc fixes")).toBeNull();
		expect(cleanSubject("FINALLY FIXED THE BUILD NOW")).toBeNull();
		expect(cleanSubject("#42")).toBeNull();
	});

	test("shortens a very long subject at a word", () => {
		const text = cleanSubject(`feat: ${"word ".repeat(60)}`)?.text ?? "";
		expect(text.length).toBeLessThanOrEqual(120);
		expect(text.endsWith("…")).toBe(true);
	});
});

describe("composeProgressDraft", () => {
	test("names the project, lists features first and adds the totals", () => {
		const body = composeProgressDraft({
			commits: [
				commit("chore: bump deps"),
				commit("fix(api): stop double posts on retry"),
				commit("feat(web): add CSV export"),
				commit("feat(web): add CSV export"),
			],
			days: 1,
			project: "billing",
			usage: { tokens: 2_340_000, tools: ["Claude Code", "Codex"] },
		});
		expect(body).toBe(
			[
				"Shipped in billing today:",
				"- Add CSV export",
				"- Stop double posts on retry",
				"- Bump deps",
				"4 commits, 2.34M tokens with Claude Code and Codex.",
			].join("\n"),
		);
		expect(checkProgressDraft(body)).toEqual([]);
	});

	test("leaves the tokens out when there are none", () => {
		const body = composeProgressDraft({
			commits: [commit("feat: add the invoice PDF")],
			days: 3,
			project: "billing",
			usage: null,
		});
		expect(body).toBe(
			"Shipped in billing in the last 3 days:\n- Add the invoice PDF\n1 commit.",
		);
	});

	test("stays within the length limit and counts what it left out", () => {
		const commits = Array.from({ length: 40 }, (_, index) =>
			commit(`feat: add report number ${index} to the billing dashboard`),
		);
		const body = composeProgressDraft({
			commits,
			days: 1,
			project: "billing",
			usage: { tokens: 10, tools: ["Codex"] },
		});
		expect(body.length).toBeLessThanOrEqual(PROGRESS_DRAFT_MAX_LENGTH);
		expect(body).toMatch(/- \d+ more changes\n40 commits, 10 tokens with Codex\.$/);
		expect(checkProgressDraft(body)).toEqual([]);
	});
});

describe("helpers", () => {
	test("joinNames and periodLabel read as plain English", () => {
		expect(joinNames([])).toBe("");
		expect(joinNames(["A"])).toBe("A");
		expect(joinNames(["A", "B", "C"])).toBe("A, B and C");
		expect(periodLabel(1)).toBe("today");
		expect(periodLabel(7)).toBe("in the last 7 days");
	});
});
