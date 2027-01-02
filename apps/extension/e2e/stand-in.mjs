// The stand-in Update Night of the browser tests: the API and the website on
// this computer, with one listed tool, one unlisted page and one person.

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { newTools, picture, stories } from "./newtab-cases.mjs";
import { casePages } from "./page-cases.mjs";
import { API, API_PORT, WEB, WEB_PORT } from "./ports.mjs";

const STORE_DIR = process.env.STORE_DIR;
export const TOKEN = "e2e-device-token";
export const LISTED = `http://inkpad.test:${WEB_PORT}/`;
export const UNLISTED = `http://ledger-mcp.test:${WEB_PORT}/`;

export const user = { id: "u-1", email: "tester@example.com", name: "Test Person", image: null, role: "user" };
export const inkpad = {
	_id: "entry-inkpad",
	kind: "tool",
	slug: "inkpad",
	name: "Inkpad",
	tagline: "Write and edit long documents with an AI that keeps your voice.",
	categories: ["Writing"],
	homepageUrl: LISTED,
	ogImage: null,
};
// down: the feed, the search and the library answer 503. hold: the feed waits for this promise.
export const state = { approved: false, items: [], bookmarks: [], requests: [], toolRequests: [], down: false, hold: null };
const NEEDS_UP = ["/api/news", "/api/entries", "/api/search", "/api/me/library/items"];
const servers = [];

function send(res, status, body, type = "application/json") {
	res.writeHead(status, {
		"Content-Type": type,
		"Access-Control-Allow-Origin": "*",
		"Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
		"Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
	});
	res.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function readBody(req) {
	let raw = "";
	for await (const chunk of req) raw += chunk;
	try {
		return JSON.parse(raw || "{}");
	} catch {
		return {};
	}
}

async function realLookup(urls) {
	// Store images show a real listed site with its real directory entry.
	try {
		const res = await fetch("https://api.updatenight.com/api/entries/lookup", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ urls }),
		});
		return res.ok ? ((await res.json()).items ?? []) : [];
	} catch {
		return [];
	}
}

async function api(req, res) {
	const url = new URL(req.url ?? "/", API);
	const authed = req.headers.authorization === `Bearer ${TOKEN}`;
	const body = req.method === "POST" ? await readBody(req) : null;
	state.requests.push({ method: req.method, path: url.pathname, body, auth: req.headers.authorization ?? null });
	if (req.method === "OPTIONS") return send(res, 204, "", "text/plain");
	if (state.down && NEEDS_UP.includes(url.pathname)) return send(res, 503, { error: "Down for the test" });
	switch (`${req.method} ${url.pathname}`) {
		case "POST /api/auth/device/code":
			return send(res, 200, {
				device_code: "device-1",
				user_code: "WXYZ-1234",
				verification_uri: `${WEB}/device`,
				verification_uri_complete: `${WEB}/device?user_code=WXYZ-1234`,
				expires_in: 600,
				interval: 1,
			});
		case "POST /api/auth/device/token":
			return state.approved
				? send(res, 200, { access_token: TOKEN, token_type: "Bearer" })
				: send(res, 400, { error: "authorization_pending" });
		case "GET /api/auth/get-session":
			return authed ? send(res, 200, { user, session: { id: "s-1" } }) : send(res, 200, null);
		case "POST /api/entries/lookup": {
			const urls = Array.isArray(body.urls) ? body.urls : [];
			const mine = urls.some((u) => u.includes("inkpad.test")) ? [inkpad] : [];
			return send(res, 200, { items: mine.length || !STORE_DIR ? mine : await realLookup(urls) });
		}
		case "POST /api/search":
			return send(res, 200, { items: state.found ?? [inkpad], total: 1, blurred: false });
		case "GET /api/news":
			await state.hold;
			return send(res, 200, { items: url.searchParams.has("q") ? stories.slice(1, 4) : stories, total: stories.length });
		case "GET /api/entries":
			await state.hold;
			return send(res, 200, { items: newTools });
		case "GET /api/library":
			if (!authed) return send(res, 401, { error: "Unauthorized" });
			return send(res, 200, state.bookmarks);
		case "GET /api/library/saves/check":
			return send(res, 200, { saves: [{ entryId: inkpad._id, saveId: "save-1", collectionIds: [] }] });
		case "GET /api/me/folders":
			return send(res, 200, { folders: [{ _id: "f-1", name: "Research", itemCount: 0 }] });
		case "GET /api/me/library/lookup": {
			const found = state.items.find((i) => i.url === url.searchParams.get("url"));
			return send(res, 200, { item: found ?? null });
		}
		case "GET /api/me/library/items":
			return send(res, 200, { items: [...state.items].reverse(), nextBefore: null });
		case "POST /api/me/library/items": {
			if (!authed) return send(res, 401, { error: "Unauthorized" });
			const now = new Date().toISOString();
			const item = {
				canonicalUrl: null, cover: null, favicon: null, siteName: null, tags: [], note: "",
				folderId: null, entryId: null, selection: null, imageUrl: null,
				...body, _id: `item-${state.items.length + 1}`, folder: body.folderId ? { _id: "f-1", name: "Research" } : null,
				entry: body.entryId === inkpad._id ? { _id: inkpad._id, kind: "tool", slug: "inkpad", name: "Inkpad", logo: null } : null,
				private: true, createdAt: now, updatedAt: now,
			};
			state.items.push(item);
			return send(res, 201, { item, created: true });
		}
		case "POST /api/tool-requests":
			if (!authed) return send(res, 401, { error: "Unauthorized" });
			state.toolRequests.push(body);
			return send(res, 201, { ok: true, id: `req-${state.toolRequests.length}` });
		default:
			if (req.method === "DELETE" && url.pathname.startsWith("/api/me/library/items/")) {
				state.items = state.items.filter((i) => !url.pathname.endsWith(`/${i._id}`));
				return send(res, 200, { ok: true });
			}
			return send(res, 404, { error: "Not found" });
	}
}

const page = (title, head, main) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>${head}
<style>body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#171717;background:#fafafa}header{padding:20px 48px;border-bottom:1px solid #e5e5e5;background:#fff;font-weight:600}
main{max-width:760px;margin:72px auto;padding:0 24px}h1{font-size:44px;line-height:1.1;margin:0 0 16px}p{color:#525252;font-size:19px}
.cta{display:inline-block;margin-top:24px;padding:12px 20px;border-radius:10px;background:#171717;color:#fff;text-decoration:none}
@media (prefers-color-scheme:dark){body{background:#0a0a0a;color:#f5f5f5}header{background:#111;border-color:#262626}p{color:#a3a3a3}.cta{background:#f5f5f5;color:#0a0a0a}}</style>
</head><body>${main}</body></html>`;

function web(req, res) {
	const host = (req.headers.host ?? "").split(":")[0];
	const url = new URL(req.url ?? "/", WEB);
	if (host === "inkpad.test") {
		return send(res, 200, page("Inkpad: write long documents with AI",
			'<meta property="og:title" content="Inkpad"><meta property="og:description" content="Write and edit long documents with an AI that keeps your voice."><meta property="og:site_name" content="Inkpad">',
			'<header>Inkpad</header><main><h1>Write long documents with an AI that keeps your voice</h1><p>Drafts, edits and outlines in one place. Bring your own notes and style guide.</p><a class="cta" href="#">Start writing</a></main>'), "text/html");
	}
	if (host === "ledger-mcp.test") {
		return send(res, 200, page("Ledger MCP server: your accounts for any agent",
			'<meta property="og:title" content="Ledger MCP server"><meta property="og:description" content="Read and reconcile your bookkeeping from any MCP client."><meta property="og:site_name" content="Ledger MCP">',
			'<header>Ledger MCP</header><main><h1>Your books, for any agent</h1><p>An MCP server that reads and reconciles your bookkeeping from Claude, Cursor or any MCP client.</p><a class="cta" href="#">Install the server</a></main>'), "text/html");
	}
	if (url.pathname.startsWith("/pictures/")) return send(res, 200, picture(url.pathname), "image/svg+xml");
	const hard = casePages[host];
	if (hard) return send(res, 200, page(hard.title, hard.head, hard.main), "text/html");
	if (url.pathname === "/device") {
		state.approved = true; // The stand-in for approving the code on the website.
		return send(res, 200, page("Approve sign-in", "", "<main><h1>Device approved</h1><p>You can close this tab.</p></main>"), "text/html");
	}
	return send(res, 200, page("Update Night", "", "<main><h1>Update Night</h1></main>"), "text/html");
}

async function listen(handler, port) {
	const server = createServer((req, res) => void Promise.resolve(handler(req, res)).catch(() => send(res, 500, {})));
	await new Promise((done) => server.listen(port, "127.0.0.1", done));
	servers.push(server);
}

export async function startStandIn() {
	await listen(api, API_PORT);
	await listen(web, WEB_PORT);
}

export function stopStandIn() {
	for (const server of servers) server.close();
}

export async function until(check, what) {
	for (let i = 0; i < 100; i++) {
		if (check()) return;
		await new Promise((done) => setTimeout(done, 100));
	}
	assert.fail(`Timed out waiting: ${what}`);
}
