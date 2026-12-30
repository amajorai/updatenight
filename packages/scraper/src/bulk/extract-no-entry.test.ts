import { describe, expect, test } from "bun:test";
import {
	catalogRow,
	product,
	setup,
	URL_LINE_RE,
	unreadable,
} from "./extract.fixtures.ts";
import { runExtract } from "./extract.ts";
import type { Doc } from "./fake-store.ts";

describe("extract stage: rows that give no entry", () => {
	test("dead pages are skipped; a dead verdict on an unreadable page is retried", async () => {
		const fake = setup(
			{
				"https://gone.dev": product({ verdict: "dead" }),
				"https://walled.dev": product({ verdict: "dead" }),
			},
			{
				"https://parked.dev": {
					state: "dead",
					url: "https://parked.dev",
					text: "",
					meta: {},
				},
				"https://walled.dev": unreadable("https://walled.dev", "403"),
			}
		);
		const parked = fake.RawSource.seed(catalogRow("https://parked.dev"));
		const gone = fake.RawSource.seed(catalogRow("https://gone.dev"));
		const walled = fake.RawSource.seed(
			catalogRow("https://walled.dev", {
				rawPayload: {
					channelName: "tools",
					text: "Walled is a hosted deploy tool for teams",
					embeds: [],
				},
			})
		);

		const result = await runExtract(fake.deps, { concurrency: 1 });

		expect(result).toMatchObject({ dead: 2, errors: 1, written: 0 });
		for (const id of [parked, gone]) {
			expect(fake.RawSource.byId(id)).toMatchObject({
				triage: { type: "skip", skipReason: "dead link" },
				processed: true,
				attempts: 0,
			});
		}
		expect(
			fake.prompts.map((asked) => URL_LINE_RE.exec(asked.prompt)?.[1])
		).toEqual(["https://gone.dev", "https://walled.dev"]);
		const retried = fake.RawSource.byId(walled) as Doc;
		expect(retried).toMatchObject({
			attempts: 1,
			failed: false,
			triage: { type: "catalog" },
			processed: false,
		});
		expect(retried.lastError).toStartWith("extract: page unreadable (403)");
	});

	test("an unreadable page with nothing shared is retried later without a call", async () => {
		const fake = setup(
			{},
			{ "https://slow.dev": unreadable("https://slow.dev") }
		);
		const rowId = fake.RawSource.seed(catalogRow("https://slow.dev"));

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({ errors: 1, calls: 0 });
		expect(fake.prompts).toEqual([]);
		expect(fake.RawSource.byId(rowId)).toMatchObject({
			attempts: 1,
			lastError: "extract: page unreadable and no shared context (timeout)",
			processed: false,
		});
	});

	test("an article is handed to the news stage", async () => {
		const fake = setup({
			"https://blog.dev/post": product({ verdict: "news" }),
		});
		const rowId = fake.RawSource.seed(
			catalogRow("https://blog.dev/post", { attempts: 1, lastError: "x" })
		);

		const result = await runExtract(fake.deps);

		expect(result).toMatchObject({ toNews: 1, written: 0 });
		const row = fake.RawSource.byId(rowId) as Doc;
		expect(row).toMatchObject({
			processed: false,
			attempts: 0,
			triage: {
				type: "news",
				kindCorrection: "extract found an article, not a product",
			},
		});
		expect((row.triage as Doc).kind).toBeUndefined();
		expect(row.lastError).toBeUndefined();
		expect(fake.Entry.docs).toEqual([]);
	});

	test("an answer without a name or a failed write counts an attempt and the stage goes on", async () => {
		const fake = setup({
			"https://nameless.dev": product({ name: "  " }),
			"https://acme.dev": product(),
			"https://broken.dev": product({ name: "Broken" }),
		});
		const nameless = fake.RawSource.seed(catalogRow("https://nameless.dev"));
		const broken = fake.RawSource.seed(
			catalogRow("https://broken.dev", { attempts: 2 })
		);
		const acme = fake.RawSource.seed(catalogRow("https://acme.dev"));
		const create = fake.Entry.create.bind(fake.Entry);
		fake.Entry.create = (doc: Doc) =>
			doc.name === "Broken"
				? Promise.reject(new Error("disk full"))
				: create(doc);

		const result = await runExtract(fake.deps, { concurrency: 1 });

		expect(result).toMatchObject({ errors: 2, written: 1 });
		expect(fake.RawSource.byId(nameless)).toMatchObject({
			attempts: 1,
			lastError: expect.stringContaining("answer had no product name"),
		});
		expect(fake.RawSource.byId(broken)).toMatchObject({
			attempts: 3,
			failed: true,
			lastError: "extract: disk full",
		});
		expect(fake.RawSource.byId(acme)?.processed).toBeTrue();
		expect(fake.ScrapeJob.all()[0]?.status).toBe("done");
	});
});
