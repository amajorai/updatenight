import { beforeEach, describe, expect, it } from "bun:test";
import {
	callAdmin,
	processNewsById,
	resetMocks,
} from "./admin-mutations-route-check.harness.ts";
import {
	authApi,
	authOperations,
} from "./admin-mutations-route-check.models.ts";
import {
	ID_BRAND_ONE,
	ID_BRAND_TWO,
	ID_NEWS_ONE,
	ID_NEWS_TWO,
	orgMembers,
	responseDocument,
	responseDocuments,
	saveCandidate,
	state,
	stringField,
} from "./admin-mutations-route-check.store.ts";

beforeEach(resetMocks);

describe("admin API mutation workflows", () => {
	it("persists news drafts and publishing, runs processing, and removes selected rows", async () => {
		const created = await callAdmin("admin", "/news", "POST", {
			postedAt: "2026-12-06",
			sourceName: "Route test source",
			sourceUrl: "https://news.example.test/item",
			title: "Route Test News",
			summary: "A draft created through the actual API route.",
			status: "draft",
		});
		expect(created.status).toBe(201);
		const item = await responseDocument(created);
		const itemId = stringField(item, "_id");
		expect(state.news.find((news) => news._id === itemId)).toMatchObject({
			title: "Route Test News",
			status: "draft",
		});
		expect(item.ingestedAt).toBeDefined();
		expect(state.audit.at(-1)).toMatchObject({
			action: "news.create",
			actorId: "route-test-admin",
			targetId: itemId,
		});

		const updated = await callAdmin("admin", `/news/${itemId}`, "PATCH", {
			status: "published",
			summary: "Ready for readers.",
		});
		expect(updated.status).toBe(200);
		expect(state.news.find((news) => news._id === itemId)).toMatchObject({
			status: "published",
			summary: "Ready for readers.",
		});
		expect(state.audit.at(-1)).toMatchObject({ action: "news.update" });

		const bulkPublished = await callAdmin(
			"admin",
			"/news/bulk-publish",
			"POST",
			{ ids: [ID_NEWS_ONE] }
		);
		expect(bulkPublished.status).toBe(200);
		expect(state.news.find((news) => news._id === ID_NEWS_ONE)?.status).toBe(
			"published"
		);
		expect(state.news.find((news) => news._id === ID_NEWS_TWO)?.status).toBe(
			"draft"
		);

		const processed = await callAdmin("admin", `/news/${itemId}/process`);
		expect(processed.status).toBe(200);
		expect(processNewsById).toHaveBeenCalledWith(itemId);
		await callAdmin("admin", "/news/bulk-process", "POST", {
			ids: [ID_NEWS_ONE, ID_NEWS_TWO],
		});
		expect(processNewsById).toHaveBeenCalledWith(ID_NEWS_ONE);
		expect(processNewsById).toHaveBeenCalledWith(ID_NEWS_TWO);

		const deleted = await callAdmin("admin", "/news/bulk-delete", "POST", {
			ids: [itemId],
		});
		expect(deleted.status).toBe(200);
		expect(state.news.some((news) => news._id === itemId)).toBe(false);
		const singleDelete = await callAdmin(
			"admin",
			`/news/${ID_NEWS_TWO}`,
			"DELETE"
		);
		expect(singleDelete.status).toBe(200);
		expect(state.news.some((news) => news._id === ID_NEWS_TWO)).toBe(false);
		expect(state.audit.at(-1)).toMatchObject({ action: "news.delete" });
	});

	it("approves and rejects claims, promotes candidates, and changes selected brands", async () => {
		const pendingCandidates = await callAdmin(
			"admin",
			"/candidates?status=pending",
			"GET"
		);
		expect(pendingCandidates.status).toBe(200);
		expect(await responseDocuments(pendingCandidates)).toHaveLength(2);

		// A claimant who no longer manages the organization cannot be approved.
		orgMembers[0].role = "member";
		const stale = await callAdmin(
			"admin",
			"/brand-claims/claim-primary/approve"
		);
		expect(stale.status).toBe(403);
		expect(
			state.brandClaims.find((claim) => claim._id === "claim-primary")?.status
		).toBe("pending");
		orgMembers[0].role = "owner";

		const approved = await callAdmin(
			"admin",
			"/brand-claims/claim-primary/approve"
		);
		expect(approved.status).toBe(200);
		expect(await approved.json()).toEqual({ ok: true });
		expect(
			state.brands.find((brand) => brand._id === ID_BRAND_ONE)
		).toMatchObject({
			orgId: "org-primary",
			verified: true,
		});
		expect(
			state.brandClaims.find((claim) => claim._id === "claim-primary")?.status
		).toBe("approved");

		const rejected = await callAdmin(
			"admin",
			"/brand-claims/claim-reject/reject"
		);
		expect(rejected.status).toBe(200);
		expect(
			state.brandClaims.find((claim) => claim._id === "claim-reject")?.status
		).toBe("rejected");

		const candidateApproval = await callAdmin(
			"admin",
			"/candidates/candidate-approve/approve"
		);
		expect(candidateApproval.status).toBe(201);
		const approvedEntry = await responseDocument(candidateApproval);
		const approvedEntryId = stringField(approvedEntry, "_id");
		expect(
			state.candidates.find(
				(candidate) => candidate._id === "candidate-approve"
			)?.status
		).toBe("approved");
		expect(saveCandidate).toHaveBeenCalledTimes(1);
		expect(
			state.entries.find((entry) => entry._id === approvedEntryId)
		).toMatchObject({
			kind: "tool",
			name: "Candidate Tool",
			slug: "candidate-tool",
			status: "draft",
			source: { kind: "github" },
		});
		expect(state.audit.at(-1)).toMatchObject({ action: "candidate.approve" });

		const candidateRejection = await callAdmin(
			"admin",
			"/candidates/candidate-reject/reject",
			"POST",
			{ reason: "Not a fit" }
		);
		expect(candidateRejection.status).toBe(200);
		expect(
			state.candidates.find((candidate) => candidate._id === "candidate-reject")
		).toMatchObject({
			status: "rejected",
			rejectionReason: "Not a fit",
		});
		const approvedCandidates = await callAdmin(
			"admin",
			"/candidates?status=approved",
			"GET"
		);
		expect(await responseDocuments(approvedCandidates)).toEqual([
			expect.objectContaining({ _id: "candidate-approve", status: "approved" }),
		]);

		const updatedBrand = await callAdmin(
			"admin",
			`/brands/${ID_BRAND_ONE}`,
			"PATCH",
			{ name: "Renamed Publisher", website: "https://publisher.example.test" }
		);
		expect(updatedBrand.status).toBe(200);
		expect(
			state.brands.find((brand) => brand._id === ID_BRAND_ONE)
		).toMatchObject({
			name: "Renamed Publisher",
			website: "https://publisher.example.test",
		});

		const bulkVerified = await callAdmin(
			"admin",
			"/brands/bulk-verify",
			"POST",
			{
				ids: [ID_BRAND_TWO],
			}
		);
		expect(bulkVerified.status).toBe(200);
		expect(
			state.brands.find((brand) => brand._id === ID_BRAND_TWO)?.verified
		).toBe(true);
		const deleted = await callAdmin("admin", "/brands/bulk-delete", "POST", {
			ids: [ID_BRAND_TWO],
		});
		expect(deleted.status).toBe(200);
		expect(state.brands.some((brand) => brand._id === ID_BRAND_TWO)).toBe(
			false
		);

		const invalidBrandId = await callAdmin(
			"admin",
			"/brands/not-an-object-id",
			"PATCH",
			{ name: "Should not write" }
		);
		expect(invalidBrandId.status).toBe(404);
		expect(state.brands.find((brand) => brand._id === ID_BRAND_ONE)?.name).toBe(
			"Renamed Publisher"
		);
		const singleBrandDelete = await callAdmin(
			"admin",
			`/brands/${ID_BRAND_ONE}`,
			"DELETE"
		);
		expect(singleBrandDelete.status).toBe(200);
		expect(state.brands.some((brand) => brand._id === ID_BRAND_ONE)).toBe(
			false
		);
	});

	it("delegates role, ban, and session changes with actor audits and input guards", async () => {
		const forbidden = await callAdmin("editor", "/users/user-1/role", "PATCH", {
			role: "admin",
		});
		expect(forbidden.status).toBe(403);
		expect(authOperations).toHaveLength(0);

		// 0 days must not become a ban without an end.
		for (const expiresInDays of ["seven", 0, -1, 1.5]) {
			const invalidBan = await callAdmin("admin", "/users/user-1/ban", "POST", {
				expiresInDays,
			});
			expect(invalidBan.status).toBe(400);
		}
		expect(authOperations).toHaveLength(0);

		// What the auth library refuses is answered in its own words.
		authApi.banUser.mockImplementationOnce(() =>
			Promise.reject(
				Object.assign(new Error("You cannot ban yourself"), {
					name: "APIError",
					statusCode: 400,
				})
			)
		);
		const ownBan = await callAdmin("admin", "/users/user-1/ban", "POST", {});
		expect(ownBan.status).toBe(400);
		expect(await responseDocument(ownBan)).toEqual({
			error: "You cannot ban yourself",
		});
		expect(state.audit).toHaveLength(0);

		for (const [id, role] of [
			["user-1", "nope"],
			["route-test-admin", "user"],
		] as const) {
			const refused = await callAdmin("admin", `/users/${id}/role`, "PATCH", {
				role,
			});
			expect(refused.status).toBe(400);
		}
		expect(authOperations).toHaveLength(0);

		const roleChanged = await callAdmin(
			"admin",
			"/users/user-1/role",
			"PATCH",
			{ role: "admin" }
		);
		expect(roleChanged.status).toBe(200);
		expect(state.users.find((user) => user._id === "user-1")?.role).toBe(
			"admin"
		);
		expect(authOperations[0]).toMatchObject({
			method: "setRole",
			body: { role: "admin", userId: "user-1" },
			requestMarker: "forwarded",
		});
		expect(state.audit.at(-1)).toMatchObject({
			action: "user.setRole",
			actorId: "route-test-admin",
			targetId: "user-1",
			meta: { role: "admin" },
		});

		const banned = await callAdmin("admin", "/users/user-1/ban", "POST", {
			reason: "Repeated abuse",
			expiresInDays: 7,
		});
		expect(banned.status).toBe(200);
		expect(state.users.find((user) => user._id === "user-1")).toMatchObject({
			banned: true,
			banReason: "Repeated abuse",
			banExpiresIn: 604_800,
		});
		expect(state.audit.at(-1)).toMatchObject({
			action: "user.ban",
			targetId: "user-1",
		});

		const sessionsResponse = await callAdmin(
			"admin",
			"/users/user-1/sessions",
			"GET"
		);
		expect(sessionsResponse.status).toBe(200);
		expect(await sessionsResponse.json()).toEqual([
			{ userId: "user-1", token: "session-one", label: "Desktop" },
			{ userId: "user-1", token: "session-two", label: "Mobile" },
		]);

		const singleRevoke = await callAdmin(
			"admin",
			"/users/user-1/sessions/session-one",
			"DELETE"
		);
		expect(singleRevoke.status).toBe(200);
		expect(
			state.sessions.some((session) => session.token === "session-one")
		).toBe(false);
		expect(authOperations.at(-1)).toMatchObject({
			method: "revokeUserSession",
			body: { sessionToken: "session-one" },
		});

		const unbanned = await callAdmin("admin", "/users/user-1/unban");
		expect(unbanned.status).toBe(200);
		expect(state.users.find((user) => user._id === "user-1")?.banned).toBe(
			false
		);

		const revokeAll = await callAdmin("admin", "/users/user-1/revoke-sessions");
		expect(revokeAll.status).toBe(200);
		expect(
			state.sessions.filter((session) => session.userId === "user-1")
		).toHaveLength(0);
		expect(
			state.sessions.find((session) => session.userId === "user-2")?.token
		).toBe("session-three");
		expect(state.audit.at(-1)).toMatchObject({
			action: "user.revokeSessions",
			targetId: "user-1",
		});
	});
});
