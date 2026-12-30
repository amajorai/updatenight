// Mock admin API handlers for entries, news and scrape jobs.

import {
	ADMIN_ENTRY_BULK_PATH,
	ADMIN_ENTRY_HARD_DELETE_PATH,
	ADMIN_ENTRY_PATH,
	ADMIN_ENTRY_PROCESS_PATH,
	ADMIN_ENTRY_UPDATE_REQUEST_LIST_PATH,
	ADMIN_ENTRY_UPDATE_REQUEST_PATH,
	ADMIN_JOB_PATH,
	ADMIN_NEWS_ITEM_PATH,
	ADMIN_NEWS_PROCESS_PATH,
	ADMIN_SOURCE_ACTION_PATH,
	NEWS_BULK_MUTATIONS,
	URL_MATCH_RE,
} from "./admin-workflows.constants.mjs";
import { readJson, sendJson } from "./admin-workflows.mock-core.mjs";
import { seedEntry } from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

export async function handleEntryCollection(request, response, pathname) {
	if (pathname !== "/api/admin/entries") {
		return false;
	}
	if (request.method === "GET") {
		sendJson(request, response, state.entries);
		return true;
	}
	if (request.method !== "POST") {
		return false;
	}
	const payload = await readJson(request);
	const entry = {
		...seedEntry,
		...payload,
		_id: `entry-${state.entries.length + 1}`,
		aiProcessed: false,
		createdAt: new Date().toISOString(),
		categories: Array.isArray(payload?.categories) ? payload.categories : [],
		tags: Array.isArray(payload?.tags) ? payload.tags : [],
	};
	state.entries.push(entry);
	sendJson(request, response, entry, 201);
	return true;
}

async function handleEntryUpdateRequests(request, response, pathname) {
	const listMatch = pathname.match(ADMIN_ENTRY_UPDATE_REQUEST_LIST_PATH);
	if (listMatch && request.method === "GET") {
		sendJson(
			request,
			response,
			state.updateRequests.filter((item) => item.entryId === listMatch[1])
		);
		return true;
	}
	const updateMatch = pathname.match(ADMIN_ENTRY_UPDATE_REQUEST_PATH);
	if (updateMatch && request.method === "PATCH") {
		const updateRequest = state.updateRequests.find(
			(item) => item._id === updateMatch[1]
		);
		if (!updateRequest) {
			sendJson(request, response, { error: "Update request not found" }, 404);
			return true;
		}
		const payload = await readJson(request);
		updateRequest.status = payload?.status;
		sendJson(request, response, updateRequest);
		return true;
	}
	return false;
}

async function handleEntryBulkAction(request, response, pathname) {
	const bulkMatch = pathname.match(ADMIN_ENTRY_BULK_PATH);
	if (!(bulkMatch && request.method === "POST")) {
		return false;
	}
	const payload = await readJson(request);
	state.lastPayload = payload;
	const action = bulkMatch[1];
	if (action === "hard-delete") {
		state.entries = state.entries.filter(
			(entry) => !payload?.ids?.includes(entry._id)
		);
	} else {
		for (const entry of state.entries) {
			if (!payload?.ids?.includes(entry._id)) {
				continue;
			}
			if (action === "process") {
				entry.aiProcessed = true;
			} else {
				entry.status = action === "publish" ? "published" : "archived";
			}
		}
	}
	sendJson(request, response, { ok: true });
	return true;
}

export async function handleEntryItem(request, response, pathname) {
	if (await handleEntryUpdateRequests(request, response, pathname)) {
		return true;
	}
	if (await handleEntryBulkAction(request, response, pathname)) {
		return true;
	}
	const processMatch = pathname.match(ADMIN_ENTRY_PROCESS_PATH);
	if (processMatch && request.method === "POST") {
		const entry = state.entries.find((item) => item._id === processMatch[1]);
		if (!entry) {
			sendJson(request, response, { error: "Entry not found" }, 404);
			return true;
		}
		entry.aiProcessed = true;
		sendJson(request, response, { ok: true });
		return true;
	}
	const hardDeleteMatch = pathname.match(ADMIN_ENTRY_HARD_DELETE_PATH);
	if (hardDeleteMatch && request.method === "DELETE") {
		state.entries = state.entries.filter(
			(item) => item._id !== hardDeleteMatch[1]
		);
		sendJson(request, response, { ok: true });
		return true;
	}
	const entryMatch = pathname.match(ADMIN_ENTRY_PATH);
	if (!(entryMatch && ["PATCH", "DELETE"].includes(request.method))) {
		return false;
	}
	const entryId = decodeURIComponent(entryMatch[1] ?? "");
	const entry = state.entries.find((item) => item._id === entryId);
	if (!entry) {
		sendJson(request, response, { error: "Entry not found" }, 404);
		return true;
	}
	if (request.method === "DELETE") {
		entry.status = "archived";
		sendJson(request, response, { ok: true });
		return true;
	}
	const payload = await readJson(request);
	if (
		typeof payload !== "object" ||
		payload === null ||
		Array.isArray(payload)
	) {
		sendJson(request, response, { error: "Invalid entry update" }, 400);
		return true;
	}
	// Like the API: an edit of one text of the write-up keeps the others.
	const body = payload.body ? { ...entry.body, ...payload.body } : entry.body;
	Object.assign(entry, payload, { body });
	sendJson(request, response, entry);
	return true;
}

async function handleNewsCollection(request, response, pathname) {
	if (pathname !== "/api/admin/news") {
		return false;
	}
	if (request.method === "GET") {
		sendJson(request, response, state.news);
		return true;
	}
	if (request.method !== "POST") {
		return false;
	}
	const payload = await readJson(request);
	const newsItem = {
		...payload,
		_id: `news-${state.news.length + 1}`,
		aiProcessed: false,
		createdAt: new Date().toISOString(),
		topics:
			typeof payload?.topics === "string"
				? payload.topics.split(",").map((topic) => topic.trim())
				: [],
	};
	state.news.push(newsItem);
	sendJson(request, response, newsItem, 201);
	return true;
}

async function handleNewsBulkAction(request, response, pathname) {
	if (request.method !== "POST") {
		return false;
	}
	if (pathname === "/api/admin/news/bulk-delete") {
		const payload = await readJson(request);
		state.news = state.news.filter((item) => !payload?.ids?.includes(item._id));
		sendJson(request, response, { ok: true });
		return true;
	}
	const mutate = NEWS_BULK_MUTATIONS[pathname];
	if (!mutate) {
		return false;
	}
	const payload = await readJson(request);
	for (const item of state.news) {
		if (payload?.ids?.includes(item._id)) {
			mutate(item);
		}
	}
	sendJson(request, response, { ok: true });
	return true;
}

async function handleNewsItem(request, response, pathname) {
	const processMatch = pathname.match(ADMIN_NEWS_PROCESS_PATH);
	if (processMatch && request.method === "POST") {
		const item = state.news.find(
			(newsItem) => newsItem._id === processMatch[1]
		);
		if (!item) {
			sendJson(request, response, { error: "News item not found" }, 404);
			return true;
		}
		item.aiProcessed = true;
		sendJson(request, response, { ok: true });
		return true;
	}

	const itemMatch = pathname.match(ADMIN_NEWS_ITEM_PATH);
	if (!(itemMatch && ["PATCH", "DELETE"].includes(request.method))) {
		return false;
	}
	const item = state.news.find((newsItem) => newsItem._id === itemMatch[1]);
	if (!item) {
		sendJson(request, response, { error: "News item not found" }, 404);
		return true;
	}
	if (request.method === "DELETE") {
		state.news = state.news.filter((newsItem) => newsItem._id !== itemMatch[1]);
		sendJson(request, response, { ok: true });
		return true;
	}
	const payload = await readJson(request);
	Object.assign(item, payload);
	if (typeof payload?.topics === "string") {
		item.topics = payload.topics.split(",").map((topic) => topic.trim());
	}
	sendJson(request, response, item);
	return true;
}

export async function handleNews(request, response, pathname) {
	if (await handleNewsCollection(request, response, pathname)) {
		return true;
	}
	if (await handleNewsBulkAction(request, response, pathname)) {
		return true;
	}
	return await handleNewsItem(request, response, pathname);
}

function handleScrapeStatus(request, response, pathname) {
	if (pathname === "/api/admin/scrape/status" && request.method === "GET") {
		sendJson(request, response, state.scrapeStatus);
		return true;
	}
	if (
		pathname === "/api/admin/scrape/image-backfill/stats" &&
		request.method === "GET"
	) {
		sendJson(request, response, state.imageStats);
		return true;
	}
	const jobMatch = pathname.match(ADMIN_JOB_PATH);
	if (jobMatch && request.method === "GET") {
		const job = state.jobs.find((item) => item.jobId === jobMatch[1]);
		sendJson(
			request,
			response,
			job ?? { status: "done", extractedCount: 2, errors: [] }
		);
		return true;
	}
	return false;
}

async function handleScrapeImageBackfill(request, response, pathname) {
	if (
		pathname !== "/api/admin/scrape/image-backfill" ||
		request.method !== "POST"
	) {
		return false;
	}
	const payload = await readJson(request);
	state.lastPayload = payload;
	state.backfill = { errors: 0, processed: payload?.limit ?? 0, updated: 2 };
	sendJson(request, response, state.backfill);
	return true;
}

async function handleScrapePurge(request, response, pathname) {
	if (
		pathname !== "/api/admin/scrape/raw-sources/purge" ||
		request.method !== "POST"
	) {
		return false;
	}
	const payload = await readJson(request);
	state.lastPayload = payload;
	sendJson(request, response, {
		deleted: payload?.kind === "github" ? 2 : 0,
		ok: true,
	});
	return true;
}

async function handleScrapeTextPaste(request, response, pathname) {
	if (
		pathname !== "/api/admin/scrape/text-paste" ||
		request.method !== "POST"
	) {
		return false;
	}
	const payload = await readJson(request);
	state.lastPayload = payload;
	const urlCount = (payload?.text?.match(URL_MATCH_RE) ?? []).length;
	sendJson(request, response, {
		doneCount: 0,
		jobId: "paste-job",
		newCount: urlCount,
		retryCount: 0,
		urlCount,
		waitingCount: 0,
	});
	return true;
}

async function handleComponentLibraryImport(request, response, pathname) {
	if (
		pathname !== "/api/admin/scrape/component-library" ||
		request.method !== "POST"
	) {
		return false;
	}
	state.lastPayload = await readJson(request);
	state.jobs.push({
		errors: [],
		extractedCount: 2,
		jobId: "library-job",
		status: "done",
	});
	sendJson(request, response, { jobId: "library-job" }, 202);
	return true;
}

async function handleScrapeSourceAction(request, response, pathname) {
	const match = pathname.match(ADMIN_SOURCE_ACTION_PATH);
	if (!(match && request.method === "POST")) {
		return false;
	}
	const [kind, action] = match.slice(1);
	const payload = action === "import" ? await readJson(request) : undefined;
	state.lastPayload = payload;
	const jobId = `${kind}-${action}-job`;
	state.jobs.push({ errors: [], extractedCount: 2, jobId, status: "done" });
	if (action === "trigger") {
		sendJson(request, response, { jobId, newUrls: 2, total: 3 });
	} else {
		sendJson(request, response, { jobId, imported: payload?.count ?? 0 }, 202);
	}
	return true;
}

export async function handleScrape(request, response, pathname) {
	if (handleScrapeStatus(request, response, pathname)) {
		return true;
	}
	if (await handleScrapeImageBackfill(request, response, pathname)) {
		return true;
	}
	if (await handleScrapePurge(request, response, pathname)) {
		return true;
	}
	if (await handleScrapeTextPaste(request, response, pathname)) {
		return true;
	}
	if (await handleComponentLibraryImport(request, response, pathname)) {
		return true;
	}
	return await handleScrapeSourceAction(request, response, pathname);
}
