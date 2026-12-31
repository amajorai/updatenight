import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../test-fixtures/memory-model.ts";
import { appWithViewer, jsonInit } from "../../test-fixtures/test-app.ts";

// The entries of a publisher an admin deletes lose their maker, so the next
// maker run links them again instead of leaving them on a page that is gone.

const GONE = "0123456789abcdef01234567";
const KEPT = "0123456789abcdef01234568";

const entryRows: Doc[] = [];
const brandRows: Doc[] = [];
const entries = memoryModel(entryRows);
const brands = memoryModel(brandRows);
const updateMany = mock(entries.updateMany);

mock.module("@updatenight/db", () => ({
	Brand: {
		...brands,
		base: { isValidObjectId: () => true },
		findByIdAndDelete: (id: string) => brands.deleteOne({ _id: id }),
	},
	connectMongo: () => Promise.resolve(),
	Entry: { ...entries, updateMany },
	News: memoryModel([]),
}));

const { adminBrands } = await import("./admin-brands.ts");
const { unlinkEntriesOf } = await import("../lib/entry-maker-unlink.ts");

const app = appWithViewer("/admin", adminBrands, () => ({
	id: "admin-test-user",
	email: "admin@example.test",
	role: "admin",
}));

beforeEach(() => {
	updateMany.mockClear();
	entryRows.splice(
		0,
		entryRows.length,
		{ _id: "entry-1", brandId: GONE },
		{ _id: "entry-2", brandId: KEPT }
	);
	brandRows.splice(0, brandRows.length, { _id: GONE }, { _id: KEPT });
});

const expectUnlinked = () => {
	expect(brandRows).toEqual([{ _id: KEPT }]);
	expect(entryRows).toEqual([
		{ _id: "entry-1" },
		{ _id: "entry-2", brandId: KEPT },
	]);
};

describe("the entries of a publisher an admin deletes", () => {
	it("lose their maker in the delete of one publisher", async () => {
		const response = await app.request(
			`/admin/brands/${GONE}`,
			jsonInit("DELETE")
		);

		expect(response.status).toBe(200);
		expectUnlinked();
	});

	it("lose their maker in the bulk delete", async () => {
		const response = await app.request(
			"/admin/brands/bulk-delete",
			jsonInit("POST", { ids: [GONE] })
		);

		expect(response.status).toBe(200);
		expectUnlinked();
	});

	it("are left alone when no publisher is named", async () => {
		await unlinkEntriesOf([]);
		await unlinkEntriesOf([undefined, null]);

		expect(updateMany).not.toHaveBeenCalled();
	});
});
