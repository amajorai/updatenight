import { expect, test } from "bun:test";
import { type CoverServices, coverNewEntry } from "./covers.ts";
import { FIXED_NOW, fakeDeps } from "./fake-store.ts";

test("a new entry also asks its app store listing", async () => {
	const fake = fakeDeps();
	const id = fake.Entry.seed({
		coverSource: "pending",
		createdAt: FIXED_NOW,
		homepageUrl: "https://acme.dev",
		kind: "tool",
		slug: "acme",
		status: "published",
		updatedAt: FIXED_NOW,
	});
	const steps: string[] = [];
	const services: CoverServices = {
		browser: () =>
			Promise.resolve({
				capture: (url) =>
					Promise.resolve({
						finalUrl: url,
						jpeg: new Uint8Array([1, 2, 3]),
						ok: true,
					}),
				close: () => Promise.resolve(),
			}),
		checkUrl: () => Promise.resolve(true),
		close: () => Promise.resolve(),
		fetchContent: (url) => Promise.reject(new Error(`no repo at ${url}`)),
		fetchHtml: (url) => Promise.resolve({ html: "", url }),
		fetchImage: (url) => Promise.reject(new Error(`no image at ${url}`)),
		now: () => FIXED_NOW,
		sleep: () => Promise.resolve(),
		stores: {
			fetchHtml: (url) => {
				steps.push(`store reader: ${new URL(url).host}`);
				return Promise.resolve({ html: "", url });
			},
			fetchJson: () => Promise.reject(new Error("no listing to read")),
		},
		upload: (_bytes, key) => {
			steps.push("cover");
			return Promise.resolve(`https://r2.test/${key}`);
		},
	};
	fake.deps.covers = services;

	await coverNewEntry(fake.deps, id);

	// The website names no app: it was asked after the cover, which stays.
	expect(steps).toEqual(["cover", "store reader: acme.dev"]);
	expect(fake.Entry.byId(id)).toMatchObject({ coverSource: "screenshot" });
});
