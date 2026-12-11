import { beforeEach, describe, expect, it } from "bun:test";
import {
	SHARED_STACK_DESCRIPTION_MAX,
	SHARED_STACK_ID_PATTERN,
	SHARED_STACK_TITLE_MAX,
	STACK_CARD_LOGOS,
	STACK_DIRECTORY_PAGE,
	type StackDirectory,
} from "@updatenight/types/stack";
import {
	ADA,
	CATALOG,
	item,
	LATER,
	NOW,
	resetStacks,
	send,
	state,
	storedStack,
	TOOL_ID,
} from "../../test-fixtures/stacks-harness.ts";
import { KNOWN_STACKS } from "../lib/known-stacks-data.ts";
import { VIDEO_STACKS } from "../lib/known-stacks-video.ts";
import { VIDEO_SOURCES } from "../lib/known-stacks-video-sources.ts";

beforeEach(resetStacks);

const YOUTUBE_WATCH = /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const SQLITE_ID = "64b0000000000000000000aa";
const SQLITE = {
	_id: SQLITE_ID,
	kind: "tool",
	name: "SQLite",
	repoUrl: "https://github.com/sqlite/sqlite",
	slug: "sqlite",
	status: "published",
	tagline: "A small database",
};

const knownWith = (slug: string) => {
	const known = KNOWN_STACKS.find((stack) =>
		stack.tools.some((tool) => tool.entry?.slug === slug)
	);
	if (!known) {
		throw new Error(`No known stack has ${slug}`);
	}
	return known;
};

async function directory(query = ""): Promise<StackDirectory> {
	const response = await send("GET", query);
	expect(response.status).toBe(200);
	return (await response.json()) as StackDirectory;
}

describe("the known stacks", () => {
	it("each name a person, a public source and only tools with a link", () => {
		expect(KNOWN_STACKS.length).toBeGreaterThan(0);
		const ids = new Set<string>();
		for (const stack of KNOWN_STACKS) {
			expect(stack.id).toMatch(SHARED_STACK_ID_PATTERN);
			expect(stack.id.startsWith("known")).toBe(true);
			expect(ids.has(stack.id)).toBe(false);
			ids.add(stack.id);
			expect(stack.title.length).toBeLessThanOrEqual(SHARED_STACK_TITLE_MAX);
			expect(stack.description.length).toBeLessThanOrEqual(
				SHARED_STACK_DESCRIPTION_MAX
			);
			expect(`${stack.title} ${stack.description}`).not.toContain("—");
			expect(stack.person.name).not.toBe("");
			expect(stack.person.url).toStartWith("https://");
			expect(stack.sources.length).toBeGreaterThan(0);
			for (const source of stack.sources) {
				expect(source.url).toStartWith("https://");
			}
			expect(stack.tools.length).toBeGreaterThanOrEqual(4);
			for (const tool of stack.tools) {
				expect(tool.url).toStartWith("https://");
			}
			expect(stack.checkedAt).toMatch(DAY);
		}
	});

	it("take the video stacks from YouTube and add each extra video to a written stack", () => {
		const byId = new Map(KNOWN_STACKS.map((stack) => [stack.id, stack]));
		for (const stack of VIDEO_STACKS) {
			expect(byId.get(stack.id)).toEqual(stack);
			for (const source of stack.sources) {
				expect(source.url).toMatch(YOUTUBE_WATCH);
				expect(source.label).toStartWith("YouTube");
			}
		}
		for (const [id, videos] of Object.entries(VIDEO_SOURCES)) {
			const sources = byId.get(id)?.sources ?? [];
			expect(videos.length).toBeGreaterThan(0);
			for (const video of videos) {
				expect(video.url).toMatch(YOUTUBE_WATCH);
				expect(sources).toContainEqual(video);
			}
		}
	});
});

describe("the Stacks directory", () => {
	it("is open to everybody and puts the known stacks first", async () => {
		state.catalog = [...CATALOG, SQLITE];
		const body = await directory();

		expect(body.known.map((card) => card.id)).toEqual(
			KNOWN_STACKS.map((stack) => stack.id)
		);
		const known = knownWith("sqlite");
		const card = body.known.find((row) => row.id === known.id);
		expect(card).toMatchObject({
			description: known.description,
			itemCount: known.tools.length,
			known: known.person,
			owner: { name: known.person.name },
			title: known.title,
			updatedAt: `${known.checkedAt}T00:00:00.000Z`,
		});
		expect(card?.logos.length).toBeLessThanOrEqual(STACK_CARD_LOGOS);
		// The catalog's tools come first, with their logo.
		expect(card?.logos[0]).toEqual({
			logo: "https://github.com/sqlite.png?size=64",
			name: "SQLite",
		});
	});

	it("lists only the stacks their owners listed, last changed first", async () => {
		state.stacks = [
			storedStack({ listed: true, publicId: "older0000000", updatedAt: NOW }),
			storedStack({ publicId: "linkonly0000" }),
			storedStack({ listed: false, publicId: "unlisted0000" }),
			storedStack({
				listed: true,
				ownerId: "user-bob",
				publicId: "newer0000000",
				title: "Bob's stack",
				updatedAt: LATER,
			}),
		];
		const body = await directory();

		expect(body.community.map((card) => card.id)).toEqual([
			"newer0000000",
			"older0000000",
		]);
		expect(body.community[1]).toEqual({
			description: "What I build with",
			id: "older0000000",
			itemCount: 2,
			logos: [
				{ logo: "https://cdn.example.test/acme.png", name: "Harbor" },
				{ name: "Sunk" },
			],
			owner: { handle: "ada-builds", name: "Ada" },
			title: "Ada's stack",
			updatedAt: NOW.toISOString(),
		});
		expect(body.community[0]?.owner).toEqual({
			name: "Update Night member",
		});
		expect(body.nextBefore).toBeUndefined();
		const text = JSON.stringify(body);
		expect(text).not.toContain("user-ada");
		expect(text).not.toContain("user-bob");
		expect(text).not.toContain("ada@example.test");
	});

	it("leaves the profile link out while the owner's profile is hidden", async () => {
		state.profile = {
			displayName: "Ada",
			handle: "ada-builds",
			isPublic: false,
		};
		state.stacks = [storedStack({ listed: true })];
		const body = await directory();

		expect(body.community[0]?.owner).toEqual({ name: "Ada" });
	});

	it("reads the next page from where the last one ended, without the known stacks", async () => {
		state.stacks = Array.from(
			{ length: STACK_DIRECTORY_PAGE + 2 },
			(_, index) =>
				storedStack({
					listed: true,
					publicId: `stack${String(index).padStart(7, "0")}`,
					updatedAt: new Date(NOW.getTime() - index * 60_000),
				})
		);
		const first = await directory();

		expect(first.community).toHaveLength(STACK_DIRECTORY_PAGE);
		expect(first.nextBefore).toBe(first.community.at(-1)?.updatedAt);

		const second = await directory(
			`?before=${encodeURIComponent(first.nextBefore ?? "")}`
		);
		expect(second.known).toEqual([]);
		expect(second.community.map((card) => card.id)).toEqual([
			`stack${String(STACK_DIRECTORY_PAGE).padStart(7, "0")}`,
			`stack${String(STACK_DIRECTORY_PAGE + 1).padStart(7, "0")}`,
		]);
		expect(second.nextBefore).toBeUndefined();
	});

	it("refuses a page cursor that is not a time", async () => {
		const response = await send("GET", "?before=yesterday");

		expect(response.status).toBe(400);
	});
});

describe("listing a stack", () => {
	it("is what the owner chose when sharing", async () => {
		state.viewer = ADA;
		const response = await send("POST", "", {
			title: "Mine",
			items: [item(TOOL_ID, "tool")],
			listed: true,
		});

		expect(response.status).toBe(201);
		expect(await response.json()).toMatchObject({ listed: true });
		expect(state.stacks[0]?.listed).toBe(true);
	});

	it("can be turned on and off by the owner alone", async () => {
		state.stacks = [storedStack()];
		state.viewer = ADA;
		const on = await send("PATCH", "/abcdefgh1234", { listed: true });

		expect(on.status).toBe(200);
		expect(await on.json()).toMatchObject({
			listed: true,
			title: "Ada's stack",
		});
		expect(state.stacks[0]?.listed).toBe(true);

		const off = await send("PATCH", "/abcdefgh1234", { listed: false });
		expect(await off.json()).toMatchObject({ listed: false });
		expect(state.stacks[0]?.listed).toBe(false);
	});
});

describe("a known stack's page", () => {
	it("answers the person, the sources, the catalog's entries and the other tools", async () => {
		state.catalog = [...CATALOG, SQLITE];
		state.viewer = ADA;
		const known = knownWith("sqlite");
		const response = await send("GET", `/${known.id}`);
		const body = (await response.json()) as Record<string, unknown> & {
			items: { entryId: string; href: string; name: string }[];
			known: unknown;
		};

		expect(response.status).toBe(200);
		expect(body).toMatchObject({
			description: known.description,
			id: known.id,
			listed: true,
			mine: false,
			owner: { name: known.person.name },
			title: known.title,
		});
		expect(body.items).toEqual([
			expect.objectContaining({
				entryId: SQLITE_ID,
				href: "/tools/sqlite",
				name: "SQLite",
			}),
		]);
		expect(body.known).toEqual({
			elsewhere: known.tools
				.filter((tool) => tool.entry?.slug !== "sqlite")
				.map((tool) => ({ name: tool.name, url: tool.url })),
			person: known.person,
			sources: known.sources,
		});
	});

	it("cannot be changed or deleted by anybody", async () => {
		state.viewer = ADA;
		const id = KNOWN_STACKS[0]?.id ?? "";

		expect((await send("PATCH", `/${id}`, { title: "Mine now" })).status).toBe(
			404
		);
		expect((await send("DELETE", `/${id}`)).status).toBe(404);
	});
});
