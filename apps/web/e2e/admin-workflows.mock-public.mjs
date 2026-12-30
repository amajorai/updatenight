// Mock public API handlers (library, catalog, search, billing, sponsorships, AI chat) and the public router.

import { sendChatStream } from "@updatenight/config/e2e/http-fixtures";
import {
	COMPONENT_DETAIL_PATH,
	COMPONENT_LIBRARY_PATH,
	LIBRARY_COLLECTION_PATH,
	LIBRARY_SAVE_PATH,
	PUBLIC_ENTRY_DETAIL_PATH,
	PUBLIC_ENTRY_UPDATE_REQUEST_PATH,
} from "./admin-workflows.constants.mjs";
import {
	handleAuthApi,
	handleOrganizationLogoApi,
	handleOrganizationToolsApi,
	handleProfileApi,
} from "./admin-workflows.mock-account.mjs";
import {
	handleCommunityEventApi,
	handleCommunityFeedApi,
	handlePortfolioApi,
	handleTalentApi,
} from "./admin-workflows.mock-community.mjs";
import {
	mockSession,
	readJson,
	sendJson,
	sendOptions,
} from "./admin-workflows.mock-core.mjs";
import { handleComposerApi } from "./admin-workflows.mock-drafts.mjs";
import { state } from "./admin-workflows.state.mjs";

async function handleLibrarySaveMutation(request, response, url) {
	if (url.pathname === "/api/library/saves" && request.method === "POST") {
		const payload = await readJson(request);
		const entry = state.publicEntries.find(
			(item) => item._id === payload?.entryId
		);
		if (!entry || state.saves.some((save) => save.entryId._id === entry._id)) {
			sendJson(request, response, { error: "Entry cannot be saved" }, 409);
			return true;
		}
		const save = {
			_id: `save-${state.saves.length + 1}`,
			collectionIds: Array.isArray(payload?.collectionIds)
				? payload.collectionIds
				: [],
			createdAt: new Date().toISOString(),
			entryId: entry,
		};
		state.saves.push(save);
		sendJson(request, response, save, 201);
		return true;
	}
	const saveMatch = url.pathname.match(LIBRARY_SAVE_PATH);
	if (saveMatch && request.method === "DELETE") {
		state.saves = state.saves.filter((save) => save._id !== saveMatch[1]);
		sendJson(request, response, { ok: true });
		return true;
	}
	if (saveMatch && request.method === "PATCH") {
		const save = state.saves.find((item) => item._id === saveMatch[1]);
		if (!save) {
			sendJson(request, response, { error: "Save not found" }, 404);
			return true;
		}
		const payload = await readJson(request);
		save.collectionIds = Array.isArray(payload?.collectionIds)
			? payload.collectionIds
			: [];
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

async function handleLibrarySaveApi(request, response, url) {
	if (url.pathname === "/api/library" && request.method === "GET") {
		sendJson(request, response, state.saves);
		return true;
	}
	if (url.pathname === "/api/library/saves/check" && request.method === "GET") {
		const entryIds = url.searchParams.get("entryIds");
		if (entryIds !== null) {
			const asked = entryIds.split(",");
			sendJson(request, response, {
				saves: state.saves
					.filter((item) => asked.includes(item.entryId._id))
					.map((item) => ({
						collectionIds: item.collectionIds ?? [],
						entryId: item.entryId._id,
						saveId: item._id,
					})),
			});
			return true;
		}
		const save = state.saves.find(
			(item) => item.entryId._id === url.searchParams.get("entryId")
		);
		sendJson(request, response, {
			collectionIds: save?.collectionIds ?? [],
			saveId: save?._id ?? null,
			saved: Boolean(save),
		});
		return true;
	}
	return await handleLibrarySaveMutation(request, response, url);
}

async function handleLibraryCollectionApi(request, response, url) {
	if (url.pathname === "/api/library/collections" && request.method === "GET") {
		sendJson(request, response, state.collections);
		return true;
	}
	if (
		url.pathname === "/api/library/collections" &&
		request.method === "POST"
	) {
		const payload = await readJson(request);
		const collection = {
			_id: `collection-${state.collections.length + 1}`,
			name: payload?.name,
		};
		state.collections.push(collection);
		sendJson(request, response, collection, 201);
		return true;
	}
	const collectionMatch = url.pathname.match(LIBRARY_COLLECTION_PATH);
	if (collectionMatch && request.method === "DELETE") {
		state.collections = state.collections.filter(
			(collection) => collection._id !== collectionMatch[1]
		);
		for (const save of state.saves) {
			save.collectionIds = save.collectionIds.filter(
				(id) => id !== collectionMatch[1]
			);
		}
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

function handleCatalogReadApi(request, response, url) {
	const libraryMatch = url.pathname.match(COMPONENT_LIBRARY_PATH);
	if (request.method === "GET" && libraryMatch) {
		const library = state.publicEntries.find(
			(item) =>
				item.kind === "component-library" &&
				item.slug === decodeURIComponent(libraryMatch[1])
		);
		if (!library) {
			sendJson(
				request,
				response,
				{ error: "Component library not found" },
				404
			);
			return true;
		}
		sendJson(request, response, library);
		return true;
	}
	const componentMatch = url.pathname.match(COMPONENT_DETAIL_PATH);
	if (request.method === "GET" && componentMatch) {
		const component = state.publicEntries.find(
			(item) =>
				item.kind === "component" &&
				item.componentLibrarySlug === decodeURIComponent(componentMatch[1]) &&
				item.componentSlug === decodeURIComponent(componentMatch[2])
		);
		if (!component) {
			sendJson(request, response, { error: "Component not found" }, 404);
			return true;
		}
		sendJson(request, response, component);
		return true;
	}
	if (request.method === "GET" && url.pathname === "/api/entries") {
		const kind = url.searchParams.get("kind");
		const librarySlug = url.searchParams.get("componentLibrarySlug");
		const items = state.publicEntries.filter(
			(item) =>
				(!kind || item.kind === kind) &&
				(!librarySlug || item.componentLibrarySlug === librarySlug)
		);
		sendJson(request, response, {
			items,
			pages: 1,
			total: items.length,
		});
		return true;
	}
	if (request.method === "GET" && url.pathname === "/api/news") {
		sendJson(request, response, {
			items: state.publicNews,
			total: state.publicNews.length,
		});
		return true;
	}
	const entryMatch = url.pathname.match(PUBLIC_ENTRY_DETAIL_PATH);
	if (request.method === "GET" && entryMatch) {
		const entry = state.publicEntries.find(
			(item) => item.kind === entryMatch[1] && item.slug === entryMatch[2]
		);
		if (!entry) {
			sendJson(request, response, { error: "Entry not found" }, 404);
			return true;
		}
		sendJson(request, response, entry);
		return true;
	}
	return false;
}

async function handlePublicUpdateRequestApi(request, response, url) {
	const match = url.pathname.match(PUBLIC_ENTRY_UPDATE_REQUEST_PATH);
	if (!(request.method === "POST" && match)) {
		return false;
	}
	const payload = await readJson(request);
	const updateRequest = {
		...payload,
		entryKind: match[1],
		entrySlug: match[2],
		id: `public-update-${state.publicUpdateRequests.length + 1}`,
	};
	state.publicUpdateRequests.push(updateRequest);
	sendJson(request, response, updateRequest, 201);
	return true;
}

async function handleSearchApi(request, response, url) {
	if (!(request.method === "POST" && url.pathname === "/api/search")) {
		return false;
	}
	const payload = await readJson(request);
	state.searchRequests.push(payload?.q);
	const name =
		payload?.q === "Second query"
			? "Second Search Result"
			: "Regression Search Tool";
	sendJson(request, response, {
		blurred: false,
		items: [
			{
				categories: ["AI", "Testing"],
				entryId: "search-entry-1",
				kind: "tool",
				name,
				pricing: "free",
				score: 1,
				slug: "regression-search-tool",
				status: "published",
				tagline: "Search results must open and save.",
				tags: ["testing"],
			},
		],
		query: payload?.q ?? "",
		total: 1,
	});
	return true;
}

async function handlePublicToolRequestApi(request, response, url) {
	if (
		request.method === "POST" &&
		url.pathname === "/api/tool-requests/og-preview"
	) {
		const payload = await readJson(request);
		state.publicToolRequestPreviews.push(payload);
		sendJson(request, response, {
			ogDescription: "A focused tool for vector search workflows.",
			ogImage: "https://preview.example.test/tool.png",
			ogTitle: "Vector Atlas",
		});
		return true;
	}
	if (request.method !== "POST" || url.pathname !== "/api/tool-requests") {
		return false;
	}
	const payload = await readJson(request);
	state.publicToolRequestSubmissions.push(payload);
	if (!mockSession(request)) {
		sendJson(request, response, { error: "Unauthorized" }, 401);
		return true;
	}
	if (state.publicToolRequestFailure) {
		sendJson(request, response, { error: "Request could not be saved" }, 500);
		return true;
	}
	state.publicToolRequests.push(payload);
	sendJson(request, response, { ok: true }, 201);
	return true;
}

async function handleBillingApi(request, response, url) {
	if (request.method === "GET" && url.pathname === "/api/billing/lifetime") {
		sendJson(request, response, { count: 3 });
		return true;
	}
	if (
		request.method === "GET" &&
		url.pathname === "/api/billing/subscription"
	) {
		sendJson(request, response, {
			status: "active",
			tier: state.subscriptionTier,
		});
		return true;
	}
	if (request.method === "GET" && url.pathname === "/api/billing/usage") {
		sendJson(request, response, state.accountUsage);
		return true;
	}
	if (request.method === "POST" && url.pathname === "/api/billing/checkout") {
		const payload = await readJson(request);
		state.billingCheckouts.push(payload);
		sendJson(request, response, {
			url: "https://checkout.example.test/session-1",
		});
		return true;
	}
	return false;
}

async function handleSponsorshipOnboardingApi(request, response, url) {
	if (url.pathname !== "/api/sponsorships/onboard") {
		return false;
	}
	if (request.method === "GET") {
		if (url.searchParams.get("token") === "valid-onboarding-token") {
			sendJson(request, response, {
				entry: null,
				kind: "tool",
				slot: "starter",
			});
		} else {
			sendJson(request, response, { error: "Invalid token" }, 404);
		}
		return true;
	}
	if (request.method !== "POST") {
		return false;
	}
	const payload = await readJson(request);
	if (payload?.token !== "valid-onboarding-token") {
		sendJson(
			request,
			response,
			{ message: "Onboarding token is invalid." },
			403
		);
		return true;
	}
	state.sponsorshipOnboardings.push(payload);
	sendJson(request, response, { ok: true });
	return true;
}

async function handleSponsorshipCheckoutApi(request, response, url) {
	if (request.method === "GET" && url.pathname === "/api/sponsorships/slots") {
		sendJson(request, response, state.sponsorshipSlots);
		return true;
	}
	if (
		request.method !== "POST" ||
		url.pathname !== "/api/sponsorships/checkout"
	) {
		return false;
	}
	const payload = await readJson(request);
	state.sponsorshipCheckouts.push(payload);
	if (state.sponsorshipCheckoutFailure) {
		sendJson(
			request,
			response,
			{ error: "No slots available for this tier" },
			409
		);
		return true;
	}
	sendJson(request, response, {
		url: `https://checkout.example.test/sponsorship-${encodeURIComponent(payload?.slot ?? "unknown")}`,
	});
	return true;
}

async function handleAIChatApi(request, response, url) {
	if (request.method !== "POST" || url.pathname !== "/ai") {
		return false;
	}
	if (!mockSession(request)) {
		sendJson(request, response, { error: "unauthorized" }, 401);
		return true;
	}
	state.aiRequests.push(await readJson(request));
	sendChatStream(
		request,
		response,
		"The Vector Atlas recommendation is available."
	);
	return true;
}

// The agent popup reads its activity and settings when it opens.
async function handleAgentApi(request, response, url) {
	if (!url.pathname.startsWith("/api/agent/")) {
		return false;
	}
	if (!mockSession(request)) {
		sendJson(request, response, { error: "unauthorized" }, 401);
		return true;
	}
	if (request.method === "GET" && url.pathname === "/api/agent/activity") {
		sendJson(request, response, { items: [], nextCursor: null });
		return true;
	}
	if (url.pathname === "/api/agent/settings") {
		const body = request.method === "PATCH" ? await readJson(request) : {};
		sendJson(request, response, {
			askBeforeWrites: body?.askBeforeWrites !== false,
		});
		return true;
	}
	return false;
}

export async function handlePublicMockApi(request, response, url) {
	if (request.method === "OPTIONS") {
		sendOptions(request, response);
		return true;
	}
	if (request.method === "GET" && url.pathname === "/__test/state") {
		sendJson(request, response, state);
		return true;
	}
	const handlers = [
		handleAuthApi,
		handleCommunityEventApi,
		handleCommunityFeedApi,
		handleComposerApi,
		handlePortfolioApi,
		handleTalentApi,
		handleOrganizationToolsApi,
		handleOrganizationLogoApi,
		handleProfileApi,
		handleLibrarySaveApi,
		handleLibraryCollectionApi,
		handleCatalogReadApi,
		handlePublicToolRequestApi,
		handlePublicUpdateRequestApi,
		handleSearchApi,
		handleBillingApi,
		handleSponsorshipCheckoutApi,
		handleSponsorshipOnboardingApi,
		handleAIChatApi,
		handleAgentApi,
	];
	for (const handler of handlers) {
		if (await handler(request, response, url)) {
			return true;
		}
	}
	return false;
}
