import { createServer as createHttpServer } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";
import { cookieValue, drainBody, readJsonBody, sendChatStream } from "@updatenight/config/e2e/http-fixtures";
import { createInitialState, publishedSkill } from "./fixture-server.initial-state.mjs";

const e2eDirectory = path.dirname(fileURLToPath(import.meta.url));
const appDirectory = path.resolve(e2eDirectory, "..");
const appPort = 3101;

const state = globalThis.__UPDATENIGHT_E2E_STATE__ = createInitialState();
export const e2eState = state;

export function resetE2EState() {
	Object.assign(state, createInitialState());
}

function sendJson(response, statusCode, value) {
	response.writeHead(statusCode, { "content-type": "application/json" });
	response.end(JSON.stringify(value));
}

// The signed-in fixture user of the un_e2e_session cookie, or undefined.
const SESSION_USERS = { member: "e2e-user", "new-user": "e2e-new-user", admin: "e2e-admin" };
function signedInUser(request) {
	const token = cookieValue(request.headers.cookie, "un_e2e_session");
	const userId = Object.hasOwn(SESSION_USERS, token ?? "") ? SESSION_USERS[token] : null;
	return state.users.find((candidate) => candidate.id === userId);
}

const fixtureApi = createHttpServer(async (request, response) => {
	const requestUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "127.0.0.1"}`);
	const origin = request.headers.origin;
	response.setHeader("Access-Control-Allow-Origin", origin ?? "*");
	response.setHeader("Vary", "Origin");
	if (origin) response.setHeader("Access-Control-Allow-Credentials", "true");
	if (request.method === "OPTIONS") {
		response.writeHead(204, {
			"Access-Control-Allow-Headers": request.headers["access-control-request-headers"] ?? "content-type",
			"Access-Control-Allow-Methods": "DELETE, POST, OPTIONS",
		});
		response.end();
		return;
	}
	if (request.method === "GET" && requestUrl.pathname === "/api/sponsorships/slots") {
		const maxSlots = { starter: 5, newsletter: 3, platinum: 1, spotlight: null };
		const kinds = ["tool", "skill", "mcp", "component-library", "component"];
		const running = (slot) => state.sponsorships.filter((sponsorship) => sponsorship.slot === slot && sponsorship.status === "active");
		const slots = Object.fromEntries(Object.entries(maxSlots).map(([slot, max]) => {
			const activeCount = running(slot).length;
			const hidden = slot === "newsletter";
			const summary = { maxSlots: max, activeCount, hidden, available: !hidden && (max === null || activeCount < max) };
			if (slot !== "starter") {
				return [slot, summary];
			}
			// Sold per kind: a running row without a kind counts as a tool.
			const byKind = Object.fromEntries(kinds.map((kind) => {
				const count = running(slot).filter((sponsorship) => (sponsorship.kind ?? "tool") === kind).length;
				return [kind, { activeCount: count, available: count < max }];
			}));
			return [slot, { ...summary, perKind: true, byKind }];
		}));
		sendJson(response, 200, slots);
		return;
	}
	if (request.method === "POST" && requestUrl.pathname === "/api/sponsorships/checkout") {
		const payload = await readJsonBody(request);
		if (payload === undefined) {
			sendJson(response, 400, { message: "Invalid checkout request" });
			return;
		}
		if (!["starter", "newsletter", "platinum", "spotlight"].includes(payload?.slot)) {
			sendJson(response, 400, { message: "Unknown sponsorship slot" });
			return;
		}
		if (payload.slot === "starter" && !payload.kind) {
			sendJson(response, 400, { error: "Choose the kind of entry this placement is for." });
			return;
		}
		state.sponsorshipCheckoutRequests.push(payload.kind ? { slot: payload.slot, kind: payload.kind } : { slot: payload.slot });
		sendJson(response, 200, {
			url: `${process.env.VITE_SERVER_URL}/checkout?sponsorshipSlot=${encodeURIComponent(payload.slot)}`,
		});
		return;
	}
	if (request.method === "POST" && requestUrl.pathname === "/api/sponsorships/onboard") {
		const payload = await readJsonBody(request);
		if (payload === undefined) {
			sendJson(response, 400, { message: "Invalid onboarding request" });
			return;
		}
		if (payload?.token !== "fixture-onboarding-token") {
			sendJson(response, 400, { message: "Invalid onboarding token" });
			return;
		}
		state.sponsorshipOnboardRequests.push(payload);
		state.sponsorships.push({
			_id: `sponsorship-onboard-${state.idSequence++}`,
			slot: "starter",
			status: "pending",
			companyName: payload.companyName,
			websiteUrl: payload.websiteUrl,
			logoUrl: payload.logoUrl,
			ctaText: payload.ctaText,
			ctaUrl: payload.ctaUrl,
			adCopy: payload.adCopy,
			createdAt: new Date(),
		});
		sendJson(response, 200, { ok: true });
		return;
	}
	if (request.method === "POST" && requestUrl.pathname === "/api/admin/sponsorships/bulk-cancel") {
		const sessionCookie = request.headers.cookie ?? "";
		const payload = await readJsonBody(request);
		if (payload === undefined) {
			sendJson(response, 400, { error: "Invalid sponsorship cancellation request" });
			return;
		}
		state.sponsorshipCancelAttempts.push({ cookie: sessionCookie, payload });
		if (cookieValue(sessionCookie, "un_e2e_session") !== "admin") {
			sendJson(response, 401, { error: "Admin session required" });
			return;
		}
		if (!Array.isArray(payload?.ids) || payload.ids.some((id) => typeof id !== "string")) {
			sendJson(response, 400, { error: "Invalid sponsorship IDs" });
			return;
		}
		state.sponsorshipCancelRequests.push({ ids: payload.ids });
		for (const sponsorship of state.sponsorships) {
			if (payload.ids.includes(sponsorship._id)) sponsorship.status = "canceled";
		}
		sendJson(response, 200, { ok: true });
		return;
	}
	if (request.method === "POST" && requestUrl.pathname === "/api/profile/avatar") {
		await drainBody(request);
		const user = signedInUser(request);
		if (!user) {
			sendJson(response, 401, { error: "Not signed in" });
			return;
		}
		const image = `https://example.test/avatars/${user.id}-${state.avatarRequests.length + 1}.png`;
		user.image = image;
		state.avatarRequests.push({ userId: user.id, action: "upload", image });
		sendJson(response, 200, { image });
		return;
	}
	if (request.method === "DELETE" && requestUrl.pathname === "/api/profile/avatar") {
		const user = signedInUser(request);
		if (!user) {
			sendJson(response, 401, { error: "Not signed in" });
			return;
		}
		user.image = null;
		state.avatarRequests.push({ userId: user.id, action: "remove" });
		sendJson(response, 200, { ok: true });
		return;
	}
	const brandLogoPath = requestUrl.pathname.match(/^\/api\/brands\/([^/]+)\/logo$/);
	if (request.method === "POST" && brandLogoPath) {
		await drainBody(request);
		const slug = decodeURIComponent(brandLogoPath[1]);
		const brand = state.brands.find((candidate) => candidate.slug === slug);
		if (!brand) {
			sendJson(response, 404, { error: "Brand not found" });
			return;
		}
		brand.logo = `https://example.test/brands/${slug}.png`;
		state.brandLogoRequests.push({ slug, logo: brand.logo });
		sendJson(response, 200, { logo: brand.logo });
		return;
	}
	if (request.method === "POST" && requestUrl.pathname === "/ai") {
		const payload = await readJsonBody(request);
		if (payload === undefined) {
			sendJson(response, 400, { error: "Invalid chat request" });
			return;
		}
		state.aiRequests.push(payload);
		const lastMessage = payload.messages?.at(-1);
		const userText = lastMessage?.parts?.find((part) => part.type === "text")?.text ?? lastMessage?.content ?? "";
		sendChatStream(request, response, `E2E assistant reply: ${userText}`);
		return;
	}
	if (request.method === "GET" && requestUrl.pathname === "/checkout") {
		const tier = requestUrl.searchParams.get("tier") ?? "unknown";
		const period = requestUrl.searchParams.get("period") ?? "unknown";
		const sponsorshipSlot = requestUrl.searchParams.get("sponsorshipSlot") ?? "";
		response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
		response.end(`<html><body><h1>E2E checkout</h1><p>${tier} ${period} ${sponsorshipSlot}</p></body></html>`);
		return;
	}
	if (request.method === "POST" && request.url === "/api/search") {
		const parsedBody = await readJsonBody(request);
		if (
			!parsedBody ||
			typeof parsedBody !== "object" ||
			Array.isArray(parsedBody) ||
			typeof parsedBody.q !== "string"
		) {
			sendJson(response, 400, { error: "Invalid search request" });
			return;
		}
		const { q } = parsedBody;
		const normalizedQuery = String(q).toLowerCase();
		const items = normalizedQuery.includes("regression") || normalizedQuery.includes("skill")
			? [
					{
						entryId: publishedSkill._id,
						score: 0.99,
						kind: "skill",
						slug: publishedSkill.slug,
						name: publishedSkill.name,
						tagline: publishedSkill.tagline,
						categories: publishedSkill.categories,
						pricing: publishedSkill.pricing,
						status: "published",
					},
				]
			: [];
		sendJson(response, 200, {
			items,
			total: items.length,
			query: q,
			blurred: false,
		});
		return;
	}

	if (request.url === "/health") {
		sendJson(response, 200, { ok: true });
		return;
	}

	sendJson(response, 404, { error: "Fixture endpoint not found" });
});

await new Promise((resolve) => fixtureApi.listen(0, "127.0.0.1", resolve));
const fixtureAddress = fixtureApi.address();
if (!fixtureAddress || typeof fixtureAddress === "string") {
	throw new Error("Could not bind the TanStack E2E fixture API");
}
// The advertising plans are off by default; the e2e flows test them.
process.env.VITE_ADS_ENABLED = "true";
process.env.VITE_SERVER_URL = `http://127.0.0.1:${fixtureAddress.port}`;

// Workspace modules the fixture app gets from e2e/ instead: import name,
// virtual module id and the file whose text is served for it.
const FIXTURE_MODULES = [
	["@updatenight/db", "virtual:updatenight-e2e-db", "db-fixture.mjs"],
	["@updatenight/auth", "virtual:updatenight-e2e-auth", "auth-api-fixture.mjs"],
	["@updatenight/scraper", "virtual:updatenight-e2e-scraper", "scraper-fixture.mjs"],
	["@updatenight/ai", "virtual:updatenight-e2e-ai", "ai-fixture.mjs"],
	["@/middleware/auth", "virtual:updatenight-e2e-auth-middleware", "auth-middleware-fixture.mjs"],
	["@/lib/auth-client", "virtual:updatenight-e2e-auth-client", "auth-client-fixture.mjs"],
	["@updatenight/payments", "virtual:updatenight-e2e-payments", "payments-fixture.mjs"],
];

const plugin = {
	name: "updatenight-e2e-fixtures",
	enforce: "pre",
	resolveId(source) {
		return FIXTURE_MODULES.find(([name]) => name === source)?.[1];
	},
	load(id) {
		const file = FIXTURE_MODULES.find(([, virtualId]) => virtualId === id)?.[2];
		return file ? readFileSync(path.join(e2eDirectory, file), "utf8") : undefined;
	},
};

const vite = await createViteServer({
	root: appDirectory,
	configFile: path.join(appDirectory, "vite.config.ts"),
	plugins: [plugin],
	optimizeDeps: {
		include: ["@ai-sdk/react", "ai", "@base-ui/react/tabs", "motion/react", "react-use-measure"],
	},
	server: { host: "127.0.0.1", port: appPort, strictPort: true },
});

await vite.listen();
console.log(`TanStack E2E fixture app listening at http://127.0.0.1:${appPort}`);

export async function closeE2EApp() {
	fixtureApi.closeAllConnections();
	await vite.close();
	await new Promise((resolve, reject) =>
		fixtureApi.close((error) => (error ? reject(error) : resolve())),
	);
}
