import { beforeEach, describe, expect, it, mock } from "bun:test";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";

// An edit that gives an entry or a publisher a slug another one has: the
// admin reads what is wrong, and any other database error stays an error.

const ID = "0123456789abcdef01234567";
const SLUG_INDEX = { kind: 1, slug: 1 };

const duplicateKey = (keyPattern: Record<string, 1>) =>
	Object.assign(new Error("E11000 duplicate key error"), {
		code: 11_000,
		keyPattern,
	});
const refuse = (error: Error) => () => Promise.reject(error);

const updateEntry = mock((): Promise<unknown> => Promise.resolve(null));
const updateBrand = mock((): Promise<unknown> => Promise.resolve(null));
const audit = mock(() => Promise.resolve({}));

mock.module("@updatenight/db", () => ({
	AuditLog: { create: audit },
	Brand: {
		base: { isValidObjectId: () => true },
		findByIdAndUpdate: updateBrand,
	},
	Entry: {
		findById: () =>
			Promise.resolve({ _id: ID, kind: "app", slug: "old", status: "draft" }),
		findByIdAndUpdate: updateEntry,
	},
}));

const { adminEntries } = await import("./admin-entries.ts");
const { adminBrands } = await import("./admin-brands.ts");

const viewer = () => ({
	id: "admin-test-user",
	email: "admin@example.test",
	role: "admin",
});
const entries = appWithViewer("/admin", adminEntries, viewer);
const brands = appWithViewer("/admin", adminBrands, viewer);
const editEntry = () =>
	entries.request(
		`/admin/entries/${ID}`,
		jsonInit("PATCH", { slug: "taken-slug" })
	);
const editBrand = () =>
	brands.request(
		`/admin/brands/${ID}`,
		jsonInit("PATCH", { slug: "taken-slug" })
	);

beforeEach(() => {
	audit.mockClear();
});

describe("a slug another one has", () => {
	it("is named in the edit of an entry", async () => {
		updateEntry.mockImplementationOnce(refuse(duplicateKey(SLUG_INDEX)));
		const response = await editEntry();

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: "An entry with this kind and slug already exists",
		});
		expect(audit).not.toHaveBeenCalled();
	});

	it("is named in the edit of a publisher", async () => {
		updateBrand.mockImplementationOnce(refuse(duplicateKey({ slug: 1 })));
		const response = await editBrand();

		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({ error: "Slug already exists" });
		expect(audit).not.toHaveBeenCalled();
	});

	it("is not blamed for another database error", async () => {
		updateEntry.mockImplementationOnce(refuse(duplicateKey({ dedupeKeys: 1 })));
		expect((await editEntry()).status).toBe(500);

		updateEntry.mockImplementationOnce(refuse(new Error("connection lost")));
		expect((await editEntry()).status).toBe(500);

		updateBrand.mockImplementationOnce(refuse(new Error("connection lost")));
		expect((await editBrand()).status).toBe(500);
	});
});
