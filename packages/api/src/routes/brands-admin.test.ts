import { beforeEach, describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import {
	fakeStorage,
	fileForm,
	STORAGE_PUBLIC_URL as PUBLIC_URL,
} from "../../test-fixtures/fake-storage.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// Publisher lookups, claim edge cases and the admin brand routes, behind the
// real role guard. Storage, the database and the settings are stubbed.
const BRAND_ID = "brand-1";
const NEW_LOGO_KEY = /^brand-logos\/brand-1\/[0-9a-f-]{36}\.png$/;

let viewer: AppEnv["Variables"]["user"] = null;
let membership: { role: string } | null = null;
let storedBrand: Record<string, unknown> | null = null;
let brandCalls: Record<string, unknown[][]> = {};
let claimCalls: Record<string, unknown[][]> = {};
let pendingClaim: Record<string, unknown> | null = null;

function record(
	log: Record<string, unknown[][]>,
	key: string,
	args: unknown[]
) {
	log[key] = [...(log[key] ?? []), args];
}

const Brand = {
	create: (...args: unknown[]) => {
		record(brandCalls, "create", args);
		return Promise.resolve({ _id: "brand-new", ...(args[0] as object) });
	},
	findById: (...args: unknown[]) => {
		record(brandCalls, "findById", args);
		return fakeQuery(storedBrand);
	},
	findByIdAndUpdate: (...args: unknown[]) => {
		record(brandCalls, "findByIdAndUpdate", args);
		return Promise.resolve(storedBrand);
	},
	findOne: (...args: unknown[]) => {
		record(brandCalls, "findOne", args);
		return fakeQuery(storedBrand);
	},
	deleteOne: (...args: unknown[]) => {
		record(brandCalls, "deleteOne", args);
		return Promise.resolve({ deletedCount: 1 });
	},
	findOneAndUpdate: (...args: unknown[]) => {
		record(brandCalls, "findOneAndUpdate", args);
		return Promise.resolve(storedBrand);
	},
};
const BrandClaim = {
	create: (...args: unknown[]) => {
		record(claimCalls, "create", args);
		return Promise.resolve(args[0]);
	},
	find: () => fakeQuery([]),
	findOne: (...args: unknown[]) => {
		record(claimCalls, "findOne", args);
		return Promise.resolve(pendingClaim);
	},
};
let entryQuery: QueryLog & { filter?: unknown } = {};
const Entry = {
	find: (filter: unknown) => {
		entryQuery.filter = filter;
		return fakeQuery([{ name: "Tool" }], entryQuery);
	},
	updateMany: (...args: unknown[]) => {
		entryUpdates.push(args);
		return Promise.resolve({ modifiedCount: 0 });
	},
};

// Every write to the news stories and to the entries.
let storyUpdates: unknown[][] = [];
let entryUpdates: unknown[][] = [];
const News = {
	updateMany: (...args: unknown[]) => {
		storyUpdates.push(args);
		return Promise.resolve({ modifiedCount: 0 });
	},
};

const storage = fakeStorage();
mock.module("@aws-sdk/client-s3", () => storage.s3Module);
mock.module("@updatenight/env/server", () => ({ env: storage.env }));
mock.module("@updatenight/db", () => ({
	Brand,
	BrandClaim,
	client: {
		db: () => ({
			collection: () => ({ findOne: () => Promise.resolve(membership) }),
		}),
	},
	connectMongo: () => Promise.resolve(),
	Entry,
	News,
}));

const { brands } = await import("./brands.ts");
const { ENTRY_LIST_FIELDS } = await import("../lib/entry-list-query.ts");

const app = appWithViewer("/brands", brands, () => viewer);

const admin = {
	id: "admin-1",
	email: "admin@example.test",
	role: "admin",
} as AppEnv["Variables"]["user"];
const member = {
	id: "user-1",
	email: "user@example.test",
	role: "user",
} as AppEnv["Variables"]["user"];

beforeEach(() => {
	viewer = null;
	membership = null;
	storedBrand = { _id: BRAND_ID, slug: "acme", name: "Acme" };
	brandCalls = {};
	storyUpdates = [];
	entryUpdates = [];
	claimCalls = {};
	pendingClaim = null;
	entryQuery = {};
	storage.reset();
});

function send(method: string, path: string, body?: unknown) {
	return app.request(`/brands${path}`, jsonInit(method, body));
}

const logoForm = (type?: string, size?: number) => fileForm("logo", type, size);

function upload(form: FormData) {
	return app.request("/brands/acme/logo", { method: "POST", body: form });
}

describe("public brand lookups", () => {
	it("finds a brand by id and answers 404 for an unknown one", async () => {
		const response = await send("GET", "/by-id/brand-1");
		expect(await response.json()).toEqual(storedBrand);
		expect(brandCalls.findById?.[0]).toEqual(["brand-1"]);

		storedBrand = null;
		expect((await send("GET", "/by-id/missing")).status).toBe(404);
	});

	it("lists only published entries of a brand with the list fields, newest first", async () => {
		const response = await send("GET", "/acme/entries");

		expect(response.status).toBe(200);
		expect(entryQuery).toEqual({
			filter: { brandId: BRAND_ID, status: "published" },
			select: ENTRY_LIST_FIELDS,
			sort: { publishedAt: -1 },
		});

		storedBrand = null;
		expect((await send("GET", "/missing/entries")).status).toBe(404);
		expect((await send("GET", "/missing")).status).toBe(404);
	});
});

describe("publisher claims", () => {
	it("needs an organization id and a bounded note", async () => {
		viewer = member;
		membership = { role: "owner" };
		for (const body of [
			{},
			{ orgId: 7 },
			{ orgId: "o".repeat(201) },
			{ orgId: "org-1", note: 5 },
			{ orgId: "org-1", note: "n".repeat(2001) },
		]) {
			expect((await send("POST", "/acme/claim", body)).status).toBe(400);
		}
		const notJson = await app.request("/brands/acme/claim", {
			method: "POST",
			body: "not json",
		});
		expect(notJson.status).toBe(400);
		expect(claimCalls.create).toBeUndefined();
	});

	it("answers 404 for an unknown brand and 409 for a brand already owned", async () => {
		viewer = member;
		membership = { role: "admin" };
		storedBrand = null;
		expect(
			(await send("POST", "/missing/claim", { orgId: "org-1" })).status
		).toBe(404);

		storedBrand = { _id: BRAND_ID, slug: "acme", orgId: "org-9" };
		expect((await send("POST", "/acme/claim", { orgId: "org-1" })).status).toBe(
			409
		);
		expect(claimCalls.create).toBeUndefined();
	});

	it("stores a blank note as no note", async () => {
		viewer = member;
		membership = { role: "owner" };
		const response = await send("POST", "/acme/claim", {
			orgId: "org-1",
			note: "   ",
		});

		expect(response.status).toBe(201);
		expect(claimCalls.create?.[0]?.[0]).toEqual({
			brandId: BRAND_ID,
			orgId: "org-1",
			userId: "user-1",
			note: undefined,
		});
	});
});

describe("admin brand routes", () => {
	it("refuse visitors with 401 and users with 403 before any write", async () => {
		for (const [user, status] of [
			[null, 401],
			[member, 403],
		] as const) {
			viewer = user;
			expect(
				(await send("POST", "", { name: "New", slug: "new" })).status
			).toBe(status);
			expect((await send("PATCH", "/acme", { name: "X" })).status).toBe(status);
			expect((await send("DELETE", "/acme")).status).toBe(status);
			expect((await upload(logoForm())).status).toBe(status);
		}
		expect(brandCalls.create).toBeUndefined();
		expect(brandCalls.findOneAndUpdate).toBeUndefined();
		expect(brandCalls.deleteOne).toBeUndefined();
		expect(storyUpdates).toEqual([]);
		expect(storage.calls).toEqual([]);
	});

	it("creates a brand with blank URLs left out, and refuses a taken or bad slug", async () => {
		viewer = admin;
		storedBrand = null;
		const created = await send("POST", "", {
			name: "New",
			slug: "new-brand",
			website: "",
			logo: "",
		});

		expect(created.status).toBe(201);
		expect(brandCalls.create?.[0]?.[0]).toEqual({
			name: "New",
			slug: "new-brand",
		});

		expect(
			(await send("POST", "", { name: "Bad", slug: "Bad Slug" })).status
		).toBe(400);
		storedBrand = { _id: BRAND_ID, slug: "new-brand" };
		expect(
			(await send("POST", "", { name: "New", slug: "new-brand" })).status
		).toBe(409);
		expect(brandCalls.create).toHaveLength(1);
	});

	it("updates a brand by slug and answers 404 for an unknown one", async () => {
		viewer = admin;
		const response = await send("PATCH", "/acme", {
			description: null,
			verified: true,
			website: "",
		});

		expect(response.status).toBe(200);
		expect(brandCalls.findOneAndUpdate?.[0]).toEqual([
			{ slug: "acme" },
			{ $set: { description: null, verified: true } },
			{ new: true },
		]);

		expect((await send("PATCH", "/acme", { logo: "not a url" })).status).toBe(
			400
		);
		storedBrand = null;
		expect((await send("PATCH", "/gone", { name: "X" })).status).toBe(404);
	});

	it("deletes a brand by slug and answers 404 for an unknown one", async () => {
		viewer = admin;
		expect(await (await send("DELETE", "/acme")).json()).toEqual({ ok: true });
		expect(brandCalls.findOne?.[0]).toEqual([{ slug: "acme" }]);
		// Its news stories lose the outlet and its entries the maker, and only
		// the brand found is deleted.
		// brands.outlets.test.ts checks the order and the stories themselves.
		const unlinked = [
			[{ brandId: { $in: [BRAND_ID] } }, { $unset: { brandId: 1 } }],
		];
		expect(storyUpdates).toEqual(unlinked);
		expect(entryUpdates).toEqual(unlinked);
		expect(brandCalls.deleteOne).toEqual([[{ _id: BRAND_ID }]]);

		storedBrand = null;
		expect((await send("DELETE", "/gone")).status).toBe(404);
		expect(storyUpdates).toHaveLength(1);
		expect(entryUpdates).toHaveLength(1);
		expect(brandCalls.deleteOne).toHaveLength(1);
	});
});

describe("brand logo upload", () => {
	it("answers 503 without storage and 404 for an unknown brand", async () => {
		viewer = admin;
		storage.env.R2_BUCKET = undefined;
		expect((await upload(logoForm())).status).toBe(503);

		storage.env.R2_BUCKET = "bucket";
		storedBrand = null;
		expect((await upload(logoForm())).status).toBe(404);
		expect(storage.calls).toEqual([]);
	});

	it("refuses a missing file, a wrong type and a file over 2 MB", async () => {
		viewer = admin;
		expect((await upload(new FormData())).status).toBe(400);
		expect((await upload(logoForm("image/svg+xml"))).status).toBe(400);
		expect(
			(await upload(logoForm("image/png", 2 * 1024 * 1024 + 1))).status
		).toBe(400);
		expect(storage.calls).toEqual([]);
	});

	it("stores the logo in the folder of the brand and removes its old one", async () => {
		viewer = admin;
		storedBrand = {
			_id: BRAND_ID,
			slug: "acme",
			logo: `${PUBLIC_URL}/brand-logos/${BRAND_ID}/old.png`,
		};
		const response = await upload(logoForm());
		const { logo } = (await response.json()) as { logo: string };

		storage.expectReplaced(NEW_LOGO_KEY, `brand-logos/${BRAND_ID}/old.png`);
		expect(brandCalls.findByIdAndUpdate?.[0]).toEqual([
			BRAND_ID,
			{ $set: { logo } },
		]);
	});

	it("never deletes a stored file outside the brand logo folder", async () => {
		viewer = admin;
		for (const key of [
			"avatars/user-2/photo.png",
			"org-logos/org-1/logo.png",
			"brand-logos-other/logo.png",
		]) {
			storedBrand = {
				_id: BRAND_ID,
				slug: "acme",
				logo: `${PUBLIC_URL}/${key}`,
			};
			storage.calls = [];
			expect((await upload(logoForm())).status).toBe(200);
			expect(storage.commands()).toEqual(["put"]);
		}
	});

	it("answers 502 without the storage error text and keeps the old logo", async () => {
		viewer = admin;
		storage.failPut = new Error("AccessDenied for account 1234");
		const response = await upload(logoForm());

		expect(response.status).toBe(502);
		expect(await response.text()).not.toContain("1234");
		expect(brandCalls.findByIdAndUpdate).toBeUndefined();
	});
});
