import { beforeEach, describe, expect, it } from "bun:test";
import {
	callAdmin,
	embedEntry,
	processEntryById,
	resetMocks,
} from "./admin-mutations-route-check.harness.ts";
import { Entry } from "./admin-mutations-route-check.models.ts";
import {
	ID_BRAND_ONE,
	ID_BULK_DELETE_ENTRY,
	ID_BULK_ENTRY_ONE,
	ID_BULK_ENTRY_TWO,
	ID_COMPONENT,
	ID_COMPONENT_LIBRARY,
	ID_HARD_DELETE_ENTRY,
	ID_NEWS_ONE,
	ID_PRIMARY_ENTRY,
	responseDocument,
	responseDocuments,
	state,
	stringField,
} from "./admin-mutations-route-check.store.ts";

beforeEach(resetMocks);

describe("admin API mutation workflows", () => {
	it("creates, updates, processes, and archives entries with boundary checks", async () => {
		const denied = await callAdmin("editor", "/entries", "POST", {
			kind: "tool",
			slug: "editor-entry",
			name: "Editor Entry",
			tagline: "Should be denied.",
			homepageUrl: "https://editor.example.test",
		});
		expect(denied.status).toBe(403);
		expect(Entry.create).not.toHaveBeenCalled();

		const invalid = await callAdmin("admin", "/entries", "POST", {
			kind: "tool",
			slug: "invalid-entry",
			name: "Invalid Entry",
			tagline: "Bad protocol.",
			homepageUrl: "javascript:alert(1)",
		});
		expect(invalid.status).toBe(400);
		expect(Entry.create).not.toHaveBeenCalled();

		const created = await callAdmin("admin", "/entries", "POST", {
			kind: "tool",
			slug: "created-tool",
			name: "Created Tool",
			tagline: "Created through the API route.",
			homepageUrl: "https://created.example.test",
			categories: ["testing"],
			tags: ["admin"],
			status: "draft",
		});
		expect(created.status).toBe(201);
		const entry = await responseDocument(created);
		const entryId = stringField(entry, "_id");
		expect(state.entries).toContainEqual(
			expect.objectContaining({
				_id: entryId,
				name: "Created Tool",
				source: { kind: "manual" },
				status: "draft",
			})
		);
		expect(state.audit).toContainEqual({
			action: "entry.create",
			actorId: "route-test-admin",
			targetId: entryId,
		});

		const updated = await callAdmin("admin", `/entries/${entryId}`, "PATCH", {
			name: "Published Tool",
			status: "published",
		});
		expect(updated.status).toBe(200);
		expect(state.entries).toContainEqual(
			expect.objectContaining({
				_id: entryId,
				name: "Published Tool",
				status: "published",
			})
		);
		expect(embedEntry).toHaveBeenCalledWith(
			expect.objectContaining({ _id: entryId, name: "Published Tool" })
		);
		expect(state.audit.at(-1)).toMatchObject({
			action: "entry.update",
			actorId: "route-test-admin",
			targetId: entryId,
		});

		const processed = await callAdmin("admin", `/entries/${entryId}/process`);
		expect(processed.status).toBe(200);
		expect(await processed.json()).toEqual({ ok: true });
		expect(processEntryById).toHaveBeenCalledWith(entryId);

		const archived = await callAdmin("admin", `/entries/${entryId}`, "DELETE");
		expect(archived.status).toBe(200);
		expect(state.entries.find((item) => item._id === entryId)?.status).toBe(
			"archived"
		);
		expect(state.audit.at(-1)).toMatchObject({
			action: "entry.archive",
			targetId: entryId,
		});

		// Its sponsorship is still running, so the entry has to stay.
		const refused = await callAdmin(
			"admin",
			`/entries/${ID_HARD_DELETE_ENTRY}/hard`,
			"DELETE"
		);
		expect(refused.status).toBe(409);
		expect(
			state.entries.some((item) => item._id === ID_HARD_DELETE_ENTRY)
		).toBe(true);
		const sponsorship = state.sponsorships.find(
			(item) => item._id === "sponsor-entry-one"
		);
		expect(sponsorship?.status).toBe("active");
		Object.assign(sponsorship ?? {}, { status: "canceled" });

		const hardDeleted = await callAdmin(
			"admin",
			`/entries/${ID_HARD_DELETE_ENTRY}/hard`,
			"DELETE"
		);
		expect(hardDeleted.status).toBe(200);
		expect(
			state.entries.some((item) => item._id === ID_HARD_DELETE_ENTRY)
		).toBe(false);
		expect(
			state.saves.some((save) => save.entryId === ID_HARD_DELETE_ENTRY)
		).toBe(false);
		expect(
			state.sponsorships.some(
				(sponsorship) => sponsorship.entryId === ID_HARD_DELETE_ENTRY
			)
		).toBe(false);
		expect(
			state.news.find((item) => item._id === ID_NEWS_ONE)?.entries
		).toEqual([ID_BULK_DELETE_ENTRY]);
		expect(state.audit.at(-1)).toMatchObject({
			action: "entry.delete",
			targetId: ID_HARD_DELETE_ENTRY,
		});
	});

	it("applies entry bulk publish, process, archive cascades, and hard deletion", async () => {
		const invalid = await callAdmin("admin", "/entries/bulk-publish", "POST", {
			ids: [123],
		});
		expect(invalid.status).toBe(400);
		expect(Entry.updateMany).not.toHaveBeenCalled();

		const published = await callAdmin(
			"admin",
			"/entries/bulk-publish",
			"POST",
			{
				ids: [ID_BULK_ENTRY_ONE, ID_BULK_ENTRY_TWO],
			}
		);
		expect(published.status).toBe(200);
		expect(
			state.entries.filter((item) =>
				[ID_BULK_ENTRY_ONE, ID_BULK_ENTRY_TWO].includes(String(item._id))
			)
		).toEqual([
			expect.objectContaining({ status: "published" }),
			expect.objectContaining({ status: "published" }),
		]);
		expect(processEntryById).toHaveBeenCalledWith(ID_BULK_ENTRY_ONE);
		expect(processEntryById).toHaveBeenCalledWith(ID_BULK_ENTRY_TWO);

		const processed = await callAdmin(
			"admin",
			"/entries/bulk-process",
			"POST",
			{
				ids: [ID_PRIMARY_ENTRY, ID_BULK_ENTRY_ONE],
			}
		);
		expect(processed.status).toBe(200);
		expect(processEntryById).toHaveBeenCalledWith(ID_PRIMARY_ENTRY);

		const archived = await callAdmin("admin", "/entries/bulk-archive", "POST", {
			ids: [ID_COMPONENT_LIBRARY],
		});
		expect(archived.status).toBe(200);
		expect(
			state.entries.find((item) => item._id === ID_COMPONENT_LIBRARY)?.status
		).toBe("archived");
		expect(
			state.entries.find((item) => item._id === ID_COMPONENT)?.status
		).toBe("archived");

		const hardDeleted = await callAdmin(
			"admin",
			"/entries/bulk-hard-delete",
			"POST",
			{ ids: [ID_BULK_DELETE_ENTRY] }
		);
		expect(hardDeleted.status).toBe(200);
		expect(
			state.entries.some((item) => item._id === ID_BULK_DELETE_ENTRY)
		).toBe(false);
		expect(
			state.saves.some((save) => save.entryId === ID_BULK_DELETE_ENTRY)
		).toBe(false);
		expect(
			state.news.find((item) => item._id === ID_NEWS_ONE)?.entries
		).toEqual([ID_HARD_DELETE_ENTRY]);
	});

	it("serves the admin table records with their related publisher data", async () => {
		const entries = await callAdmin("admin", "/entries?status=draft", "GET");
		expect(entries.status).toBe(200);
		const entryRows = await responseDocuments(entries);
		expect(entryRows.length).toBeGreaterThan(0);
		expect(entryRows.every((entry) => entry.status === "draft")).toBe(true);

		const news = await callAdmin("admin", "/news", "GET");
		expect(news.status).toBe(200);
		expect(await responseDocuments(news)).toHaveLength(2);

		const claims = await callAdmin("admin", "/brand-claims", "GET");
		expect(claims.status).toBe(200);
		const claimRows = await responseDocuments(claims);
		expect(claimRows).toContainEqual(
			expect.objectContaining({
				_id: "claim-primary",
				brand: expect.objectContaining({
					_id: ID_BRAND_ONE,
					name: "Primary Publisher",
				}),
			})
		);

		const brands = await callAdmin("admin", "/brands", "GET");
		expect(brands.status).toBe(200);
		expect(await responseDocuments(brands)).toContainEqual(
			expect.objectContaining({ _id: ID_BRAND_ONE, entryCount: 1 })
		);

		const sponsorships = await callAdmin("admin", "/sponsorships", "GET");
		expect(sponsorships.status).toBe(200);
		expect(await responseDocuments(sponsorships)).toHaveLength(3);
	});

	it("resolves and dismisses update requests only for existing requests", async () => {
		const listed = await callAdmin(
			"admin",
			`/entries/${ID_PRIMARY_ENTRY}/update-requests`,
			"GET"
		);
		expect(listed.status).toBe(200);
		expect(await responseDocuments(listed)).toHaveLength(2);

		const resolved = await callAdmin(
			"admin",
			`/entries/${ID_PRIMARY_ENTRY}/update-requests/update-request-1`,
			"PATCH",
			{ status: "resolved" }
		);
		expect(resolved.status).toBe(200);
		expect(
			state.updateRequests.find((request) => request._id === "update-request-1")
				?.status
		).toBe("resolved");

		const dismissed = await callAdmin(
			"admin",
			`/entries/${ID_PRIMARY_ENTRY}/update-requests/update-request-2`,
			"PATCH",
			{ status: "dismissed" }
		);
		expect(dismissed.status).toBe(200);
		expect(
			state.updateRequests.find((request) => request._id === "update-request-2")
				?.status
		).toBe("dismissed");

		const invalid = await callAdmin(
			"admin",
			`/entries/${ID_PRIMARY_ENTRY}/update-requests/update-request-1`,
			"PATCH",
			{ status: "pending" }
		);
		expect(invalid.status).toBe(400);
		expect(
			state.updateRequests.find((request) => request._id === "update-request-1")
				?.status
		).toBe("resolved");
	});
});
