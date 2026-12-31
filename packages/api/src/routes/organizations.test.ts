import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { signedInGuards } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

const originalFetch = globalThis.fetch;
const previewHtml = `
	<meta property="og:title" content="Org Tool">
	<meta property="og:description" content="A useful team tool">
	<meta property="og:image" content="https://cdn.example.test/org-tool.png">
`;
const ENTRY = "64b7f0c2a1b2c3d4e5f60711";
const SAVE = "64b7f0c2a1b2c3d4e5f60712";
let currentUser: AppEnv["Variables"]["user"] = {
	id: "member-user",
	email: "member@example.test",
};
let membership: { role: string } | null = { role: "member" };
let duplicateSave: Record<string, unknown> | null = null;
let updatedSave: Record<string, unknown> | null = null;

const findMembership = mock(() => membership);
const findSaveByEntry = mock(() => duplicateSave);
const createSave = mock((save: Record<string, unknown>) => save);
const findSaveAndUpdate = mock(() => updatedSave);
const directFetch = Object.assign(
	mock((..._args: Parameters<typeof fetch>) =>
		Promise.resolve(new Response(previewHtml, { status: 200 }))
	),
	{ preconnect: originalFetch.preconnect }
);
const fetchPreview = mock((value: string) => {
	if (value.includes("private.example.test")) {
		return Promise.reject(new Error("Preview destination is not public"));
	}
	return Promise.resolve(previewHtml);
});
const findOrgTool = mock(() => null);
const createOrgTool = mock((tool: Record<string, unknown>) => tool);

const Save = {
	create: createSave,
	findOne: findSaveByEntry,
	findOneAndUpdate: findSaveAndUpdate,
};

mock.module("../middleware/guards.ts", () => signedInGuards(() => currentUser));
mock.module("@updatenight/db", () => ({
	client: {
		db: () => ({
			collection: () => ({ findOne: findMembership }),
		}),
	},
	OrgTool: { create: createOrgTool, findOne: findOrgTool },
	Save,
}));
const preview = await import("@updatenight/api/preview");
mock.module("@updatenight/api/preview", () => ({ ...preview, fetchPreview }));

const { organizations } = await import("./organizations.ts");

beforeEach(() => {
	globalThis.fetch = directFetch;
	currentUser = { id: "member-user", email: "member@example.test" };
	membership = { role: "member" };
	duplicateSave = null;
	updatedSave = { _id: SAVE, note: "Updated" };
	findMembership.mockClear();
	findSaveByEntry.mockClear();
	createSave.mockClear();
	findSaveAndUpdate.mockClear();
	directFetch.mockClear();
	fetchPreview.mockClear();
	findOrgTool.mockClear();
	createOrgTool.mockClear();
});

afterEach(() => {
	globalThis.fetch = originalFetch;
	mock.clearAllMocks();
});

describe("organization library access", () => {
	it("adds a catalog entry to the signed-in member's team library", async () => {
		const response = await organizations.request("/org-1/library", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ entryId: ENTRY, tags: ["agents"] }),
		});

		expect(response.status).toBe(201);
		expect(findMembership).toHaveBeenCalledWith({
			organizationId: "org-1",
			userId: "member-user",
		});
		expect(findSaveByEntry).toHaveBeenCalledWith({
			organizationId: "org-1",
			entryId: ENTRY,
		});
		expect(createSave).toHaveBeenCalledWith({
			entryId: ENTRY,
			organizationId: "org-1",
			tags: ["agents"],
			userId: "member-user",
		});
	});

	it("rejects duplicate entries without inserting another team save", async () => {
		duplicateSave = { _id: "existing-save" };
		const response = await organizations.request("/org-1/library", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ entryId: ENTRY }),
		});

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({ error: "Already in team library" });
		expect(createSave).not.toHaveBeenCalled();
	});

	it("denies users who are not members before reading the team library", async () => {
		membership = null;
		const response = await organizations.request("/org-1/library", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ entryId: ENTRY }),
		});

		expect(response.status).toBe(403);
		expect(findSaveByEntry).not.toHaveBeenCalled();
		expect(createSave).not.toHaveBeenCalled();
	});

	it("limits member edits to saves they added", async () => {
		updatedSave = null;
		const response = await organizations.request(`/org-1/library/${SAVE}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ note: "Change" }),
		});

		expect(response.status).toBe(404);
		expect(findSaveAndUpdate).toHaveBeenCalledWith(
			{
				_id: SAVE,
				organizationId: "org-1",
				userId: "member-user",
			},
			{ note: "Change" },
			{ new: true }
		);
	});

	it("lets organization admins edit any save in their organization", async () => {
		membership = { role: "admin" };
		const response = await organizations.request(`/org-1/library/${SAVE}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ note: "Reviewed" }),
		});

		expect(response.status).toBe(200);
		expect(findSaveAndUpdate).toHaveBeenCalledWith(
			{ _id: SAVE, organizationId: "org-1" },
			{ note: "Reviewed" },
			{ new: true }
		);
	});

	it("answers a wrong id without asking the database", async () => {
		const send = (method: string, path: string, body: object) =>
			organizations.request(`/org-1/library${path}`, {
				method,
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});

		expect((await send("POST", "", { entryId: "entry-1" })).status).toBe(400);
		expect((await send("PATCH", "/save-1", { note: "Hi" })).status).toBe(404);
		expect(findSaveByEntry).not.toHaveBeenCalled();
		expect(createSave).not.toHaveBeenCalled();
		expect(findSaveAndUpdate).not.toHaveBeenCalled();
	});

	it("creates organization tools using safe public metadata previews", async () => {
		const response = await organizations.request("/org-1/tools", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ url: "https://tool.example.test" }),
		});

		expect(response.status).toBe(201);
		expect(fetchPreview).toHaveBeenCalledWith("https://tool.example.test");
		expect(createOrgTool).toHaveBeenCalledWith({
			orgId: "org-1",
			url: "https://tool.example.test",
			name: "Org Tool",
			tagline: "A useful team tool",
			ogImage: "https://cdn.example.test/org-tool.png",
			ownedByOrg: false,
		});
		expect(directFetch).not.toHaveBeenCalled();
	});

	it("does not issue a raw network request for private organization tool URLs", async () => {
		const response = await organizations.request("/org-1/tools", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ url: "https://private.example.test" }),
		});

		expect(response.status).toBe(201);
		expect(fetchPreview).toHaveBeenCalledWith("https://private.example.test");
		expect(directFetch).not.toHaveBeenCalled();
	});
});
