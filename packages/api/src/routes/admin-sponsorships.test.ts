import { beforeEach, describe, expect, it, mock } from "bun:test";

// The list of the sponsorships and the tool of one
// (admin-mutations-route-check covers approving and cancelling).
const PLACE_ID = "1".repeat(24);
const ENTRY_ID = "a".repeat(24);
const OTHER_ENTRY_ID = "b".repeat(24);
let rows: Record<string, unknown>[] = [];
let publishedEntry: Record<string, unknown> | null = null;

const updateOne = mock(
	async (_filter: Record<string, unknown>, _update: Record<string, unknown>) =>
		undefined
);
const findEntries = mock((_filter: Record<string, unknown>) => ({
	lean: async () => [{ _id: ENTRY_ID, name: "Vector" }],
}));
const syncSponsoredEntry = mock(async (_entryId: unknown) => undefined);

mock.module("@updatenight/db", () => ({
	Entry: {
		find: findEntries,
		findOne: () => ({
			select: () => ({ lean: async () => publishedEntry }),
		}),
	},
	Sponsorship: {
		find: () => ({ sort: () => ({ lean: async () => rows }) }),
		findById: (id: string) => ({
			lean: async () => rows.find((row) => row._id === id) ?? null,
		}),
		updateOne,
	},
}));
mock.module("@updatenight/payments/sponsored-entries", () => ({
	syncSponsoredEntry,
}));

const { adminSponsorships } = await import("./admin-sponsorships.ts");

beforeEach(() => {
	rows = [];
	publishedEntry = { kind: "tool" };
	mock.clearAllMocks();
});

function link(entryId: unknown, id = PLACE_ID): Response | Promise<Response> {
	return adminSponsorships.request(`/sponsorships/${id}/entry`, {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ entryId }),
	});
}

function place(fields: Record<string, unknown>) {
	rows = [{ _id: PLACE_ID, slot: "starter", status: "active", ...fields }];
}

describe("the list of the sponsorships", () => {
	it("names the linked tool, and asks for no name without one", async () => {
		rows = [
			{ _id: PLACE_ID, entryId: ENTRY_ID },
			{ _id: "2".repeat(24), entryId: OTHER_ENTRY_ID },
			{ _id: "3".repeat(24) },
		];
		const list = await adminSponsorships.request("/sponsorships");
		expect(await list.json()).toEqual([
			{ _id: PLACE_ID, entryId: ENTRY_ID, entryName: "Vector" },
			{ _id: "2".repeat(24), entryId: OTHER_ENTRY_ID },
			{ _id: "3".repeat(24) },
		]);

		findEntries.mockClear();
		place({});
		await adminSponsorships.request("/sponsorships");
		expect(findEntries).not.toHaveBeenCalled();
	});
});

describe("linking the tool of a sponsorship", () => {
	it("stores it, and brings the old and the new entry in line", async () => {
		place({ entryId: OTHER_ENTRY_ID, kind: "tool" });
		const response = await link(ENTRY_ID);

		expect(response.status).toBe(200);
		expect(updateOne).toHaveBeenCalledWith(
			{ _id: PLACE_ID },
			{ $set: { entryId: ENTRY_ID, kind: "tool" } }
		);
		expect(syncSponsoredEntry.mock.calls).toEqual([
			[OTHER_ENTRY_ID],
			[ENTRY_ID],
		]);
	});

	it("refuses what the place can not show", async () => {
		const refused = async (status: number, entryId: unknown = ENTRY_ID) =>
			expect((await link(entryId)).status).toBe(status);

		await refused(404);
		place({});
		await refused(400, "not-an-id");
		await refused(400, { $ne: null });
		expect((await link(ENTRY_ID, "sponsor-one")).status).toBe(400);
		place({ slot: "platinum" });
		await refused(400);
		place({ slot: "deal-hero" });
		await refused(400);
		place({ status: "canceled" });
		await refused(409);
		place({ kind: "skill" });
		await refused(400);
		place({});
		publishedEntry = null;
		await refused(404);

		expect(updateOne).not.toHaveBeenCalled();
		expect(syncSponsoredEntry).not.toHaveBeenCalled();
	});
});
