import { describe, expect, test } from "bun:test";
import { StageLimitError } from "./deps.ts";
import { runEntryTexts } from "./entry-texts.ts";
import { product, setup, unreadable } from "./extract.fixtures.ts";
import { type Doc, FakeLimitError } from "./fake-store.ts";

const REPO = "https://github.com/acme/acme";
const TAGLINE = "Written by hand";

function entry(fields: Doc = {}): Doc {
	return {
		categories: [],
		description: "",
		homepageUrl: "https://acme.dev",
		kind: "tool",
		name: "Acme",
		repoUrl: REPO,
		slug: "acme",
		status: "published",
		tagline: TAGLINE,
		tags: [],
		...fields,
	};
}

describe("entry-texts", () => {
	test("only lists the entries without a flag: no page, no model, no write", async () => {
		const { deps, Entry, counters, fetched, lines, prompts } = setup();
		Entry.seed(entry());
		Entry.seed(entry({ description: "Has one.", slug: "full" }));
		Entry.seed(entry({ slug: "draft", status: "draft" }));
		Entry.seed(entry({ kind: "component", slug: "button" }));
		expect(await runEntryTexts(deps)).toMatchObject({ found: 1, written: 0 });
		expect(lines[0]).toBe(
			"entry-texts (dry run): tool/acme has no description, categories, tags"
		);
		expect([fetched, prompts, Entry.updates]).toEqual([[], [], []]);
		expect(counters.logins).toBe(0);
	});

	test("--preview shows the texts and stores nothing", async () => {
		const { deps, Entry, fetched, lines } = setup();
		Entry.seed(entry());
		expect(await runEntryTexts(deps, { preview: true })).toMatchObject({
			calls: 1,
			written: 0,
		});
		expect(fetched).toEqual([REPO]);
		expect(lines[0]).toContain("Acme builds a preview deployment");
		expect(Entry.updates).toEqual([]);
	});

	test("--write fills only the empty fields, once", async () => {
		const { deps, Entry } = setup();
		const id = Entry.seed(entry());
		const bare = Entry.seed(
			entry({ repoUrl: undefined, slug: "bare", tagline: undefined })
		);
		expect(await runEntryTexts(deps, { write: true })).toMatchObject({
			written: 2,
		});
		expect(Entry.byId(id)).toMatchObject({
			description: "Acme builds a preview deployment for each pull request.",
			homepageUrl: "https://acme.dev",
			name: "Acme",
			tagline: TAGLINE,
		});
		expect(Entry.byId(id)?.categories).not.toEqual([]);
		expect(Entry.byId(id)?.tags).not.toEqual([]);
		expect(Entry.byId(bare)?.tagline).toBe(String(product().tagline));
		expect(await runEntryTexts(deps, { write: true })).toMatchObject({
			found: 0,
		});
	});

	test("leaves an entry alone when the page or the answer is not good", async () => {
		const at = (name: string) => `https://${name}.dev`;
		const { deps, Entry, lines } = setup(
			{
				[at("article")]: product({ verdict: "news" }),
				[at("unsure")]: product({ confidence: 0.4 }),
				[at("empty")]: product({ description: "" }),
				[at("broken")]: new Error("no answer"),
			},
			{ [at("down")]: unreadable(at("down")) }
		);
		for (const slug of ["article", "unsure", "empty", "broken", "down"]) {
			Entry.seed(entry({ homepageUrl: at(slug), repoUrl: undefined, slug }));
		}
		expect(await runEntryTexts(deps, { write: true })).toMatchObject({
			errors: 1,
			skipped: 4,
			written: 0,
		});
		expect(Entry.updates).toEqual([]);
		expect(lines.join("\n")).toContain(
			`tool/down left as it is: ${at("down")} is unreadable: timeout`
		);
	});

	test("does not overwrite an entry that was edited meanwhile", async () => {
		const { deps, Entry } = setup();
		const id = Entry.seed(entry());
		const read = deps.fetchContent;
		deps.fetchContent = (url) => {
			Object.assign(Entry.byId(id) ?? {}, { description: "By a person." });
			return read(url);
		};
		expect(await runEntryTexts(deps, { write: true })).toMatchObject({
			changed: 1,
			written: 0,
		});
		expect(Entry.byId(id)?.description).toBe("By a person.");
	});

	test("stops when the AI is at its limit", async () => {
		const { deps, Entry } = setup({ [REPO]: new FakeLimitError() });
		Entry.seed(entry());
		await expect(runEntryTexts(deps, { write: true })).rejects.toThrow(
			StageLimitError
		);
		expect(Entry.updates).toEqual([]);
	});
});
