// Mock handlers of what the composer needs beside the feed: the saved drafts
// of the account, and the replies under a catalog entry.

import {
	mockSession,
	readJson,
	sendJson,
} from "./admin-workflows.mock-core.mjs";
import { state } from "./admin-workflows.state.mjs";

const DRAFTS_PATH = "/api/community/drafts";
const DRAFT_PATH = /^\/api\/community\/drafts\/([^/]+)$/;
const ITEM_REPLIES_PATH =
	/^\/api\/community\/items\/([^/]+)\/([^/]+)\/replies$/;

async function handleDraftApi(request, response, url) {
	const key = url.pathname.match(DRAFT_PATH)?.[1];
	if (!(key || url.pathname === DRAFTS_PATH)) {
		return false;
	}
	if (!mockSession(request)) {
		sendJson(request, response, { error: "Unauthorized" }, 401);
		return true;
	}
	if (!key && request.method === "GET") {
		sendJson(request, response, { drafts: state.postDrafts });
		return true;
	}
	const others = state.postDrafts.filter((draft) => draft.key !== key);
	if (key && request.method === "PUT") {
		const draft = {
			...(await readJson(request)),
			key,
			savedAt: new Date().toISOString(),
		};
		state.postDrafts = [draft, ...others];
		sendJson(request, response, { draft });
		return true;
	}
	if (key && request.method === "DELETE") {
		state.postDrafts = others;
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

/** An entry with no replies yet, as its page asks for them. */
function handleItemRepliesApi(request, response, url) {
	const match = url.pathname.match(ITEM_REPLIES_PATH);
	const entry =
		match && state.publicEntries.find((item) => item._id === match[2]);
	if (!(entry && request.method === "GET")) {
		return false;
	}
	sendJson(request, response, {
		item: {
			path: `/${entry.kind}/${entry.slug}`,
			target: { itemId: entry._id, itemType: match[1] },
			title: entry.name,
		},
		replies: { items: [], limit: 20, page: 1, total: 0 },
		replyCount: 0,
	});
	return true;
}

export async function handleComposerApi(request, response, url) {
	return (
		(await handleDraftApi(request, response, url)) ||
		handleItemRepliesApi(request, response, url)
	);
}
