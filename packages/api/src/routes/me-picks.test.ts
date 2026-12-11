import {
	afterAll,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
} from "bun:test";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import {
	appWithViewer,
	jsonInit,
	signedInGuards,
	type Viewer,
} from "../../test-fixtures/test-app.ts";

// GET and PUT /api/me/picks: the picks of the onboarding on the account.
// The database is an in-memory stand-in; the guards sign in the viewer below.

type Doc = Record<string, unknown>;

const MAKER_ID = "66dc00000000000000000001";
const OUTLET_ID = "66dc00000000000000000002";
const PLAIN_BRAND_ID = "66dc00000000000000000003";
const TOOL_ID = "66dc00000000000000000011";
const SKILL_ID = "66dc00000000000000000012";
const LIBRARY_ID = "66dc00000000000000000013";
const MCP_ID = "66dc00000000000000000014";
const DRAFT_ID = "66dc00000000000000000015";
const NO_LOGO_ID = "66dc00000000000000000016";
const COMPONENT_ID = "66dc00000000000000000017";
const MISSING_ID = "66dc000000000000000000ff";

const brands: Doc[] = [];
const entries: Doc[] = [];
const libraries: Doc[] = [];

let viewer: Viewer = null;

mock.module("@updatenight/auth", () => ({ auth: {} }));
mock.module("../middleware/guards.ts", () => signedInGuards(() => viewer));
mock.module("@updatenight/db", () => ({
	Brand: memoryModel(brands),
	connectMongo: () => Promise.resolve(),
	Entry: memoryModel(entries),
	SelfLibrary: memoryModel(libraries),
}));

const { me } = await import("./for-you.ts");
const app = appWithViewer("/me", me, () => viewer);

const person = (id: string): Viewer => ({
	id,
	email: `${id}@example.test`,
	role: "user",
});

const T1 = new Date("2026-12-10T08:00:00.000Z");
const T2 = new Date("2026-12-11T09:30:00.000Z");
const T3 = new Date("2026-12-12T10:45:00.000Z");

function put(body: unknown) {
	return app.request("/me/picks", jsonInit("PUT", body));
}

async function getPicks() {
	const response = await app.request("/me/picks");
	expect(response.status).toBe(200);
	return (await response.json()) as {
		completedAt: string | null;
		picks: Doc[];
	};
}

beforeEach(() => {
	viewer = person("66dc0000000000000000aaaa");
	setSystemTime(T1);
	brands.splice(
		0,
		brands.length,
		{
			_id: MAKER_ID,
			name: "Maker",
			slug: "maker",
			logo: "https://cdn.example.test/maker.png",
			verified: true,
		},
		{
			_id: OUTLET_ID,
			name: "The Daily Byte",
			slug: "the-daily-byte",
			logo: "https://cdn.example.test/byte.png",
			description: "Tech news every morning.",
			outletKey: "dailybyte.example.test",
		},
		{
			_id: PLAIN_BRAND_ID,
			name: "Not an outlet",
			slug: "not-an-outlet",
			logo: "https://cdn.example.test/plain.png",
		}
	);
	entries.splice(
		0,
		entries.length,
		{
			_id: TOOL_ID,
			kind: "tool",
			status: "published",
			slug: "shotgun",
			name: "Shotgun",
			tagline: "Ship the whole repo to a model.",
			categories: ["Developer Tools", "Coding Assistants"],
			brandId: MAKER_ID,
			logo: "https://cdn.example.test/own-tool.png",
			repoUrl: "https://github.com/glebkudr/shotgun_code",
		},
		{
			_id: SKILL_ID,
			kind: "skill",
			status: "published",
			slug: "pdf-skill",
			name: "PDF skill",
			categories: ["Documents"],
			repoUrl: "https://github.com/ada-lab/pdf-skill.git",
		},
		{
			_id: LIBRARY_ID,
			kind: "component-library",
			status: "published",
			slug: "neat ui",
			name: "Neat UI",
			categories: [],
			logo: " https://cdn.example.test/neat.svg ",
		},
		{
			_id: MCP_ID,
			kind: "mcp",
			status: "published",
			slug: "files-mcp",
			name: "Files MCP",
			categories: ["Files"],
			// Not https: the own logo is skipped, the GitHub owner is used.
			logo: "http://insecure.example.test/files.png",
			repoUrl: "https://www.github.com/files-org/files-mcp/tree/main",
		},
		{
			_id: DRAFT_ID,
			kind: "tool",
			status: "draft",
			slug: "draft-tool",
			name: "Draft tool",
			logo: "https://cdn.example.test/draft.png",
		},
		{
			_id: NO_LOGO_ID,
			kind: "tool",
			status: "published",
			slug: "no-logo",
			name: "No logo",
			repoUrl: "https://gitlab.com/someone/no-logo",
		},
		{
			_id: COMPONENT_ID,
			kind: "component",
			status: "published",
			slug: "button",
			name: "Button",
			logo: "https://cdn.example.test/button.png",
		}
	);
	libraries.splice(0, libraries.length);
});

afterAll(() => {
	setSystemTime();
});

describe("/me/picks signed out", () => {
	it("answers 401 to a read and to a save, and stores nothing", async () => {
		viewer = null;
		expect((await app.request("/me/picks")).status).toBe(401);
		const saved = await put({
			completed: true,
			picks: [{ id: TOOL_ID, kind: "tool" }],
		});
		expect(saved.status).toBe(401);
		expect(libraries).toHaveLength(0);
	});
});

describe("GET /me/picks", () => {
	it("answers no picks and no completedAt for an account that saved none", async () => {
		expect(await getPicks()).toEqual({ completedAt: null, picks: [] });
	});
});

describe("PUT /me/picks", () => {
	it("stores the picks and answers them, as GET does after, as full picks", async () => {
		const response = await put({
			completed: false,
			dropped: [`entry:${NO_LOGO_ID}`],
			picks: [
				{ id: TOOL_ID, kind: "tool" },
				{ id: SKILL_ID, kind: "skill" },
				{ id: LIBRARY_ID, kind: "component-library" },
				{ id: MCP_ID, kind: "mcp" },
				{ id: OUTLET_ID, kind: "outlet" },
			],
			skipped: ["build"],
		});
		expect(response.status).toBe(200);
		const answer = await response.json();
		const picked = T1.toISOString();
		expect(answer).toEqual({
			completedAt: null,
			picks: [
				{
					categories: ["Developer Tools", "Coding Assistants"],
					href: "/tools/shotgun",
					id: TOOL_ID,
					kind: "tool",
					// The maker's logo comes before the entry's own.
					logo: "https://cdn.example.test/maker.png",
					name: "Shotgun",
					pickedAt: picked,
					slug: "shotgun",
					tagline: "Ship the whole repo to a model.",
				},
				{
					categories: ["Documents"],
					href: "/skills/pdf-skill",
					id: SKILL_ID,
					kind: "skill",
					logo: "https://github.com/ada-lab.png?size=96",
					name: "PDF skill",
					pickedAt: picked,
					slug: "pdf-skill",
				},
				{
					categories: [],
					href: "/libraries/neat%20ui",
					id: LIBRARY_ID,
					kind: "component-library",
					logo: "https://cdn.example.test/neat.svg",
					name: "Neat UI",
					pickedAt: picked,
					slug: "neat ui",
				},
				{
					categories: ["Files"],
					href: "/mcp/files-mcp",
					id: MCP_ID,
					kind: "mcp",
					logo: "https://github.com/files-org.png?size=96",
					name: "Files MCP",
					pickedAt: picked,
					slug: "files-mcp",
				},
				{
					categories: [],
					href: "/publishers/the-daily-byte",
					id: OUTLET_ID,
					kind: "outlet",
					logo: "https://cdn.example.test/byte.png",
					name: "The Daily Byte",
					pickedAt: picked,
					slug: "the-daily-byte",
					tagline: "Tech news every morning.",
				},
			],
		});
		expect(await getPicks()).toEqual(answer);
	});

	it("keeps pickedAt of the picks the account had and dates the new ones now", async () => {
		await put({ picks: [{ id: TOOL_ID, kind: "tool" }] });
		setSystemTime(T2);
		await put({
			picks: [
				{ id: SKILL_ID, kind: "skill" },
				{ id: TOOL_ID, kind: "tool" },
			],
		});
		const { picks } = await getPicks();
		expect(picks.map((pick) => [pick.id, pick.pickedAt])).toEqual([
			[SKILL_ID, T2.toISOString()],
			[TOOL_ID, T1.toISOString()],
		]);
	});

	it("replaces the whole set: a pick left out is gone", async () => {
		await put({
			picks: [
				{ id: TOOL_ID, kind: "tool" },
				{ id: OUTLET_ID, kind: "outlet" },
			],
		});
		await put({ picks: [{ id: OUTLET_ID, kind: "outlet" }] });
		const { picks } = await getPicks();
		expect(picks.map((pick) => pick.id)).toEqual([OUTLET_ID]);
		expect(libraries).toHaveLength(1);
	});

	it("sets completedAt the first time completed is true and never moves it", async () => {
		const first = await (await put({ completed: false, picks: [] })).json();
		expect(first.completedAt).toBeNull();

		setSystemTime(T2);
		const done = await (await put({ completed: true, picks: [] })).json();
		expect(done.completedAt).toBe(T2.toISOString());

		setSystemTime(T3);
		await put({ completed: true, picks: [{ id: TOOL_ID, kind: "tool" }] });
		await put({ completed: false, picks: [{ id: TOOL_ID, kind: "tool" }] });
		expect((await getPicks()).completedAt).toBe(T2.toISOString());
	});

	it("drops ids that are no published entry or news outlet with a logo", async () => {
		const response = await put({
			picks: [
				{ id: MISSING_ID, kind: "tool" },
				{ id: "not-an-object-id", kind: "tool" },
				{ id: DRAFT_ID, kind: "tool" },
				{ id: NO_LOGO_ID, kind: "tool" },
				{ id: COMPONENT_ID, kind: "skill" },
				{ id: PLAIN_BRAND_ID, kind: "outlet" },
				// An entry id asked as an outlet, and an outlet id as an entry.
				{ id: TOOL_ID, kind: "outlet" },
				{ id: OUTLET_ID, kind: "tool" },
				{ id: SKILL_ID, kind: "skill" },
				{ id: SKILL_ID, kind: "skill" },
			],
		});
		expect(response.status).toBe(200);
		const { picks } = await response.json();
		expect(picks.map((pick: Doc) => pick.id)).toEqual([SKILL_ID]);
		const stored = libraries[0]?.picks as Doc[];
		expect(stored.map((pick) => pick.id)).toEqual([SKILL_ID]);
	});

	it("leaves out of the answer a stored pick whose entry is gone since", async () => {
		await put({
			picks: [
				{ id: TOOL_ID, kind: "tool" },
				{ id: SKILL_ID, kind: "skill" },
			],
		});
		entries.splice(
			entries.findIndex((entry) => entry._id === TOOL_ID),
			1
		);
		const { picks } = await getPicks();
		expect(picks.map((pick) => pick.id)).toEqual([SKILL_ID]);
	});

	it("keeps each account's picks apart", async () => {
		await put({ picks: [{ id: TOOL_ID, kind: "tool" }] });
		viewer = person("66dc0000000000000000bbbb");
		expect((await getPicks()).picks).toEqual([]);
	});

	it("refuses a body it does not take, and stores nothing", async () => {
		const tooMany = Array.from({ length: 201 }, () => ({
			id: TOOL_ID,
			kind: "tool",
		}));
		for (const body of [
			{},
			{ picks: "tool" },
			{ picks: [{ id: COMPONENT_ID, kind: "component" }] },
			{ picks: [{ id: TOOL_ID }] },
			{ picks: tooMany },
			{ picks: [], skipped: ["later"] },
			{ picks: [], dropped: ["anything"] },
			{ picks: [], completed: "yes" },
		]) {
			expect((await put(body)).status).toBe(400);
		}
		expect(libraries).toHaveLength(0);
	});
});
