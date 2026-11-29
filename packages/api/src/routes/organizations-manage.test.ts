import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Context, Next } from "hono";
import type { AppEnv } from "../types.ts";

// Team library reads and deletes, organization logos and private tools.
// Storage, the database, the auth API and the public write budget are
// stubbed, so nothing leaves the process.
const ORG = "org-1";
const PUBLIC_URL = "https://cdn.example.test";
const NEW_LOGO_KEY = /^org-logos\/org-1\/[0-9a-f-]{36}\.png$/;

let currentUser: AppEnv["Variables"]["user"] = null;
let membership: { role: string } | null = null;
let storedOrg: { logo?: string } | null = null;
let memberQueries: Record<string, unknown>[] = [];

const storageEnv: Record<string, string | undefined> = {};
let storageCalls: { command: string; input: Record<string, unknown> }[] = [];
let failPut: Error | null = null;

class PutObjectCommand {
	readonly input: Record<string, unknown>;
	constructor(input: Record<string, unknown>) {
		this.input = input;
	}
}
class DeleteObjectCommand {
	readonly input: Record<string, unknown>;
	constructor(input: Record<string, unknown>) {
		this.input = input;
	}
}
class S3Client {
	send(command: PutObjectCommand | DeleteObjectCommand) {
		const name = command instanceof PutObjectCommand ? "put" : "delete";
		storageCalls.push({ command: name, input: command.input });
		return name === "put" && failPut
			? Promise.reject(failPut)
			: Promise.resolve({});
	}
}

const updateOrganization = mock(
	(_request: { body: { data: { logo: string }; organizationId: string } }) =>
		Promise.resolve({})
);

let saves: Record<string, unknown>[] = [];
let deletedSave: Record<string, unknown> | null = null;
const Save = {
	find: mock((_filter: Record<string, unknown>) => {
		const chain = {
			lean: () => Promise.resolve(saves),
			limit: () => chain,
			populate: () => chain,
			select: () => chain,
			sort: () => chain,
		};
		return chain;
	}),
	findOneAndDelete: mock((_filter: Record<string, unknown>) =>
		Promise.resolve(deletedSave)
	),
};

let tools: Record<string, unknown>[] = [];
let storedTool: Record<string, unknown> | null = null;
let claimedTool: Record<string, unknown> | null = null;
let deletedTool: Record<string, unknown> | null = null;
const OrgTool = {
	find: mock((_filter: Record<string, unknown>) => ({
		sort: () => ({ lean: () => Promise.resolve(tools) }),
	})),
	findOne: mock((_filter: Record<string, unknown>) => ({
		lean: () => Promise.resolve(storedTool),
	})),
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

mock.module("../middleware/guards.ts", () => ({
	requireUserMiddleware: () => async (context: Context<AppEnv>, next: Next) => {
		if (!currentUser) {
			return context.json({ error: "Unauthorized" }, 401);
		}
		context.set("user", currentUser);
		await next();
	},
}));
mock.module("../lib/public-writes.ts", () => ({
	PublicWriteLimitError,
	submitPublicTool,
}));
mock.module("@aws-sdk/client-s3", () => ({
	DeleteObjectCommand,
	PutObjectCommand,
	S3Client,
}));
mock.module("@updatenight/env/server", () => ({ env: storageEnv }));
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
					return Promise.resolve(storedOrg);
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
	for (const key of Object.keys(storageEnv)) {
		delete storageEnv[key];
	}
	Object.assign(storageEnv, {
		R2_ACCOUNT_ID: "account",
		R2_ACCESS_KEY_ID: "access-key",
		R2_SECRET_ACCESS_KEY: "secret-key",
		R2_BUCKET: "bucket",
		R2_PUBLIC_URL: PUBLIC_URL,
	});
	storageCalls = [];
	failPut = null;
	saves = [];
	deletedSave = { _id: "save-1" };
	tools = [];
	storedTool = null;
	claimedTool = { _id: "tool-1" };
	deletedTool = { _id: "tool-1" };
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

function logoForm(type = "image/png", size = 16) {
	const extension = type.split("/")[1]?.replace("jpeg", "jpg");
	const form = new FormData();
	// Bun reads the type of an uploaded part from its file name.
	form.set(
		"logo",
		new File([new Uint8Array(size)], `logo.${extension}`, { type })
	);
	return form;
}

describe("organization membership", () => {
	it("refuses a user who is not a member on every route before any read", async () => {
		membership = null;
		for (const [method, path] of [
			["GET", "/library"],
			["DELETE", "/library/save-1"],
			["GET", "/library/check?entryId=e"],
			["POST", "/logo"],
			["DELETE", "/logo"],
			["GET", "/tools"],
			["DELETE", "/tools/tool-1"],
			["POST", "/tools/tool-1/submit"],
		] as const) {
			expect((await request(method, path)).status).toBe(403);
		}
		expect(memberQueries.every((query) => query.userId === "user-1")).toBe(
			true
		);
		expect(Save.find).not.toHaveBeenCalled();
		expect(OrgTool.find).not.toHaveBeenCalled();
		expect(storageCalls).toEqual([]);
	});

	it("requires a signed-in user", async () => {
		currentUser = null;
		expect((await request("GET", "/library")).status).toBe(401);
		expect(memberQueries).toEqual([]);
	});
});

describe("team library", () => {
	it("lists the saves of this organization only", async () => {
		saves = [{ _id: "save-1" }];
		const response = await request("GET", "/library");

		expect(await response.json()).toEqual(saves);
		expect(Save.find.mock.calls[0]?.[0]).toEqual({ organizationId: ORG });
	});

	it("lets a member delete only saves they added, and an admin any save", async () => {
		await request("DELETE", "/library/save-1");
		expect(Save.findOneAndDelete.mock.calls[0]?.[0]).toEqual({
			_id: "save-1",
			organizationId: ORG,
			userId: "user-1",
		});

		membership = { role: "admin" };
		await request("DELETE", "/library/save-1");
		expect(Save.findOneAndDelete.mock.calls[1]?.[0]).toEqual({
			_id: "save-1",
			organizationId: ORG,
		});
	});

	it("answers 404 when there is no such save to delete", async () => {
		deletedSave = null;
		expect((await request("DELETE", "/library/save-1")).status).toBe(404);
	});

	it("reports whether an entry is in the team library", async () => {
		saves = [{ _id: "save-9" }];
		const saved = await request("GET", "/library/check?entryId=entry-1");
		expect(await saved.json()).toEqual({ saved: true, saveId: "save-9" });
		expect(Save.find.mock.calls[0]?.[0]).toEqual({
			organizationId: ORG,
			entryId: "entry-1",
		});

		saves = [];
		const missing = await request("GET", "/library/check?entryId=entry-2");
		expect(await missing.json()).toEqual({ saved: false });
	});
});

describe("organization logo", () => {
	it("is for owners and admins only", async () => {
		const upload = await request("POST", "/logo", logoForm());
		const removal = await request("DELETE", "/logo");

		expect(upload.status).toBe(403);
		expect(removal.status).toBe(403);
		expect(storageCalls).toEqual([]);
		expect(updateOrganization).not.toHaveBeenCalled();
	});

	it("answers 503 without storage and refuses wrong or oversized files", async () => {
		membership = { role: "owner" };
		storageEnv.R2_PUBLIC_URL = undefined;
		expect((await request("POST", "/logo", logoForm())).status).toBe(503);

		storageEnv.R2_PUBLIC_URL = PUBLIC_URL;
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
		expect(storageCalls).toEqual([]);
	});

	it("stores the logo in the folder of the organization and removes its old one", async () => {
		membership = { role: "admin" };
		storedOrg = { logo: `${PUBLIC_URL}/org-logos/${ORG}/old.png` };
		const response = await request("POST", "/logo", logoForm());
		const { logo } = (await response.json()) as { logo: string };

		expect(response.status).toBe(200);
		expect(storageCalls.map((call) => call.command)).toEqual(["put", "delete"]);
		expect(String(storageCalls[0]?.input.Key)).toMatch(NEW_LOGO_KEY);
		expect(storageCalls[1]?.input).toEqual({
			Bucket: "bucket",
			Key: `org-logos/${ORG}/old.png`,
		});
		expect(logo).toBe(`${PUBLIC_URL}/${storageCalls[0]?.input.Key}`);
		expect(updateOrganization.mock.calls[0]?.[0].body).toEqual({
			organizationId: ORG,
			data: { logo },
		});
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
			storageCalls = [];
			expect((await request("POST", "/logo", logoForm())).status).toBe(200);
			expect(storageCalls.map((call) => call.command)).toEqual(["put"]);

			storageCalls = [];
			expect((await request("DELETE", "/logo")).status).toBe(200);
			expect(storageCalls).toEqual([]);
		}
	});

	it("answers 502 without the storage error text and keeps the old logo", async () => {
		membership = { role: "owner" };
		failPut = new Error("AccessDenied for account 1234");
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
		expect(storageCalls).toEqual([
			{
				command: "delete",
				input: { Bucket: "bucket", Key: `org-logos/${ORG}/current.png` },
			},
		]);
		expect(updateOrganization.mock.calls[0]?.[0].body).toEqual({
			organizationId: ORG,
			data: { logo: "" },
		});
	});
});

describe("private tools", () => {
	it("lists the tools of this organization", async () => {
		tools = [{ _id: "tool-1" }];
		const response = await request("GET", "/tools");

		expect(await response.json()).toEqual(tools);
		expect(OrgTool.find.mock.calls[0]?.[0]).toEqual({ orgId: ORG });
	});

	it("deletes a tool of this organization only", async () => {
		expect((await request("DELETE", "/tools/tool-1")).status).toBe(200);
		expect(OrgTool.findOneAndDelete.mock.calls[0]?.[0]).toEqual({
			_id: "tool-1",
			orgId: ORG,
		});

		deletedTool = null;
		expect((await request("DELETE", "/tools/tool-2")).status).toBe(404);
	});
});

describe("public submission of a private tool", () => {
	const tool = {
		_id: "tool-1",
		name: "Org Tool",
		ogImage: "https://cdn.example.test/tool.png",
		orgId: ORG,
		submittedPublicly: false,
		tagline: "A team tool",
		url: "https://tool.example.test",
	};

	it("answers 404 for a tool of another organization", async () => {
		const response = await request("POST", "/tools/tool-1/submit");

		expect(response.status).toBe(404);
		expect(OrgTool.findOne.mock.calls[0]?.[0]).toEqual({
			_id: "tool-1",
			orgId: ORG,
		});
		expect(submitPublicTool).not.toHaveBeenCalled();
	});

	it("submits once: an earlier or a racing submission answers 409", async () => {
		storedTool = { ...tool, submittedPublicly: true };
		expect((await request("POST", "/tools/tool-1/submit")).status).toBe(409);

		storedTool = tool;
		claimedTool = null;
		expect((await request("POST", "/tools/tool-1/submit")).status).toBe(409);
		expect(submitPublicTool).not.toHaveBeenCalled();
	});

	it("claims the tool, then submits its URL and metadata for the member", async () => {
		storedTool = tool;
		const response = await request("POST", "/tools/tool-1/submit");

		expect(await response.json()).toEqual({ ok: true });
		expect(OrgTool.findOneAndUpdate.mock.calls[0]).toEqual([
			{ _id: "tool-1", orgId: ORG, submittedPublicly: { $ne: true } },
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
		const response = await request("POST", "/tools/tool-1/submit");

		expect(response.status).toBe(429);
		expect(OrgTool.updateOne.mock.calls[0]).toEqual([
			{ _id: "tool-1", orgId: ORG },
			{ $set: { submittedPublicly: false } },
		]);
	});

	it("releases the claim on any other failure too", async () => {
		storedTool = tool;
		submitFailure = new Error("database down");
		const response = await request("POST", "/tools/tool-1/submit");

		expect(response.status).toBe(500);
		expect(OrgTool.updateOne).toHaveBeenCalledTimes(1);
	});
});
