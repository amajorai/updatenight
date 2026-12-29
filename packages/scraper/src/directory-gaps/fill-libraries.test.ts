import { describe, expect, test } from "bun:test";
import type { DiscoveryNetwork } from "../component-libraries/discover.ts";
import { PublicFetchError } from "../component-libraries.ts";
import { FakeEntryModel } from "../testing/fake-entry-model.ts";
import { fillEmptyLibraries, MAX_FILL_LIBRARIES } from "./fill-libraries.ts";

const NOW = new Date("2026-12-30T00:00:00.000Z");

function registry(items: Record<string, string>[]) {
	return JSON.stringify({
		items: items.map((item) => ({ type: "registry:ui", ...item })),
	});
}

/** Answers the registries it is given; every other address is a 404. */
function fakeNetwork(registries: Record<string, string>) {
	const asked: string[] = [];
	const missing = () =>
		Promise.reject(new PublicFetchError("HTTP 404", "http", 404));
	const network: DiscoveryNetwork = {
		assertPublicHttpsUrl: (url) => Promise.resolve(new URL(url)),
		fetchHtml: (url) => {
			asked.push(url);
			return missing();
		},
		fetchText: (url) => {
			asked.push(url);
			const text = registries[url];
			return text === undefined ? missing() : Promise.resolve({ text, url });
		},
	};
	return { asked, network };
}

function library(slug: string, fields: Record<string, unknown> = {}) {
	return {
		_id: slug,
		homepageUrl: `https://${slug}.example.com`,
		kind: "component-library",
		name: slug,
		slug,
		status: "published",
		...fields,
	};
}

const shown = {
	_id: "c1",
	componentSlug: "card",
	kind: "component",
	parentLibraryId: "full",
	slug: "full-card",
	status: "published",
};

const REGISTRIES = {
	"https://alpha.example.com/r/registry.json": registry([
		{ description: "A grid of cards with a header.", name: "card-grid" },
	]),
	"https://beta.example.com/r/registry.json": registry([{ name: "sheet" }]),
	"https://full.example.com/r/registry.json": registry([{ name: "sheet" }]),
};

function options(extra: { dryRun?: boolean; limit?: number } = {}) {
	return { delayMs: 0, now: () => NOW, ...extra };
}

describe("fillEmptyLibraries", () => {
	test("a dry run counts and neither writes nor asks the network", async () => {
		const Entry = new FakeEntryModel([
			library("alpha"),
			library("beta"),
			library("full"),
			shown,
		]);
		const before = structuredClone(Entry.docs);
		const { asked, network } = fakeNetwork(REGISTRIES);

		const result = await fillEmptyLibraries(
			Entry,
			network,
			options({ dryRun: true, limit: 1 })
		);

		expect(result).toMatchObject({ empty: 2, filled: 0, taken: 1 });
		expect(asked).toEqual([]);
		expect(Entry.docs).toEqual(before);
	});

	test("fills the empty libraries only and says what stays empty", async () => {
		const Entry = new FakeEntryModel([
			library("alpha"),
			library("beta"),
			library("gamma"),
			library("hidden", { status: "draft" }),
			library("full"),
			shown,
		]);
		const { asked, network } = fakeNetwork(REGISTRIES);

		const result = await fillEmptyLibraries(Entry, network, options());

		expect(result).toEqual({
			draftsOnly: 1,
			empty: 3,
			errors: 0,
			filled: 1,
			notFound: 1,
			published: 1,
			taken: 3,
		});
		expect(asked.some((url) => url.includes("full.example.com"))).toBe(false);
		expect(asked.some((url) => url.includes("hidden.example.com"))).toBe(false);
		expect(Entry.docs.find((doc) => doc._id === "c1")).toEqual(shown);
		expect(
			Entry.docs.find((doc) => doc.componentSlug === "card-grid")
		).toMatchObject({ parentLibraryId: "alpha", status: "published" });
	});

	test("the next call takes the libraries not looked at yet", async () => {
		const Entry = new FakeEntryModel([library("beta"), library("gamma")]);
		const { network } = fakeNetwork({});

		await fillEmptyLibraries(Entry, network, options({ limit: 1 }));
		const second = fakeNetwork({});
		await fillEmptyLibraries(Entry, second.network, options({ limit: 1 }));

		expect(second.asked.length).toBeGreaterThan(0);
		expect(second.asked.every((url) => url.includes("gamma"))).toBe(true);
	});

	test("a call never takes more than the most it may", async () => {
		const many = Array.from({ length: MAX_FILL_LIBRARIES + 5 }, (_, i) =>
			library(`lib-${i}`)
		);
		const result = await fillEmptyLibraries(
			new FakeEntryModel(many),
			fakeNetwork({}).network,
			options({ dryRun: true, limit: 999_999 })
		);

		expect(result.taken).toBe(MAX_FILL_LIBRARIES);
	});
});
