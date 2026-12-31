import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import mongoose from "mongoose";
import {
	fakeStorage,
	fileForm,
	STORAGE_PUBLIC_URL as PUBLIC_URL,
} from "../../test-fixtures/fake-storage.ts";
import { signedInGuards } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Team library reads and deletes, organization logos and private tools.
// Storage, the database, the auth API and the public write budget are
// stubbed, so nothing leaves the process.
const ORG = "org-1";
const ENTRY = "64b7f0c2a1b2c3d4e5f60711";
const SAVE = "64b7f0c2a1b2c3d4e5f60712";
const TOOL = "64b7f0c2a1b2c3d4e5f60713";
const NEW_LOGO_KEY = /^org-logos\/org-1\/[0-9a-f-]{36}\.png$/;

let currentUser: AppEnv["Variables"]["user"] = null;
let membership: { role: string } | null = null;
let storedOrg: { _id?: unknown; logo?: string } | null = null;
// Finds the stored team by the `_id` it has, in the shape it has it. Teams
// made by better-auth have an ObjectId there and no `id`.
const findTeam = (filter: Record<string, unknown>) => {
	const id = storedOrg?._id ?? ORG;
	const parts = (filter.$or ?? []) as { _id?: { $in: unknown[] } }[];
	const asked = parts.flatMap((part) => part._id?.$in ?? []);
	const found = asked.some(
		(one) => typeof one === typeof id && String(one) === String(id)
	);
	return found ? storedOrg : null;
};
let memberQueries: Record<string, unknown>[] = [];

const storage = fakeStorage();
mock.module("@aws-sdk/client-s3", () => storage.s3Module);
mock.module("@updatenight/env/server", () => ({ env: storage.env }));

const updateOrganization = mock(
	(_request: { body: { data: { logo: string }; organizationId: string } }) =>
		Promise.resolve({})
);

let saves: Record<string, unknown>[] = [];
let savesQuery: QueryLog = {};
let deletedSave: Record<string, unknown> | null = null;
const Save = {
	find: mock((_filter: Record<string, unknown>) =>
		fakeQuery(() => saves, savesQuery)
	),
	findOneAndDelete: mock((_filter: Record<string, unknown>) =>
		Promise.resolve(deletedSave)
	),
};

let tools: Record<string, unknown>[] = [];
let storedTool: Record<string, unknown> | null = null;
let claimedTool: Record<string, unknown> | null = null;
let deletedTool: Record<string, unknown> | null = null;
const OrgTool = {
	find: mock((_filter: Record<string, unknown>) => fakeQuery(() => tools)),
	findOne: mock((_filter: Record<string, unknown>) =>
		fakeQuery(() => storedTool)
	),
	findOneAndDelete: mock((_filter: Record<string, unknown>) =>
		Promise.resolve(deletedTool)
	),
	findOneAndUpdate: mock((_filter: Record<string, unknown>, _update: unknown) =>
		Promise.resolve(claimedTool)
	),
	updateOne: mock((_filter: Record<string, unknown>, _update: unknown) =>
		Promise.resolve({})
	),
};

class PublicWriteLimitError extends Error {}
let submitFailure: Error | null = null;
const submitPublicTool = mock(
	(_tool: Record<string, unknown>, _userId: string, _orgId: string) =>
		submitFailure ? Promise.reject(submitFailure) : Promise.resolve()
);

mock.module("../middleware/guards.ts", () => signedInGuards(() => currentUser));
mock.module("../lib/public-writes.ts", () => ({
	PublicWriteLimitError,
	submitPublicTool,
}));
mock.module("@updatenight/auth", () => ({
	auth: { api: { updateOrganization } },
}));
mock.module("@updatenight/db", () => ({
	client: {
		db: () => ({
			collection: (name: string) => ({
				findOne: (filter: Record<string, unknown>) => {
					if (name === "member") {
						memberQueries.push(filter);
						return Promise.resolve(membership);
					}
					return Promise.resolve(findTeam(filter));
				},
			}),
		}),
	},
	OrgTool,
	Save,
}));

const { organizations } = await import("./organizations.ts");

beforeEach(() => {
	currentUser = { id: "user-1", email: "user@example.test" };
	membership = { role: "member" };
	storedOrg = null;
	memberQueries = [];
	storage.reset();
	saves = [];
	savesQuery = {};
	deletedSave = { _id: SAVE };
	tools = [];
	storedTool = null;
	claimedTool = { _id: TOOL };
	deletedTool = { _id: TOOL };
	submitFailure = null;
	for (const fn of [
		updateOrganization,
		Save.find,
		Save.findOneAndDelete,
		OrgTool.find,
		OrgTool.findOne,
		OrgTool.findOneAndDelete,
		OrgTool.findOneAndUpdate,
		OrgTool.updateOne,
		submitPublicTool,
	]) {
		fn.mockClear();
	}
});

function request(method: string, path: string, body?: FormData) {
	return organizations.request(`/${ORG}${path}`, { method, body });
}

const logoForm = (type?: string, size?: number) => fileForm("logo", type, size);

describe("organization membership", () => {
	it("refuses a user who is not a member on every route before any read", async () => {
		membership = null;
		for (const [method, path] of [
			["GET", "/library"],
			["DELETE", `/library/${SAVE}`],
			["GET", "/library/check?entryId=e"],
			["POST", "/logo"],
			["DELETE", "/logo"],
			["GET", "/tools"],
			["DELETE", `/tools/${TOOL}`],
			["POST", `/tools/${TOOL}/submit`],
		] as const) {
			expect((await request(method, path)).status).toBe(403);
		}
		expect(memberQueries.every((query) => query.userId === "user-1")).toBe(
			true
		);
		expect(Save.find).not.toHaveBeenCalled();
		expect(OrgTool.find).not.toHaveBeenCalled();
		expect(storage.calls).toEqual([]);
	});

	it("answers a member's wrong id without asking the database", async () => {
		for (const [method, path, status] of [
			["DELETE", "/library/save-1", 404],
			["GET", "/library/check?entryId=entry-1", 400],
			["GET", "/library/check", 400],
			["DELETE", "/tools/tool-1", 404],
			["POST", "/tools/tool-1/submit", 404],
		] as const) {
			expect((await request(method, path)).status).toBe(status);
		}
		for (const read of [
			Save.find,
			Save.findOneAndDelete,
			OrgTool.findOne,
			OrgTool.findOneAndDelete,
		]) {
			expect(read).not.toHaveBeenCalled();
		}
	});

	it("requires a signed-in user", async () => {
		currentUser = null;
		expect((await request("GET", "/library")).status).toBe(401);
		expect(memberQueries).toEqual([]);
	});
});

describe("team library", () => {
	it("lists the saves of this organization only", async () => {
		saves = [{ _id: SAVE }];
		const response = await request("GET", "/library");

		expect(await response.json()).toEqual(saves);
		expect(Save.find.mock.calls[0]?.[0]).toEqual({ organizationId: ORG });
	});

	it("fills in published entries only and keeps the save of any other", async () => {
		saves = [
			{ _id: SAVE, entryId: { _id: "entry-1", name: "Live tool" } },
			{ _id: "save-2", entryId: null },
		];
		const response = await request("GET", "/library");

		expect(savesQuery.populate).toEqual({
			path: "entryId",
			match: { status: "published" },
		});
		// The save without its entry is still listed, so it can be removed.
		expect(await response.json()).toEqual(saves);
	});

	it("lets a member delete only saves they added, and an admin any save", async () => {
		await request("DELETE", `/library/${SAVE}`);
		expect(Save.findOneAndDelete.mock.calls[0]?.[0]).toEqual({
			_id: SAVE,
			organizationId: ORG,
			userId: "user-1",
		});

		membership = { role: "admin" };
		await request("DELETE", `/library/${SAVE}`);
		expect(Save.findOneAndDelete.mock.calls[1]?.[0]).toEqual({
			_id: SAVE,
			organizationId: ORG,
		});
	});

	it("answers 404 when there is no such save to delete", async () => {
		deletedSave = null;
		expect((await request("DELETE", `/library/${SAVE}`)).status).toBe(404);
	});

	it("reports whether an entry is in the team library", async () => {
		saves = [{ _id: "save-9" }];
		const saved = await request("GET", `/library/check?entryId=${ENTRY}`);
		expect(await saved.json()).toEqual({ saved: true, saveId: "save-9" });
		expect(Save.find.mock.calls[0]?.[0]).toEqual({
			organizationId: ORG,
			entryId: ENTRY,
		});

		saves = [];
		const missing = await request("GET", `/library/check?entryId=${ENTRY}`);
		expect(await missing.json()).toEqual({ saved: false });
	});
});

describe("organization logo", () => {
	it("is for owners and admins only", async () => {
		const upload = await request("POST", "/logo", logoForm());
		const removal = await request("DELETE", "/logo");

		expect(upload.status).toBe(403);
		expect(removal.status).toBe(403);
		expect(storage.calls).toEqual([]);
		expect(updateOrganization).not.toHaveBeenCalled();
	});

	it("answers 503 without storage and refuses wrong or oversized files", async () => {
		membership = { role: "owner" };
		storage.env.R2_PUBLIC_URL = undefined;
		expect((await request("POST", "/logo", logoForm())).status).toBe(503);

		storage.env.R2_PUBLIC_URL = PUBLIC_URL;
		expect((await request("POST", "/logo", new FormData())).status).toBe(400);
		expect(
			(await request("POST", "/logo", logoForm("image/svg+xml"))).status
		).toBe(400);
		expect(
			(
				await request(
					"POST",
					"/logo",
					logoForm("image/png", 5 * 1024 * 1024 + 1)
				)
			).status
		).toBe(400);
		expect(storage.calls).toEqual([]);
	});

	it("stores the logo in the folder of the organization and removes its old one", async () => {
		membership = { role: "admin" };
		storedOrg = { logo: `${PUBLIC_URL}/org-logos/${ORG}/old.png` };
		const response = await request("POST", "/logo", logoForm());
		const { logo } = (await response.json()) as { logo: string };

		expect(response.status).toBe(200);
		const key = storage.expectReplaced(
			NEW_LOGO_KEY,
			`org-logos/${ORG}/old.png`
		);
		expect(logo).toBe(`${PUBLIC_URL}/${key}`);
		expect(updateOrganization.mock.calls[0]?.[0].body).toEqual({
			organizationId: ORG,
			data: { logo },
		});
	});

	it("removes the old file of a team that better-auth made", async () => {
		const teamId = "a".repeat(24);
		const old = `org-logos/${teamId}/old.png`;
		membership = { role: "owner" };
		storedOrg = {
			_id: new mongoose.Types.ObjectId(teamId),
			logo: `${PUBLIC_URL}/${old}`,
		};
		const send = (method: string, body?: FormData) =>
			organizations.request(`/${teamId}/logo`, { method, body });

		expect((await send("POST", logoForm())).status).toBe(200);
		expect(storage.commands()).toEqual(["put", "delete"]);
		expect(storage.calls[1]?.input).toEqual(storage.object(old));

		storage.calls = [];
		expect((await send("DELETE")).status).toBe(200);
		storage.expectDeletedOnly(old);
	});

	it("keeps the old file while the team still shows it", async () => {
		membership = { role: "owner" };
		storedOrg = { logo: `${PUBLIC_URL}/org-logos/${ORG}/old.png` };
		for (const [method, sent] of [
			["POST", ["put"]],
			["DELETE", []],
		] as const) {
			storage.calls = [];
			updateOrganization.mockImplementationOnce(() =>
				Promise.reject(new Error("the update failed"))
			);
			const body = method === "POST" ? logoForm() : undefined;
			expect((await request(method, "/logo", body)).status).toBe(500);
			expect(storage.commands()).toEqual([...sent]);
		}
	});

	it("never deletes a stored file outside the folder of the organization", async () => {
		// The logo field can be set to any URL through the organization API.
		membership = { role: "owner" };
		for (const key of [
			"org-logos/org-2/logo.png",
			"org-logos/org-1-other/logo.png",
			"avatars/user-2/photo.png",
		]) {
			storedOrg = { logo: `${PUBLIC_URL}/${key}` };
			storage.calls = [];
			expect((await request("POST", "/logo", logoForm())).status).toBe(200);
			expect(storage.commands()).toEqual(["put"]);

			storage.calls = [];
			expect((await request("DELETE", "/logo")).status).toBe(200);
			expect(storage.calls).toEqual([]);
		}
	});

	it("answers 502 without the storage error text and keeps the old logo", async () => {
		membership = { role: "owner" };
		storage.failPut = new Error("AccessDenied for account 1234");
		const response = await request("POST", "/logo", logoForm());
		const text = await response.text();

		expect(response.status).toBe(502);
		expect(text).not.toContain("1234");
		expect(updateOrganization).not.toHaveBeenCalled();
	});

	it("removes a stored logo of the organization and clears the field", async () => {
		membership = { role: "owner" };
		storedOrg = { logo: `${PUBLIC_URL}/org-logos/${ORG}/current.png` };
		const response = await request("DELETE", "/logo");

		expect(await response.json()).toEqual({ ok: true });
		storage.expectDeletedOnly(`org-logos/${ORG}/current.png`);
		expect(updateOrganization.mock.calls[0]?.[0].body).toEqual({
			organizationId: ORG,
			data: { logo: "" },
		});
	});
});

describe("private tools", () => {
	it("lists the tools of this organization", async () => {
		tools = [{ _id: TOOL }];
		const response = await request("GET", "/tools");

		expect(await response.json()).toEqual(tools);
		expect(OrgTool.find.mock.calls[0]?.[0]).toEqual({ orgId: ORG });
	});

	it("deletes a tool of this organization only", async () => {
		expect((await request("DELETE", `/tools/${TOOL}`)).status).toBe(200);
		expect(OrgTool.findOneAndDelete.mock.calls[0]?.[0]).toEqual({
			_id: TOOL,
			orgId: ORG,
		});

		deletedTool = null;
		expect((await request("DELETE", `/tools/${TOOL}`)).status).toBe(404);
	});
});

describe("public submission of a private tool", () => {
	const tool = {
		_id: TOOL,
		name: "Org Tool",
		ogImage: "https://cdn.example.test/tool.png",
		orgId: ORG,
		submittedPublicly: false,
		tagline: "A team tool",
		url: "https://tool.example.test",
	};

	it("answers 404 for a tool of another organization", async () => {
		const response = await request("POST", `/tools/${TOOL}/submit`);

		expect(response.status).toBe(404);
		expect(OrgTool.findOne.mock.calls[0]?.[0]).toEqual({
			_id: TOOL,
			orgId: ORG,
		});
		expect(submitPublicTool).not.toHaveBeenCalled();
	});

	it("submits once: an earlier or a racing submission answers 409", async () => {
		storedTool = { ...tool, submittedPublicly: true };
		expect((await request("POST", `/tools/${TOOL}/submit`)).status).toBe(409);

		storedTool = tool;
		claimedTool = null;
		expect((await request("POST", `/tools/${TOOL}/submit`)).status).toBe(409);
		expect(submitPublicTool).not.toHaveBeenCalled();
	});

	it("claims the tool, then submits its URL and metadata for the member", async () => {
		storedTool = tool;
		const response = await request("POST", `/tools/${TOOL}/submit`);

		expect(await response.json()).toEqual({ ok: true });
		expect(OrgTool.findOneAndUpdate.mock.calls[0]).toEqual([
			{ _id: TOOL, orgId: ORG, submittedPublicly: { $ne: true } },
			{ $set: { submittedPublicly: true } },
		]);
		const [submitted, userId, orgId] = submitPublicTool.mock.calls[0] ?? [];
		expect(submitted?.url).toBe(tool.url);
		expect(userId).toBe("user-1");
		expect(orgId).toBe(ORG);
	});

	it("releases the claim and answers 429 when the public budget is spent", async () => {
		storedTool = tool;
		submitFailure = new PublicWriteLimitError("Too many submissions");
		const response = await request("POST", `/tools/${TOOL}/submit`);

		expect(response.status).toBe(429);
		expect(OrgTool.updateOne.mock.calls[0]).toEqual([
			{ _id: TOOL, orgId: ORG },
			{ $set: { submittedPublicly: false } },
		]);
	});

	it("releases the claim on any other failure too", async () => {
		storedTool = tool;
		submitFailure = new Error("database down");
		const response = await request("POST", `/tools/${TOOL}/submit`);

		expect(response.status).toBe(500);
		expect(OrgTool.updateOne).toHaveBeenCalledTimes(1);
	});
});
