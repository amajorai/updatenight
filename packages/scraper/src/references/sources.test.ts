import { describe, expect, test } from "bun:test";
import type { Doc } from "../bulk/fake-store.ts";
import { fakeReferences, hoursAgo } from "./fake-references.ts";
import { readPublicReferences } from "./sources.ts";

const LINK = "have a look https://acme.dev";

describe("public references", () => {
	test("links of public posts and projects are read, oldest first", async () => {
		const { deps, projects, publicPost } = fakeReferences();
		const post = publicPost(`${LINK} and https://beta.dev.`);
		const project = projects.seed({
			createdAt: hoursAgo(2),
			demoUrl: "https://gamma.dev",
			ownerId: "person2",
			ownerPublic: true,
			sourceUrl: "https://github.com/acme/gamma",
			status: "published",
		});

		const found = await readPublicReferences(deps.sources);

		expect(found.posts).toBe(1);
		expect(found.projects).toBe(1);
		expect(found.references.map(({ ref, url }) => [ref, url])).toEqual([
			[`project:${project}`, "https://gamma.dev"],
			[`project:${project}`, "https://github.com/acme/gamma"],
			[`post:${post}`, "https://acme.dev"],
			[`post:${post}`, "https://beta.dev"],
		]);
	});

	const hidden: [string, Doc][] = [
		["a draft", { status: "draft" }],
		["a hidden post", { status: "hidden" }],
		["a post of a private profile", { ownerPublic: false }],
		["a post without a known profile state", { ownerPublic: undefined }],
		["a deleted post", { deletedAt: hoursAgo(0) }],
	];
	test.each(hidden)("%s is never read", async (_name, fields) => {
		const { deps, publicPost } = fakeReferences();
		publicPost(LINK, fields);
		expect((await readPublicReferences(deps.sources)).references).toEqual([]);
	});

	test.each([
		{ ownerPublic: false, status: "published" },
		{ ownerPublic: true, status: "draft" },
	])("a project that is not public is never read: %p", async (fields) => {
		const { deps, projects } = fakeReferences();
		projects.seed({
			createdAt: hoursAgo(1),
			demoUrl: "https://acme.dev",
			ownerId: "person1",
			...fields,
		});
		expect((await readPublicReferences(deps.sources)).references).toEqual([]);
	});

	test("a date and a list of records narrow the read, never the privacy", async () => {
		const { deps, publicPost } = fakeReferences();
		publicPost("https://old.dev", { createdAt: hoursAgo(48) });
		const recent = publicPost("https://new.dev");
		const secret = publicPost("https://secret.dev", { ownerPublic: false });

		const since = await readPublicReferences(deps.sources, {
			since: hoursAgo(24),
		});
		expect(since.references.map(({ url }) => url)).toEqual(["https://new.dev"]);
		const named = await readPublicReferences(deps.sources, {
			refs: [`post:${recent}`, `post:${secret}`],
		});
		expect(named.references.map(({ url }) => url)).toEqual(["https://new.dev"]);
	});

	test("more posts than one batch are all read", async () => {
		const { deps, publicPost } = fakeReferences();
		for (let index = 0; index < 501; index++) {
			publicPost(`https://site${index}.dev`, {
				_id: `p${String(index).padStart(4, "0")}`,
			});
		}
		const found = await readPublicReferences(deps.sources);
		expect(found.posts).toBe(501);
		expect(new Set(found.references.map(({ url }) => url)).size).toBe(501);
	});
});
