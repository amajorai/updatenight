import { describe, expect, test } from "bun:test";
import { parseNamedMerges, planNamedMerges } from "./dedupe-named.ts";
import { type PlanEntry, planEntryCleanup } from "./dedupe-plan.ts";

function entry(slug: string, fields: Partial<PlanEntry> = {}): PlanEntry {
	return {
		_id: `id-${slug}`,
		description: "A real tool that does one thing well.",
		kind: "tool",
		name: "Papra",
		slug,
		status: "published",
		...fields,
	};
}

const REPO = "https://github.com/papra-hq/papra";
const papra = () => [
	entry("papra", { homepageUrl: "https://papra.app/en" }),
	entry("papra-a1", { homepageUrl: "https://papra.app", viewCount: 50 }),
	entry("papra-b2", {
		docsUrl: "https://docs.papra.app",
		homepageUrl: "https://demo.papra.app",
		repoUrl: REPO,
	}),
];

const planOf = (entries: PlanEntry[], merge: string) =>
	planNamedMerges(planEntryCleanup(entries), parseNamedMerges(merge));

describe("parseNamedMerges", () => {
	test("reads what stays and what goes", () => {
		expect(parseNamedMerges("papra=papra-a1+papra-b2, treg=treg-x")).toEqual([
			{ keep: "papra", repeats: ["papra-a1", "papra-b2"] },
			{ keep: "treg", repeats: ["treg-x"] },
		]);
	});

	test("refuses half a group and an entry named twice", () => {
		for (const value of ["", "papra", "papra=", "=a", "a=b=c", "a=b+", "a=B"]) {
			expect(() => parseNamedMerges(value)).toThrow("--merge needs");
		}
		expect(() => parseNamedMerges("a=b,c=b")).toThrow("names an entry twice");
	});
});

describe("planNamedMerges", () => {
	test("keeps the named entry, not the most viewed, and fills its gaps", () => {
		const { ready, refused } = planOf(papra(), "papra=papra-b2+papra-a1");
		expect(refused).toEqual([]);
		expect(ready).toHaveLength(1);
		expect(ready[0]?.keep.slug).toBe("papra");
		expect(ready[0]?.archive.map((one) => one.slug).sort()).toEqual([
			"papra-a1",
			"papra-b2",
		]);
		expect(ready[0]?.fill).toEqual({
			docsUrl: "https://docs.papra.app",
			homepageUrl: "https://papra.app",
			repoUrl: REPO,
		});
	});

	test("leaves every group that is not named", () => {
		const other = { homepageUrl: "https://other.dev", name: "Other" };
		const { ready, refused } = planOf(
			[...papra(), entry("other", other), entry("other-2", other)],
			"other=other-2"
		);
		expect(ready.map((merge) => merge.keep.slug)).toEqual(["other"]);
		expect(ready[0]?.fill).toEqual({});
		expect(refused).toEqual([]);
	});

	test("refuses a group with an entry more or less than named", () => {
		const { ready, refused } = planOf(papra(), "papra=papra-a1");
		expect(ready).toEqual([]);
		expect(refused[0]?.reason).toContain("not exactly this group, found: ");
		expect(refused[0]?.reason).toContain("papra-b2");
		expect(planOf(papra(), "treg=treg-2").refused[0]?.reason).toBe(
			"no double entries with these slugs"
		);
	});

	test("refuses two repositories, components of a repeat and a draft", () => {
		const site = { homepageUrl: "https://papra.app" };
		const twoRepos = [
			entry("papra", { ...site, repoUrl: REPO }),
			entry("papra-a1", { ...site, repoUrl: "https://github.com/x/papra" }),
		];
		const library = { ...site, kind: "component-library" };
		const components = [
			entry("papra", { ...library, componentCount: 5 }),
			entry("papra-a1", { ...library, componentCount: 3 }),
		];
		for (const entries of [twoRepos, components]) {
			const { ready, refused } = planOf(entries, "papra=papra-a1");
			expect(ready).toEqual([]);
			expect(refused[0]?.reason).toContain("two different repositories");
		}
		const draft = planOf(
			[entry("papra", { ...site, status: "draft" }), entry("papra-a1", site)],
			"papra=papra-a1"
		);
		expect(draft.ready).toEqual([]);
		expect(draft.refused[0]?.reason).toBe("papra is not published");
	});
});
