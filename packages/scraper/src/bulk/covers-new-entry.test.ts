import { describe, expect, test } from "bun:test";
import { coverNewEntry } from "./covers.ts";
import { coverServices, entry, VERSION } from "./covers-stage.fixtures.ts";
import { FIXED_NOW, fakeDeps } from "./fake-store.ts";

describe("cover of a new entry", () => {
	test("is found, stored and logged", async () => {
		const fake = fakeDeps();
		const id = fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
				coverSource: "pending",
			})
		);
		const cover = coverServices();
		fake.deps.covers = cover.services;

		await coverNewEntry(fake.deps, id);

		expect(fake.Entry.byId(id)).toMatchObject({
			coverSource: "screenshot",
			ogImage: `https://r2.test/covers/tool/acme.jpg?v=${VERSION}`,
			coverCheckedAt: FIXED_NOW,
		});
		expect(fake.lines).toHaveLength(1);
		expect(fake.lines[0]).toStartWith("covers: tool/acme screenshot ");
		// No stage job for a single new entry.
		expect(fake.ScrapeJob.all()).toEqual([]);
	});

	test("does nothing without services or for an unknown entry", async () => {
		const fake = fakeDeps();
		const id = fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
			})
		);
		const reads: unknown[] = [];
		const findById = fake.Entry.findById.bind(fake.Entry);
		fake.Entry.findById = (value: unknown) => {
			reads.push(value);
			return findById(value);
		};

		await coverNewEntry(fake.deps, id);
		expect(reads).toEqual([]);

		const cover = coverServices();
		fake.deps.covers = cover.services;
		await coverNewEntry(fake.deps, "entry404");
		expect(reads).toEqual(["entry404"]);
		expect(cover.captured).toEqual([]);
		expect(fake.Entry.updates).toEqual([]);
		expect(fake.lines).toEqual([]);
	});

	test("a cover problem keeps the pending cover and is only logged", async () => {
		const fake = fakeDeps();
		const id = fake.Entry.seed(
			entry("acme", "2025-01-01T00:00:00Z", {
				homepageUrl: "https://acme.dev",
				ogImage: "https://acme.dev/logo.png",
				coverSource: "pending",
			})
		);
		const cover = coverServices({
			upload: () => Promise.reject(new Error("R2 down\nstack line")),
		});
		fake.deps.covers = cover.services;

		await coverNewEntry(fake.deps, id);

		expect(fake.lines).toEqual([
			`covers: kept the pending cover of ${id}: R2 down`,
		]);
		expect(fake.Entry.byId(id)).toMatchObject({
			coverSource: "pending",
			ogImage: "https://acme.dev/logo.png",
		});
		expect(fake.Entry.updates).toEqual([]);
	});
});
