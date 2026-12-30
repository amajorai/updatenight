import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	appWithViewer,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

const ME = "66a000000000000000000001";
const OTHER = "66a000000000000000000002";
const TOOL = "66db00000000000000000101";
const SKILL = "66db00000000000000000102";
const THEIRS = "66db00000000000000000103";
const FOLDER = "66cc00000000000000000001";

interface Row {
	_id: string;
	collectionIds?: string[];
	entryId: string;
	organizationId: string | null;
	userId: string;
}
interface Filter {
	entryId?: string | { $in: string[] };
	organizationId: null;
	userId: string;
}

let rows: Row[] = [];
let viewer: Viewer = null;

/** The rows a filter picks, as the database would. */
function matching(filter: Filter): Row[] {
	const { entryId } = filter;
	return rows.filter(
		(row) =>
			row.userId === filter.userId &&
			row.organizationId === filter.organizationId &&
			(typeof entryId === "object"
				? entryId.$in.includes(row.entryId)
				: row.entryId === entryId)
	);
}

const find = mock((filter: Filter) => ({
	select: () => ({ lean: async () => matching(filter) }),
}));
const findOne = mock((filter: Filter) => ({
	lean: async () => matching(filter)[0] ?? null,
}));

mock.module("@updatenight/db", () => ({ Save: { find, findOne } }));
mock.module("../lib/connected-db.ts", () => ({
	connectedDb: async () => ({}),
}));
mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer));

const { library } = await import("./library.ts");
const { MAX_SAVE_STATES, parseEntryIds } = await import(
	"../lib/save-states.ts"
);

const app = appWithViewer("/api/library", library, () => viewer);

function check(query: string) {
	return app.request(`/api/library/saves/check?${query}`);
}

/** The nth entry id of a long list. */
function idOf(index: number): string {
	return index.toString(16).padStart(24, "0");
}

beforeEach(() => {
	viewer = { id: ME, email: "builder@example.com" };
	rows = [
		{
			_id: "save-1",
			collectionIds: [FOLDER],
			entryId: TOOL,
			organizationId: null,
			userId: ME,
		},
		{
			_id: "save-2",
			entryId: THEIRS,
			organizationId: null,
			userId: OTHER,
		},
		{ _id: "save-3", entryId: SKILL, organizationId: "org-1", userId: ME },
	];
	find.mockClear();
	findOne.mockClear();
});

describe("what is saved among the cards of a page", () => {
	it("answers about all of them with one query, with the folders", async () => {
		const response = await check(`entryIds=${TOOL},${SKILL}`);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			saves: [{ collectionIds: [FOLDER], entryId: TOOL, saveId: "save-1" }],
		});
		expect(find).toHaveBeenCalledTimes(1);
		expect(findOne).not.toHaveBeenCalled();
	});

	it("never shows what another person or a team saved", async () => {
		const response = await check(`entryIds=${THEIRS},${SKILL}`);

		expect(await response.json()).toEqual({ saves: [] });
	});

	it("needs a signed-in person", async () => {
		viewer = null;

		expect((await check(`entryIds=${TOOL}`)).status).toBe(401);
		expect((await check(`entryId=${TOOL}`)).status).toBe(401);
		expect(find).not.toHaveBeenCalled();
		expect(findOne).not.toHaveBeenCalled();
	});

	it("leaves wrong ids out and asks nothing when none is left", async () => {
		const response = await check("entryIds=entry-1,,%7B%22$ne%22:1%7D");

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ saves: [] });
		expect(find).not.toHaveBeenCalled();
	});

	it("takes each entry once, and no more than a page of them", () => {
		expect(parseEntryIds(`${TOOL}, ${TOOL.toUpperCase()},${SKILL}`)).toEqual([
			TOOL,
			SKILL,
		]);
		const many = Array.from({ length: MAX_SAVE_STATES + 5 }, (_, i) => idOf(i));
		expect(parseEntryIds(many.join(","))).toHaveLength(MAX_SAVE_STATES);
	});

	it("refuses a list that is far too long, and takes a full one", async () => {
		const ids = Array.from({ length: MAX_SAVE_STATES }, (_, i) => idOf(i));

		expect((await check(`entryIds=${ids.join(",")}`)).status).toBe(200);
		expect((await check(`entryIds=${"a".repeat(2001)}`)).status).toBe(400);
	});
});

describe("whether one entry is saved", () => {
	it("gives the save and its folders", async () => {
		const response = await check(`entryId=${TOOL}`);

		expect(await response.json()).toEqual({
			collectionIds: [FOLDER],
			saved: true,
			saveId: "save-1",
		});
	});

	it("says no for an entry only somebody else saved", async () => {
		const response = await check(`entryId=${THEIRS}`);

		expect(await response.json()).toEqual({ saved: false });
	});

	it("answers 400 for an id that is not one, before any lookup", async () => {
		for (const wrong of ["abc", "", `${TOOL}0`]) {
			expect((await check(`entryId=${wrong}`)).status).toBe(400);
		}
		expect(findOne).not.toHaveBeenCalled();
	});
});
