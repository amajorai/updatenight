import { describe, expect, it } from "bun:test";
import type { PipelineDeps } from "./deps.ts";
import {
	buildRelatedIndex,
	COMMON_IN_STORIES,
	githubRepoKey,
	isDistinctiveName,
	lowerCaseWordCounts,
	MAX_RELATED,
	type RelatedEntry,
	relatedEntriesOf,
	relatedMatchesOf,
	runNewsRelated,
} from "./news-related.ts";

let nextId = 0;
function entry(
	name: string,
	homepageUrl: string,
	extra: Partial<RelatedEntry> = {}
): RelatedEntry {
	nextId++;
	return {
		_id: `e${String(nextId).padStart(4, "0")}`,
		name,
		slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
		homepageUrl,
		...extra,
	};
}

function story(
	title: string,
	summary = "",
	sourceUrl = "https://example.org/a"
) {
	return { title, summary, sourceUrl };
}

function namesOf(entries: RelatedEntry[], ids: string[]): string[] {
	return ids.map((id) => entries.find((e) => e._id === id)?.name ?? id);
}

function linked(
	entries: RelatedEntry[],
	title: string,
	summary = "",
	sourceUrl = "https://example.org/a",
	texts: string[] = []
): string[] {
	const index = buildRelatedIndex(entries, texts);
	return namesOf(
		entries,
		relatedEntriesOf(index, story(title, summary, sourceUrl))
	);
}

describe("githubRepoKey", () => {
	it("reads owner/repo in lower case and drops .git", () => {
		expect(githubRepoKey("https://github.com/Apple/Container.git")).toBe(
			"apple/container"
		);
		expect(githubRepoKey("https://www.github.com/a/b/tree/main")).toBe("a/b");
		expect(githubRepoKey("https://github.com/apple")).toBeUndefined();
		expect(githubRepoKey("https://gitlab.com/a/b")).toBeUndefined();
		expect(githubRepoKey("not a url")).toBeUndefined();
	});
});

describe("isDistinctiveName", () => {
	it("skips short names and names made of common words", () => {
		expect(isDistinctiveName("Dub")).toBe(false);
		expect(isDistinctiveName("Code Review")).toBe(false);
		expect(isDistinctiveName("Browser Use")).toBe(false);
		expect(isDistinctiveName("Voxtype")).toBe(true);
		expect(isDistinctiveName("Kimi K3")).toBe(true);
	});

	it("skips a one word name the stories write in lower case often", () => {
		const counts = lowerCaseWordCounts(
			Array.from({ length: COMMON_IN_STORIES }, () => "down to zero cost")
		);
		expect(isDistinctiveName("Zero", counts)).toBe(false);
		expect(isDistinctiveName("Zero Native", counts)).toBe(true);
		const fewer = lowerCaseWordCounts(["zero", "zero", "zero"]);
		expect(isDistinctiveName("Zero", fewer)).toBe(true);
	});

	it("counts a word once per story and only in lower case", () => {
		const counts = lowerCaseWordCounts(["zero and zero", "Zero"]);
		expect(counts.get("zero")).toBe(1);
	});
});

describe("relatedEntriesOf through the URL", () => {
	it("links the entry of the story's GitHub repository, also with a short name", () => {
		const entries = [
			entry("Dub", "https://dub.co", {
				repoUrl: "https://github.com/dubinc/dub",
			}),
		];
		expect(
			linked(entries, "A story", "", "https://github.com/dubinc/dub/releases")
		).toEqual(["Dub"]);
		expect(
			linked(entries, "A story", "See github.com/dubinc/dub for the code")
		).toEqual(["Dub"]);
	});

	it("links the entry whose homepage site the story is on", () => {
		const entries = [entry("Dub", "https://dub.co")];
		expect(
			linked(entries, "Dub ships links", "", "https://www.dub.co/blog/x")
		).toEqual(["Dub"]);
	});

	it("on a site shared by several entries, needs the entry's homepage path", () => {
		const entries = [
			entry("Codex Security", "https://openai.com/codex/security"),
			entry("ChatKit", "https://openai.com/chatkit"),
		];
		expect(
			linked(entries, "A story", "", "https://openai.com/codex/security/launch")
		).toEqual(["Codex Security"]);
		expect(
			linked(entries, "A story", "", "https://openai.com/index/other")
		).toEqual([]);
	});

	it("never links through a platform host alone", () => {
		const entries = [
			entry("Somebody Tool", "https://x.com/somebody"),
			entry("Org Model", "https://huggingface.co/org/model"),
		];
		expect(
			linked(entries, "A post", "", "https://x.com/somebody/status/1")
		).toEqual([]);
		expect(
			linked(
				entries,
				"A model",
				"",
				"https://huggingface.co/org/model/tree/main"
			)
		).toEqual(["Org Model"]);
	});
});

describe("relatedEntriesOf through the name", () => {
	it("finds a name in the title or the summary, the title first", () => {
		const entries = [
			entry("Voxtype", "https://voxtype.io"),
			entry("Ollama", "https://ollama.com"),
		];
		expect(
			linked(entries, "Voxtype 2 adds dictation", "Runs on Ollama.")
		).toEqual(["Voxtype", "Ollama"]);
		const index = buildRelatedIndex(entries);
		expect(
			relatedMatchesOf(index, story("Voxtype 2", "Runs on Ollama")).map(
				(match) => match.via
			)
		).toEqual(["title", "summary"]);
	});

	it("does not match inside a longer word or a newer version", () => {
		const entries = [
			entry("Voxtype", "https://voxtype.io"),
			entry("Kimi K3", "https://kimi.ai"),
		];
		expect(linked(entries, "Voxtypes everywhere")).toEqual([]);
		expect(linked(entries, "Moonshot releases Kimi K3.1 Pro")).toEqual([]);
		expect(linked(entries, "Kimi K3 gets cheaper")).toEqual(["Kimi K3"]);
	});

	it("matches a plain one word name only as written or capitalized", () => {
		const entries = [entry("Voxtype", "https://voxtype.io")];
		expect(linked(entries, "VOXTYPE is here")).toEqual([]);
		const caps = [entry("PAUL", "https://github.com/someone/paul")];
		expect(linked(caps, "Paul Graham writes an essay")).toEqual([]);
		expect(linked(caps, "PAUL plans projects for agents")).toEqual(["PAUL"]);
	});

	it("matches names of plain words only with their capitals", () => {
		const entries = [entry("The Open Frontier", "https://frontier.example")];
		expect(linked(entries, "A report", "the open frontier of models")).toEqual(
			[]
		);
		expect(
			linked(entries, "A report", "The Open Frontier ranks models")
		).toEqual(["The Open Frontier"]);
	});

	it("matches an all lower case name only as written and only in the title", () => {
		const entries = [
			entry("remark", "https://remark.js.org"),
			entry("moonshot", "https://aiverify.example"),
		];
		expect(
			linked(entries, "Brin says something", "Lifehacker reported the remark.")
		).toEqual([]);
		expect(linked(entries, "remark 16 drops CommonJS")).toEqual(["remark"]);
		expect(linked(entries, "Moonshot releases Kimi K3")).toEqual([]);
	});

	it("does not match a name that is part of a longer name", () => {
		const entries = [
			entry("Hydrogen", "https://hydrogen.shopify.dev"),
			entry("Instant", "https://instantdb.com"),
			entry("Redux", "https://redux.js.org"),
			entry("Ollama", "https://ollama.com"),
			entry("Antigravity", "https://antigravity.google"),
		];
		expect(linked(entries, "Google introduces Gemini 4 Hydrogen")).toEqual([]);
		expect(linked(entries, "OpenAI releases GPT-5.3 Instant")).toEqual([]);
		expect(linked(entries, "Moondream releases Parakeet Redux")).toEqual([]);
		expect(linked(entries, "Ollama Cloud gets cheaper")).toEqual([]);
		expect(linked(entries, "Ollama API adds tools")).toEqual(["Ollama"]);
		expect(linked(entries, "Redux 6 ships. Hydrogen moves to Vite")).toEqual([
			"Hydrogen",
			"Redux",
		]);
		expect(linked(entries, "Google Antigravity gets a new UI")).toEqual([
			"Antigravity",
		]);
	});

	it("does not match a one word name written in quotes as a code name", () => {
		const entries = [entry("Harbor", "https://harborframework.com")];
		expect(
			linked(
				entries,
				"Apple's Claris tests 'Harbor' app for local AI",
				"Claris is testing Harbor, an app for Macs."
			)
		).toEqual([]);
		expect(linked(entries, "Apple tests “Harbor” on Macs")).toEqual([]);
		expect(linked(entries, "Harbor's new release adds tasks")).toEqual([
			"Harbor",
		]);
		expect(
			linked(entries, "A ranking", "Agents were run with Harbor.")
		).toEqual(["Harbor"]);
	});

	it("leaves a name to the URL when it is a plain word in the stories", () => {
		const entries = [entry("Zero", "https://zero.rocicorp.dev")];
		const texts = Array.from(
			{ length: COMMON_IN_STORIES },
			() => "zero data retention"
		);
		expect(
			linked(entries, "Zero Data Retention changes", "", undefined, texts)
		).toEqual([]);
		expect(
			linked(
				entries,
				"Zero 1.0",
				"",
				"https://zero.rocicorp.dev/docs/release",
				texts
			)
		).toEqual(["Zero"]);
	});
});

describe("entries that share a name", () => {
	it("links neither by name when they live on different sites", () => {
		const entries = [
			entry("Ghost", "https://ghost.org"),
			entry("Ghost", "https://github.com/adamveld12/ghost"),
		];
		expect(linked(entries, "Ghost 6 adds a social web")).toEqual([]);
		expect(
			linked(entries, "Ghost 6", "", "https://ghost.org/changelog/6")
		).toEqual(["Ghost"]);
	});

	it("links the oldest once when they are one product added twice", () => {
		const older = entry("Hermes Agent", "https://hermes.example/agent");
		const newer = entry("Hermes Agent", "https://hermes.example/agent/docs");
		const index = buildRelatedIndex([newer, older]);
		expect(relatedEntriesOf(index, story("Hermes Agent adds bots"))).toEqual([
			String(older._id),
		]);
		// Both found through the URL still show as one.
		expect(
			relatedEntriesOf(
				index,
				story("Release", "", "https://hermes.example/agent/docs/release")
			)
		).toHaveLength(1);
	});
});

describe("ranking", () => {
	it("keeps at most 5, URL matches first, then longer names", () => {
		const entries = [
			entry("Alphaone", "https://a.example"),
			entry("Betatwo", "https://b.example"),
			entry("Gammathree", "https://c.example"),
			entry("Deltafour", "https://d.example"),
			entry("Epsilonfive", "https://e.example"),
			entry("Zetasix", "https://f.example"),
			entry("Etaseven Longer", "https://g.example"),
		];
		const ids = relatedEntriesOf(
			buildRelatedIndex(entries),
			story(
				"Alphaone, Betatwo, Gammathree, Deltafour, Epsilonfive",
				"Etaseven Longer was mentioned",
				"https://f.example/post"
			)
		);
		expect(ids).toHaveLength(MAX_RELATED);
		expect(namesOf(entries, ids)[0]).toBe("Zetasix");
		expect(namesOf(entries, ids)).not.toContain("Etaseven Longer");
	});
});

type Row = Record<string, unknown>;

function fakeDeps(entries: RelatedEntry[], stories: Row[]) {
	const updates: Array<{ filter: Row; update: Row }> = [];
	const lines: string[] = [];
	const filters: Row[] = [];
	const chain = (rows: unknown[]) => {
		const query = {
			select: () => query,
			sort: () => query,
			limit: () => query,
			lean: () => Promise.resolve(rows),
		};
		return query;
	};
	const deps = {
		connect: () => Promise.resolve(),
		models: {
			Entry: {
				find(filter: Row) {
					filters.push(filter);
					return chain(entries);
				},
			},
			News: {
				find(filter: Row) {
					filters.push(filter);
					return chain(stories);
				},
				updateOne(filter: Row, update: Row) {
					updates.push({ filter, update });
					return Promise.resolve();
				},
			},
		},
		log: (line: string) => lines.push(line),
		now: () => new Date("2026-11-29T00:00:00Z"),
	} as unknown as PipelineDeps;
	return { deps, updates, lines, filters };
}

describe("news-related bulk stage", () => {
	const entries = [entry("Voxtype", "https://voxtype.io")];
	const id = String(entries[0]?._id);
	const stories = [
		{
			_id: "n1",
			title: "Voxtype 2 ships",
			summary: "",
			sourceUrl: "https://x.org/1",
		},
		{
			_id: "n2",
			title: "Voxtype again",
			summary: "",
			sourceUrl: "https://x.org/2",
			relatedEntries: [id],
		},
		{
			_id: "n3",
			title: "Nothing here",
			summary: "",
			sourceUrl: "https://x.org/3",
		},
	];

	it("reads published entries and stories, and writes only changed links", async () => {
		const { deps, updates, lines, filters } = fakeDeps(entries, stories);
		const result = await runNewsRelated(deps);
		expect(filters).toEqual([
			{ status: "published", kind: { $ne: "component" } },
			{ status: "published" },
		]);
		expect(result).toMatchObject({ items: 3, linked: 2, links: 2, changed: 1 });
		expect(updates).toEqual([
			{ filter: { _id: "n1" }, update: { $set: { relatedEntries: [id] } } },
		]);
		expect(lines[0]).toContain("Voxtype (title)");
	});

	it("writes nothing on a dry run and stops at the limit", async () => {
		const { deps, updates } = fakeDeps(entries, stories);
		const result = await runNewsRelated(deps, { dryRun: true, limit: 1 });
		expect(result).toMatchObject({ items: 1, linked: 1, changed: 1 });
		expect(updates).toEqual([]);
	});
});
