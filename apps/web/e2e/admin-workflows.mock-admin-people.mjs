// Mock admin API handlers for publishers, tool requests, sponsorships and users, and the admin router.

import {
	ADMIN_BRAND_ITEM_PATH,
	ADMIN_CLAIM_ACTION_PATH,
	ADMIN_USER_ACTION_PATH,
	ADMIN_USER_BULK_ACTION_PATH,
	ADMIN_USER_ITEM_PATH,
	ADMIN_USER_SESSION_LIST_PATH,
	ADMIN_USER_SESSION_REVOKE_PATH,
	PUBLIC_BRAND_CLAIM_PATH,
	PUBLIC_BRAND_ENTRIES_PATH,
	PUBLIC_BRAND_PATH,
	TOOL_REQUEST_DECISION_PATH,
	TOOL_REQUEST_REVIEW_PATH,
} from "./admin-workflows.constants.mjs";
import {
	handleEntryCollection,
	handleEntryItem,
	handleNews,
	handleScrape,
} from "./admin-workflows.mock-admin-content.mjs";
import {
	mockSession,
	readJson,
	sendJson,
} from "./admin-workflows.mock-core.mjs";
import {
	handleEventCollection,
	handleEventUpdate,
} from "./admin-workflows.mock-events.mjs";
import { state } from "./admin-workflows.state.mjs";

async function handlePublicBrand(request, response, pathname) {
	const entriesMatch = pathname.match(PUBLIC_BRAND_ENTRIES_PATH);
	if (entriesMatch && request.method === "GET") {
		const brand = state.brands.find((item) => item.slug === entriesMatch[1]);
		const entries = brand
			? state.publicEntries.filter((entry) => entry.brandId === brand._id)
			: [];
		sendJson(request, response, entries);
		return true;
	}
	const claimMatch = pathname.match(PUBLIC_BRAND_CLAIM_PATH);
	if (claimMatch && request.method === "POST") {
		const brand = state.brands.find((item) => item.slug === claimMatch[1]);
		if (!brand) {
			sendJson(request, response, { error: "Publisher not found" }, 404);
			return true;
		}
		const payload = await readJson(request);
		const claim = {
			_id: `claim-${state.claims.length + 1}`,
			brandId: brand._id,
			brandName: brand.name,
			brandSlug: brand.slug,
			createdAt: new Date().toISOString(),
			note: payload?.note,
			orgId: payload?.orgId,
			status: "pending",
			userId: state.authUser?.id ?? "e2e-user",
		};
		state.claims.push(claim);
		sendJson(request, response, claim, 201);
		return true;
	}
	const brandMatch = pathname.match(PUBLIC_BRAND_PATH);
	if (brandMatch && request.method === "GET") {
		const brand = state.brands.find((item) => item.slug === brandMatch[1]);
		if (!brand) {
			sendJson(request, response, { error: "Publisher not found" }, 404);
			return true;
		}
		sendJson(request, response, brand);
		return true;
	}
	return false;
}

async function handleBrandBulkAction(request, response, pathname) {
	if (request.method !== "POST") {
		return false;
	}
	if (pathname === "/api/admin/brands/bulk-verify") {
		const payload = await readJson(request);
		state.lastPayload = payload;
		for (const brand of state.brands) {
			if (payload?.ids?.includes(brand._id)) {
				brand.verified = true;
			}
		}
		sendJson(request, response, { ok: true });
		return true;
	}
	if (pathname === "/api/admin/brands/bulk-delete") {
		const payload = await readJson(request);
		state.lastPayload = payload;
		state.brands = state.brands.filter(
			(brand) => !payload?.ids?.includes(brand._id)
		);
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

async function handleBrandItem(request, response, pathname) {
	const match = pathname.match(ADMIN_BRAND_ITEM_PATH);
	if (!(match && ["PATCH", "DELETE"].includes(request.method))) {
		return false;
	}
	const brand = state.brands.find((item) => item._id === match[1]);
	if (!brand) {
		sendJson(request, response, { error: "Brand not found" }, 404);
		return true;
	}
	if (request.method === "DELETE") {
		state.brands = state.brands.filter((item) => item._id !== match[1]);
		sendJson(request, response, { ok: true });
		return true;
	}
	Object.assign(brand, await readJson(request));
	sendJson(request, response, brand);
	return true;
}

async function handleBrand(request, response, pathname) {
	if (
		["/api/brands", "/api/admin/brands"].includes(pathname) &&
		request.method === "GET"
	) {
		sendJson(request, response, state.brands);
		return true;
	}
	if (await handlePublicBrand(request, response, pathname)) {
		return true;
	}
	if (pathname === "/api/brands" && request.method === "POST") {
		const payload = await readJson(request);
		const brand = {
			...payload,
			_id: `brand-${state.brands.length + 1}`,
			entryCount: 0,
		};
		state.brands.push(brand);
		sendJson(request, response, brand, 201);
		return true;
	}
	if (await handleBrandBulkAction(request, response, pathname)) {
		return true;
	}
	return await handleBrandItem(request, response, pathname);
}

async function handleToolRequests(request, response, pathname) {
	if (pathname === "/api/tool-requests/admin" && request.method === "GET") {
		sendJson(request, response, state.toolRequests);
		return true;
	}
	if (
		pathname === "/api/tool-requests/admin/bulk-reviewed" &&
		request.method === "POST"
	) {
		const payload = await readJson(request);
		for (const item of state.toolRequests) {
			if (payload?.ids?.includes(item._id)) {
				item.status = "reviewed";
			}
		}
		sendJson(request, response, { ok: true });
		return true;
	}
	if (
		pathname === "/api/tool-requests/admin/bulk-delete" &&
		request.method === "POST"
	) {
		const payload = await readJson(request);
		state.toolRequests = state.toolRequests.filter(
			(item) => !payload?.ids?.includes(item._id)
		);
		sendJson(request, response, { ok: true });
		return true;
	}
	const decision = pathname.match(TOOL_REQUEST_DECISION_PATH);
	if (decision && request.method === "POST") {
		return await handleToolRequestDecision(
			request,
			response,
			decision[1],
			decision[2]
		);
	}
	const match = pathname.match(TOOL_REQUEST_REVIEW_PATH);
	if (!match || request.method !== "POST") {
		return false;
	}
	const item = state.toolRequests.find((entry) => entry._id === match[1]);
	if (!item) {
		sendJson(request, response, { error: "Request not found" }, 404);
		return true;
	}
	item.status = "reviewed";
	sendJson(request, response, { ok: true });
	return true;
}

// Approve, reject, reopen, save the draft or rerun the AI check of a request.
async function handleToolRequestDecision(request, response, id, action) {
	const item = state.toolRequests.find((entry) => entry._id === id);
	if (!item) {
		sendJson(request, response, { error: "Request not found" }, 404);
		return true;
	}
	const payload = await readJson(request);
	state.lastPayload = payload;
	if (action === "approve") {
		const draft = payload?.draft ?? item.draft;
		const entry = {
			entryId: `entry-${id}`,
			kind: draft.kind,
			name: draft.name,
			slug: draft.name.toLowerCase().replaceAll(" ", "-"),
		};
		Object.assign(item, { status: "approved", draft, entry });
		sendJson(request, response, { ok: true, entry });
		return true;
	}
	if (action === "reject") {
		Object.assign(item, {
			status: "rejected",
			rejectionReason: payload?.reason,
		});
	} else if (action === "reopen") {
		Object.assign(item, { status: "pending", entry: null });
	} else if (action === "draft") {
		item.draft = payload;
	}
	sendJson(request, response, { ok: true, request: {} });
	return true;
}

async function handleSponsorships(request, response, pathname) {
	if (pathname === "/api/admin/sponsorships" && request.method === "GET") {
		sendJson(request, response, state.sponsorships);
		return true;
	}
	for (const [suffix, status] of [
		["bulk-approve", "active"],
		["bulk-cancel", "canceled"],
	]) {
		if (
			pathname !== `/api/admin/sponsorships/${suffix}` ||
			request.method !== "POST"
		) {
			continue;
		}
		const payload = await readJson(request);
		state.lastPayload = payload;
		for (const item of state.sponsorships) {
			if (payload?.ids?.includes(item._id)) {
				item.status = status;
			}
		}
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

async function handleUserCollection(request, response, pathname, searchParams) {
	if (pathname !== "/api/admin/users") {
		return false;
	}
	if (request.method === "GET") {
		const query = searchParams.get("q")?.toLowerCase();
		const users = query
			? state.users.filter((user) => user.email.toLowerCase().includes(query))
			: state.users;
		sendJson(request, response, users);
		return true;
	}
	if (request.method !== "POST") {
		return false;
	}
	const payload = await readJson(request);
	const user = {
		...payload,
		banned: false,
		createdAt: new Date().toISOString(),
		id: `user-${state.users.length + 1}`,
	};
	state.users.push(user);
	sendJson(request, response, user, 201);
	return true;
}

// Answers an impersonation switch the way Better Auth does: the new session
// (identity holds its id and token, and impersonatedBy while impersonating),
// the current user, and the session cookie set to the new token.
function sendSwitchedSession(request, response, identity) {
	const session = {
		createdAt: "2030-01-01T00:00:00.000Z",
		expiresAt: "2031-01-01T00:00:00.000Z",
		...identity,
		updatedAt: "2030-01-01T00:00:00.000Z",
		userId: "e2e-user",
	};
	sendJson(
		request,
		response,
		{ session, user: mockSession(request)?.user },
		200,
		{
			"Set-Cookie": `better-auth.session_token=${identity.token}; Path=/; HttpOnly; SameSite=Lax`,
		}
	);
}

function handleAuthImpersonation(request, response, pathname) {
	if (request.method !== "POST") {
		return false;
	}
	if (pathname === "/api/auth/admin/impersonate-user") {
		state.impersonatedBy = "e2e-admin-user";
		sendSwitchedSession(request, response, {
			id: "impersonated",
			impersonatedBy: state.impersonatedBy,
			token: "e2e-impersonated-token",
		});
		return true;
	}
	if (pathname !== "/api/auth/admin/stop-impersonating") {
		return false;
	}
	state.impersonatedBy = undefined;
	sendSwitchedSession(request, response, {
		id: "e2e-session",
		token: "e2e-token",
	});
	return true;
}

function handleUserSession(request, response, pathname) {
	const sessionMatch = pathname.match(ADMIN_USER_SESSION_LIST_PATH);
	if (sessionMatch && request.method === "GET") {
		sendJson(request, response, state.sessions);
		return true;
	}
	const revokeMatch = pathname.match(ADMIN_USER_SESSION_REVOKE_PATH);
	if (!(revokeMatch && request.method === "DELETE")) {
		return false;
	}
	state.sessions = state.sessions.filter(
		(session) => session.token !== revokeMatch[1]
	);
	sendJson(request, response, { ok: true });
	return true;
}

async function handleUserBulkAction(request, response, pathname) {
	const match = pathname.match(ADMIN_USER_BULK_ACTION_PATH);
	if (!(match && request.method === "POST")) {
		return false;
	}
	const payload = await readJson(request);
	state.lastPayload = payload;
	if (match[1] === "delete") {
		state.users = state.users.filter(
			(user) => !payload?.ids?.includes(user.id)
		);
	} else {
		for (const user of state.users) {
			if (payload?.ids?.includes(user.id)) {
				user.banned = false;
			}
		}
	}
	sendJson(request, response, { ok: true });
	return true;
}

async function handleUserAction(request, response, pathname) {
	const match = pathname.match(ADMIN_USER_ACTION_PATH);
	if (!(match && ["PATCH", "POST"].includes(request.method))) {
		return false;
	}
	const user = state.users.find((item) => item.id === match[1]);
	if (!user) {
		sendJson(request, response, { error: "User not found" }, 404);
		return true;
	}
	const action = match[2];
	if (action === "role") {
		Object.assign(user, await readJson(request));
	}
	if (action === "ban") {
		Object.assign(user, await readJson(request), { banned: true });
	}
	if (action === "unban") {
		user.banned = false;
	}
	if (action === "revoke-sessions") {
		state.sessions = [];
	}
	sendJson(request, response, user);
	return true;
}

function handleUserDelete(request, response, pathname) {
	const match = pathname.match(ADMIN_USER_ITEM_PATH);
	if (!(match && request.method === "DELETE")) {
		return false;
	}
	state.users = state.users.filter((user) => user.id !== match[1]);
	sendJson(request, response, { ok: true });
	return true;
}

async function handleUsers(request, response, pathname, searchParams) {
	if (handleAuthImpersonation(request, response, pathname)) {
		return true;
	}
	if (await handleUserCollection(request, response, pathname, searchParams)) {
		return true;
	}
	if (handleUserSession(request, response, pathname)) {
		return true;
	}
	if (await handleUserBulkAction(request, response, pathname)) {
		return true;
	}
	if (await handleUserAction(request, response, pathname)) {
		return true;
	}
	return handleUserDelete(request, response, pathname);
}

export async function handleAdminMockApi(request, response, url) {
	const pathname = url.pathname;
	if (request.method === "GET" && url.pathname === "/api/admin/brand-claims") {
		sendJson(request, response, state.claims);
		return true;
	}
	const claimAction = url.pathname.match(ADMIN_CLAIM_ACTION_PATH);
	if (claimAction && request.method === "POST") {
		const claimId = decodeURIComponent(claimAction[1] ?? "");
		const claim = state.claims.find((item) => item._id === claimId);
		if (!claim || claim.status !== "pending") {
			sendJson(request, response, { error: "Pending claim not found" }, 404);
			return true;
		}
		claim.status = claimAction[2] === "approve" ? "approved" : "rejected";
		sendJson(request, response, { ok: true });
		return true;
	}
	const handlers = [
		() => handleEntryCollection(request, response, pathname),
		() => handleEntryItem(request, response, pathname),
		() => handleNews(request, response, pathname),
		() => handleBrand(request, response, pathname),
		() => handleToolRequests(request, response, pathname),
		() => handleSponsorships(request, response, pathname),
		() => handleUsers(request, response, pathname, url.searchParams),
		() => handleScrape(request, response, pathname),
		() => handleEventCollection(request, response, pathname),
		() => handleEventUpdate(request, response, pathname),
	];
	for (const handleRoute of handlers) {
		if (await handleRoute()) {
			return true;
		}
	}
	return false;
}
