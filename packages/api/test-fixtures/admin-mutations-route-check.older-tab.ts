import { beforeEach, describe, expect, it } from "bun:test";
import {
	callAdmin,
	processEntryById,
	resetMocks,
} from "./admin-mutations-route-check.harness.ts";
import {
	findOne,
	ID_BRAND_TWO,
	ID_BULK_DELETE_ENTRY,
	ID_BULK_ENTRY_ONE,
	ID_BULK_ENTRY_TWO,
	ID_COMPONENT,
	ID_COMPONENT_LIBRARY,
	ID_HARD_DELETE_ENTRY,
	ID_NEWS_ONE,
	ID_NEWS_TWO,
	ID_PRIMARY_ENTRY,
	responseDocument,
	responseDocuments,
	state,
	stringField,
	type TestDocument,
} from "./admin-mutations-route-check.store.ts";

// An admin acts from a list that was loaded a while ago: somebody else
// changed, decided, merged or removed the rows since.

const FIRST_PUBLISHED = new Date("2026-01-02T03:04:05.000Z");

function change(rows: TestDocument[], id: string, values: TestDocument) {
	Object.assign(findOne(rows, id) ?? {}, values);
}

async function namesFound(path: string, field: string): Promise<unknown[]> {
	const response = await callAdmin("admin", path, "GET");
	expect(response.status).toBe(200);
	return (await responseDocuments(response)).map((row) => row[field]);
}

beforeEach(resetMocks);

describe("admin API with an older list", () => {
	it("keeps the other texts of a write-up when one is edited", async () => {
		change(state.entries, ID_PRIMARY_ENTRY, {
			body: { limitations: "Written by another admin", overview: "Old" },
		});
		const response = await callAdmin(
			"admin",
			`/entries/${ID_PRIMARY_ENTRY}`,
			"PATCH",
			{ body: { overview: "New" } }
		);
		expect(response.status).toBe(200);
		expect(findOne(state.entries, ID_PRIMARY_ENTRY)?.body).toEqual({
			limitations: "Written by another admin",
			overview: "New",
		});
	});

	it("publishes only the entries that are not public yet", async () => {
		change(state.entries, ID_PRIMARY_ENTRY, {
			publishedAt: FIRST_PUBLISHED,
			status: "published",
		});
		const response = await callAdmin("admin", "/entries/bulk-publish", "POST", {
			ids: [ID_PRIMARY_ENTRY, ID_BULK_ENTRY_ONE],
		});
		expect(response.status).toBe(200);
		expect(findOne(state.entries, ID_PRIMARY_ENTRY)?.publishedAt).toEqual(
			FIRST_PUBLISHED
		);
		const added = findOne(state.entries, ID_BULK_ENTRY_ONE);
		expect(added?.status).toBe("published");
		expect(added?.publishedAt).toBeInstanceOf(Date);
		expect(processEntryById).toHaveBeenCalledTimes(1);
		expect(processEntryById).toHaveBeenCalledWith(ID_BULK_ENTRY_ONE);
	});

	it("sets the publish date when one entry is published, once", async () => {
		const publish = () =>
			callAdmin("admin", `/entries/${ID_PRIMARY_ENTRY}`, "PATCH", {
				status: "published",
			});
		expect((await publish()).status).toBe(200);
		expect(
			findOne(state.entries, ID_PRIMARY_ENTRY)?.publishedAt
		).toBeInstanceOf(Date);
		change(state.entries, ID_PRIMARY_ENTRY, { publishedAt: FIRST_PUBLISHED });
		expect((await publish()).status).toBe(200);
		expect(findOne(state.entries, ID_PRIMARY_ENTRY)?.publishedAt).toEqual(
			FIRST_PUBLISHED
		);
	});

	it("does not publish an entry that was merged into another one", async () => {
		change(state.entries, ID_BULK_ENTRY_TWO, {
			duplicateOf: ID_PRIMARY_ENTRY,
			status: "archived",
		});
		const bulk = await callAdmin("admin", "/entries/bulk-publish", "POST", {
			ids: [ID_BULK_ENTRY_ONE, ID_BULK_ENTRY_TWO],
		});
		expect(bulk.status).toBe(409);
		expect((await responseDocument(bulk)).error).toBe(
			"1 selected entry was merged into another one. Reload the list."
		);
		const single = await callAdmin(
			"admin",
			`/entries/${ID_BULK_ENTRY_TWO}`,
			"PATCH",
			{ status: "published" }
		);
		expect(single.status).toBe(409);
		expect(findOne(state.entries, ID_BULK_ENTRY_ONE)?.status).toBe("draft");
		expect(findOne(state.entries, ID_BULK_ENTRY_TWO)?.status).toBe("archived");
	});

	it("leaves a news repeat archived when it is published in bulk", async () => {
		change(state.news, ID_NEWS_TWO, { status: "archived" });
		const response = await callAdmin("admin", "/news/bulk-publish", "POST", {
			ids: [ID_NEWS_ONE, ID_NEWS_TWO],
		});
		expect(response.status).toBe(200);
		expect(findOne(state.news, ID_NEWS_ONE)?.status).toBe("published");
		expect(findOne(state.news, ID_NEWS_TWO)?.status).toBe("archived");
	});

	it("does not bring a merged story back from an older list", async () => {
		change(state.news, ID_NEWS_TWO, {
			duplicateOf: ID_NEWS_ONE,
			status: "archived",
		});
		const edit = (id: string, values: TestDocument) =>
			callAdmin("admin", `/news/${id}`, "PATCH", values);
		for (const status of ["published", "draft"]) {
			const refused = await edit(ID_NEWS_TWO, { status });
			expect(refused.status).toBe(409);
			expect((await responseDocument(refused)).error).toBe(
				"This story was merged into another one. Reload the list."
			);
			expect(findOne(state.news, ID_NEWS_TWO)?.status).toBe("archived");
		}
		const kept = await edit(ID_NEWS_ONE, { status: "published" });
		expect(kept.status).toBe(200);
		expect(findOne(state.news, ID_NEWS_ONE)?.status).toBe("published");
	});

	it("does not reject a claim that was approved already", async () => {
		change(state.brandClaims, "claim-reject", { status: "approved" });
		const decided = await callAdmin(
			"admin",
			"/brand-claims/claim-reject/reject"
		);
		expect(decided.status).toBe(409);
		expect(findOne(state.brandClaims, "claim-reject")?.status).toBe("approved");
		const missing = await callAdmin("admin", "/brand-claims/no-claim/reject");
		expect(missing.status).toBe(404);
	});

	it("names the publisher of each claim, also when it was deleted", async () => {
		change(state.brands, String(state.brands[0]?._id), {
			slug: "primary-publisher",
		});
		state.brands = state.brands.filter((brand) => brand._id !== ID_BRAND_TWO);
		const claims = await responseDocuments(
			await callAdmin("admin", "/brand-claims", "GET")
		);
		expect(findOne(claims, "claim-primary")).toMatchObject({
			brandName: "Primary Publisher",
			brandSlug: "primary-publisher",
		});
		expect(findOne(claims, "claim-reject")).toMatchObject({
			brandName: null,
			brandSlug: null,
		});
	});

	it("saves an entry without a repo or docs link and removes one", async () => {
		const created = await callAdmin("admin", "/entries", "POST", {
			docsUrl: "",
			homepageUrl: "https://no-links.example.test",
			kind: "tool",
			name: "No links",
			repoUrl: "",
			slug: "no-links",
			tagline: "Has a website only.",
		});
		expect(created.status).toBe(201);
		const id = stringField(await responseDocument(created), "_id");
		expect(findOne(state.entries, id)?.repoUrl).toBeUndefined();
		expect(findOne(state.entries, id)?.docsUrl).toBeUndefined();

		change(state.entries, id, { repoUrl: "https://code.example.test/old" });
		const cleared = await callAdmin("admin", `/entries/${id}`, "PATCH", {
			repoUrl: "",
		});
		expect(cleared.status).toBe(200);
		expect(findOne(state.entries, id)?.repoUrl).toBeUndefined();
		const wrong = await callAdmin("admin", `/entries/${id}`, "PATCH", {
			repoUrl: "not a link",
		});
		expect(wrong.status).toBe(400);
	});

	it("searches entries, news and users for the text as it was typed", async () => {
		state.users.push({
			_id: "user-plus",
			email: "first+news@example.test",
			role: "user",
		});
		expect(await namesFound("/entries?q=PRIMARY.example", "name")).toEqual([
			"Primary Tool",
		]);
		expect(await namesFound("/entries?q=primary.tool", "name")).toEqual([]);
		expect(await namesFound("/news?q=second", "title")).toEqual([
			"Second News Item",
		]);
		expect(
			await namesFound(`/users?q=${encodeURIComponent("first+news")}`, "email")
		).toEqual(["first+news@example.test"]);
		for (const list of ["entries", "news", "users"]) {
			expect(await namesFound(`/${list}?q=(`, "_id")).toEqual([]);
		}
	});

	it("does not delete a sponsored entry in bulk and removes a library whole", async () => {
		const refused = await callAdmin(
			"admin",
			"/entries/bulk-hard-delete",
			"POST",
			{ ids: [ID_BULK_DELETE_ENTRY, ID_HARD_DELETE_ENTRY] }
		);
		expect(refused.status).toBe(409);
		expect(findOne(state.entries, ID_BULK_DELETE_ENTRY)).toBeDefined();
		expect(findOne(state.sponsorships, "sponsor-entry-one")).toBeDefined();

		const deleted = await callAdmin(
			"admin",
			"/entries/bulk-hard-delete",
			"POST",
			{ ids: [ID_COMPONENT_LIBRARY] }
		);
		expect(deleted.status).toBe(200);
		expect(findOne(state.entries, ID_COMPONENT_LIBRARY)).toBeUndefined();
		expect(findOne(state.entries, ID_COMPONENT)).toBeUndefined();
	});
});
