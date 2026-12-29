import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import type { WorldMapResult } from "@updatenight/types/map-places";
import { memoryId, memoryModel } from "../../test-fixtures/memory-model.ts";
import { appWithViewer } from "../../test-fixtures/test-app.ts";
import { PEOPLE_PER_PLACE } from "../lib/community-map.ts";

// Who the world map shows, followed through in-memory stores.

const profiles = memoryModel([]);
const users = memoryModel([]);

mock.module("@updatenight/db", () => ({
	BuilderProfile: profiles,
	User: users,
}));

const { communityMapRoutes } = await import("./community-map-routes.ts");
const app = appWithViewer("/community", communityMapRoutes, () => null);

/** A builder on the map in Singapore, unless `profile` says otherwise. */
function addBuilder(handle: string, profile: Doc = {}, account: Doc = {}) {
	const userId = memoryId();
	users.rows.push({ _id: userId, email: `${handle}@example.test`, ...account });
	profiles.rows.push({
		_id: memoryId(),
		displayName: handle.toUpperCase(),
		handle,
		isPublic: true,
		location: "12 Secret Street",
		mapPlace: "sg",
		onMap: true,
		updatedAt: new Date("2026-06-01T12:00:00Z"),
		userId,
		...profile,
	});
	return userId;
}

async function readMap() {
	const response = await app.request("/community/map");
	expect(response.status).toBe(200);
	const text = await response.text();
	return { body: JSON.parse(text) as WorldMapResult, response, text };
}

beforeEach(() => {
	profiles.rows.length = 0;
	users.rows.length = 0;
});

describe("the world map", () => {
	it("is empty, not made up, while nobody is on it", async () => {
		expect((await readMap()).body).toEqual({ places: [], total: 0 });
	});

	it("shows a builder at the place's own point, and nothing private", async () => {
		const userId = addBuilder("ada");
		const { body, response, text } = await readMap();

		expect(body).toEqual({
			places: [
				{
					count: 1,
					country: "Singapore",
					id: "sg",
					lat: 1.4,
					lng: 103.8,
					name: "Singapore",
					people: [{ handle: "ada", name: "ADA" }],
				},
			],
			total: 1,
		});
		expect(text).not.toContain("Secret Street");
		expect(text).not.toContain("example.test");
		expect(text).not.toContain(userId);
		expect(response.headers.get("cache-control")).toBe("public, max-age=60");
	});

	it("leaves out a profile with the switch off, also with a typed location", async () => {
		addBuilder("off", { onMap: false });
		addBuilder("never-asked", { mapPlace: undefined, onMap: undefined });
		expect((await readMap()).body.total).toBe(0);
	});

	it("leaves out a hidden profile", async () => {
		addBuilder("hidden", { isPublic: false });
		expect((await readMap()).body.total).toBe(0);
	});

	it("leaves out a banned member and a deleted account", async () => {
		addBuilder("banned", {}, { banned: true });
		addBuilder("deleted");
		users.rows.pop();
		addBuilder("ada", {}, { banned: false });
		const { body } = await readMap();

		expect(body.total).toBe(1);
		expect(body.places[0]?.people).toEqual([{ handle: "ada", name: "ADA" }]);
	});

	it("groups by place, the fullest first, and skips an unknown place", async () => {
		addBuilder("ada", { mapPlace: "jp-osaka" });
		addBuilder("bo", { mapPlace: "jp" });
		addBuilder("cy", { mapPlace: "jp-osaka" });
		addBuilder("dee", { mapPlace: "atlantis" });
		const { body } = await readMap();

		expect(body.total).toBe(3);
		expect(
			body.places.map(({ count, country, id }) => ({ count, country, id }))
		).toEqual([
			{ count: 2, country: "Japan", id: "jp-osaka" },
			{ count: 1, country: "Japan", id: "jp" },
		]);
	});

	it("names a limited number of people per place but counts them all", async () => {
		for (let n = 0; n < PEOPLE_PER_PLACE + 5; n += 1) {
			addBuilder(`builder-${n}`);
		}
		const [place] = (await readMap()).body.places;

		expect(place?.people).toHaveLength(PEOPLE_PER_PLACE);
		expect(place?.count).toBe(PEOPLE_PER_PLACE + 5);
	});
});
