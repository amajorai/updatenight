import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { ImportProjectsResult } from "@updatenight/types/profile-import";
import { fakeBudgetDatabase } from "../../test-fixtures/public-write-budgets.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// POST /profile/import/projects: the projects a member picked from an import.

type Viewer = AppEnv["Variables"]["user"];
interface Row {
	demoUrl?: string;
	ownerId: string;
	sourceUrl?: string;
	title: string;
}

const budgets = fakeBudgetDatabase();
let rows: Row[] = [];
let hasProfile = true;
const createProject = mock((row: Row) => {
	rows.push(row);
	return Promise.resolve({ _id: { toString: () => "project-1" } });
});
const findProjects = mock((filter: { ownerId: string }) => ({
	select: () => ({
		lean: async () => rows.filter((row) => row.ownerId === filter.ownerId),
	}),
}));

mock.module("@updatenight/db", () => ({
	BuilderProfile: {
		findOne: () => ({
			lean: async () =>
				hasProfile
					? { displayName: "Ada", handle: "ada-builds", isPublic: true }
					: null,
		}),
	},
	connectMongo: budgets.connectMongo,
	ShowcaseProject: { create: createProject, find: findProjects },
	View: budgets.View,
}));

const { profileImportProjectRoutes } = await import(
	"./profile-import-projects.ts"
);

const session: { viewer: Viewer } = { viewer: null };
const app = appWithViewer(
	"/community",
	profileImportProjectRoutes,
	() => session.viewer
);

function add(projects: unknown[]) {
	return app.request(
		"/community/profile/import/projects",
		jsonInit("POST", { projects })
	);
}

async function statesOf(projects: unknown[]) {
	const response = await add(projects);
	expect(response.status).toBe(200);
	return ((await response.json()) as ImportProjectsResult).states;
}

function project(title: string, links: Partial<Row> = {}) {
	return {
		category: "Open source",
		description: "An engine",
		tagline: "An engine",
		tags: [],
		title,
		type: "open-source",
		...links,
	};
}

beforeEach(() => {
	budgets.reset();
	rows = [];
	hasProfile = true;
	session.viewer = {
		id: "user-1",
		email: "ada@example.test",
		name: "Ada",
	} as Viewer;
	createProject.mockClear();
	findProjects.mockClear();
});

describe("POST /profile/import/projects", () => {
	it("refuses a visitor and a member without a public profile", async () => {
		session.viewer = null;
		expect((await add([project("Engine")])).status).toBe(401);
		session.viewer = { id: "user-1", email: "", name: "" } as Viewer;
		hasProfile = false;
		expect((await add([project("Engine")])).status).toBe(409);
		expect(createProject).not.toHaveBeenCalled();
		expect(budgets.counts.size).toBe(0);
	});

	it("adds them to the signed-in member's own page", async () => {
		const sent = { ...project("Engine"), ownerId: "user-2" };
		expect(await statesOf([sent])).toEqual(["added"]);
		expect(createProject.mock.calls[0]?.[0]).toMatchObject({
			ownerHandle: "ada-builds",
			ownerId: "user-1",
			ownerName: "Ada",
			title: "Engine",
		});
	});

	it("adds nothing twice when the request is sent again", async () => {
		const chosen = [
			project("Engine", { sourceUrl: "https://github.com/ada/engine" }),
			project("Notes", { demoUrl: "https://notes.example/" }),
		];
		expect(await statesOf(chosen)).toEqual(["added", "added"]);
		expect(await statesOf(chosen)).toEqual(["existing", "existing"]);
		expect(createProject).toHaveBeenCalledTimes(2);
	});

	it("knows a project by its link in any spelling, or by its name", async () => {
		rows = [
			{
				ownerId: "user-1",
				sourceUrl: "https://github.com/ada/engine",
				title: "The engine",
			},
			{ ownerId: "user-2", title: "Notes" },
		];
		expect(
			await statesOf([
				project("engine", { sourceUrl: "https://www.github.com/Ada/engine/" }),
				project("THE ENGINE"),
				project("Notes"),
			])
		).toEqual(["existing", "existing", "added"]);
	});

	it("keeps two repositories that name the same site apart", async () => {
		const demoUrl = "https://ada.example/";
		expect(
			await statesOf([
				project("One", { demoUrl, sourceUrl: "https://github.com/ada/one" }),
				project("Two", { demoUrl, sourceUrl: "https://github.com/ada/two" }),
			])
		).toEqual(["added", "added"]);
	});

	it("shares the hourly project budget and says what is left for later", async () => {
		const ten = Array.from({ length: 10 }, (_, at) => project(`First ${at}`));
		expect(await statesOf(ten.slice(0, 9))).toEqual(new Array(9).fill("added"));
		expect(
			await statesOf([project("Tenth"), project("Eleventh"), project("Tenth")])
		).toEqual(["added", "later", "existing"]);
		expect(createProject).toHaveBeenCalledTimes(10);
	});

	it("takes one to ten valid projects", async () => {
		const eleven = Array.from({ length: 11 }, (_, at) => project(`P${at}`));
		const bodies = [
			[],
			eleven,
			[{ ...project("Engine"), tagline: "" }],
			[project("Engine", { sourceUrl: "javascript:alert(1)" })],
		];
		for (const body of bodies) {
			expect((await add(body)).status).toBe(400);
		}
		expect(createProject).not.toHaveBeenCalled();
	});
});
