import { createServer as createHttpServer } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";

const e2eDirectory = path.dirname(fileURLToPath(import.meta.url));
const appDirectory = path.resolve(e2eDirectory, "..");
const appPort = 3101;

const publishedSkill = {
	_id: "fixture-entry-skill",
	kind: "skill",
	slug: "regression-skill",
	name: "Regression Fixture Skill",
	tagline: "A skill detail served from the deterministic browser fixture.",
	description: "This detail page was loaded through the public search flow.",
	homepageUrl: "https://example.test/skill",
	repoUrl: "https://example.test/skill-repository",
	docsUrl: "https://example.test/skill-docs",
	installSnippet: "bunx regression-skill",
	categories: ["Testing"],
	tags: ["regression", "e2e"],
	pricing: "free",
	pricingNotes: "Free for the fixture",
	priceEstimate: null,
	discountCode: null,
	discountValue: null,
	screenshots: [],
	ogImage: null,
	body: { overview: "A useful test fixture for public detail pages." },
	sponsored: false,
	featured: false,
	status: "published",
	createdAt: new Date("2026-09-18T12:00:00.000Z"),
	publishedAt: new Date("2026-09-20T12:00:00.000Z"),
	updatedAt: new Date("2026-09-21T12:00:00.000Z"),
	viewCount: 0,
	uniqueViewCount: 0,
};

const newsRows = [
	{
		_id: "news-alpha",
		title: "Alpha release notes",
		summary: "A published release note for the grid fixture.",
		sourceUrl: "https://example.test/alpha",
		sourceName: "Alpha source",
		postedAt: new Date("2026-09-20T12:00:00.000Z"),
		topics: ["release"],
		status: "published",
		aiProcessed: false,
		source: { kind: "manual" },
		createdAt: new Date("2026-09-20T12:00:00.000Z"),
	},
	{
		_id: "news-beta",
		title: "Beta tooling update",
		summary: "A draft tooling update for the grid fixture.",
		sourceUrl: "https://example.test/beta",
		sourceName: "Beta source",
		postedAt: new Date("2026-09-22T12:00:00.000Z"),
		topics: ["tools"],
		status: "draft",
		aiProcessed: false,
		source: { kind: "manual" },
		createdAt: new Date("2026-09-22T12:00:00.000Z"),
	},
	{
		_id: "news-zeta",
		title: "Zeta launch report",
		summary: "A second published report for the grid fixture.",
		sourceUrl: "https://example.test/zeta",
		sourceName: "Zeta source",
		postedAt: new Date("2026-09-21T12:00:00.000Z"),
		topics: ["launch"],
		status: "published",
		aiProcessed: true,
		source: { kind: "manual" },
		createdAt: new Date("2026-09-21T12:00:00.000Z"),
	},
];

const memberUser = {
	_id: "e2e-user",
	id: "e2e-user",
	name: "E2E Member",
	username: "e2e_member",
	email: "member@example.test",
	role: "user",
	image: null,
	banned: false,
	createdAt: new Date("2026-09-10T12:00:00.000Z"),
};

const adminUser = {
	_id: "e2e-admin",
	id: "e2e-admin",
	name: "E2E Admin",
	username: "e2e_admin",
	email: "admin@example.test",
	role: "admin",
	image: null,
	banned: false,
	createdAt: new Date("2026-09-01T12:00:00.000Z"),
};

const signupUser = {
	_id: "e2e-new-user",
	id: "e2e-new-user",
	name: "E2E New User",
	username: "new_member",
	email: "new.member@example.test",
	role: "user",
	image: null,
	banned: false,
	createdAt: new Date("2026-09-25T12:00:00.000Z"),
};

const createInitialState = () => ({
	idSequence: 1,
	session: {
		user: {
			id: adminUser.id,
			name: adminUser.name,
			username: adminUser.username,
			email: adminUser.email,
			role: "admin",
			image: null,
		},
	},
	entries: [
		structuredClone(publishedSkill),
		{
			_id: "fixture-entry-draft",
			kind: "tool",
			slug: "admin-fixture-tool",
			name: "Admin Fixture Tool",
			tagline: "A draft entry used to verify admin mutations.",
			description: "Fixture description",
			homepageUrl: "https://example.test/admin-tool",
			repoUrl: "https://example.test/admin-tool-repo",
			docsUrl: "https://example.test/admin-tool-docs",
			installSnippet: "bunx admin-fixture-tool",
			categories: ["Testing"],
			tags: ["e2e"],
			pricing: "free",
			featured: false,
			status: "draft",
			aiProcessed: false,
			pendingRequests: 1,
			brandId: null,
			sponsored: false,
			screenshots: [],
			createdAt: new Date("2026-09-23T12:00:00.000Z"),
			publishedAt: undefined,
		},
	],
	news: structuredClone(newsRows),
	brands: [],
	saves: [
		{
			_id: "save-member-skill",
			userId: memberUser.id,
			entryId: publishedSkill._id,
			collectionIds: [],
			tags: [],
			note: "Saved in the deterministic fixture",
			createdAt: new Date("2026-09-24T12:00:00.000Z"),
		},
	],
	views: [],
	collections: [],
	subscriptions: [
		{ _id: "subscription-member", userId: memberUser.id, tier: "pro", status: "active" },
	],
	users: [structuredClone(memberUser), structuredClone(adminUser), structuredClone(signupUser)],
	userListQueries: [],
	sessions: [
		{
			id: "session-member-1",
			token: "e2e-session-token",
			userId: memberUser.id,
			userAgent: "TanStack E2E browser",
			ipAddress: "127.0.0.1",
			expiresAt: new Date("2026-10-10T12:00:00.000Z"),
			createdAt: new Date("2026-09-24T12:00:00.000Z"),
		},
	],
	updateRequests: [
		{
			_id: "entry-request-1",
			entryId: "fixture-entry-draft",
			reasons: ["wrong-pricing"],
			comment: "The listed price is out of date.",
			status: "pending",
			createdAt: new Date("2026-09-24T12:00:00.000Z"),
		},
	],
	toolRequests: [
		{
			_id: "tool-request-1",
			url: "https://example.test/requested-tool",
			ogTitle: "Requested Tool",
			ogDescription: "A user submitted this tool for review.",
			userId: memberUser.id,
			note: "Please add this tool.",
			status: "pending",
			createdAt: new Date("2026-09-24T11:00:00.000Z"),
		},
	],
	sponsorships: [
		{
			_id: "sponsorship-1",
			slot: "starter",
			status: "active",
			companyName: "Fixture Sponsor",
			websiteUrl: "https://sponsor.example.test",
			startsAt: new Date("2026-09-01T12:00:00.000Z"),
			endsAt: new Date("2026-10-01T12:00:00.000Z"),
			createdAt: new Date("2026-09-01T12:00:00.000Z"),
		},
	],
	rawSources: [
		{
			_id: "raw-source-1",
			kind: "text-paste",
			url: "https://example.test/queued-source",
			ref: "scrape-job-1",
			processed: false,
			rawText: "https://example.test/queued-source",
		},
	],
	scrapeJobs: [
		{
			_id: "scrape-job-1",
			status: "done",
			sourceKind: "text-paste",
			inputSize: 1,
			extractedCount: 1,
			errors: [],
			createdAt: new Date("2026-09-24T10:00:00.000Z"),
		},
	],
	auditLogs: [],
	deviceActions: [],
		checkoutRequests: [],
		sponsorshipCheckoutRequests: [],
		sponsorshipOnboardRequests: [],
		sponsorshipCancelRequests: [],
		sponsorshipCancelAttempts: [],
		avatarRequests: [],
		brandLogoRequests: [],
		aiRequests: [],
	candidates: [],
	mongoCollections: {
		user: [
			{ _id: "e2e-user", id: "e2e-user", personalOrgId: "org-e2e-user" },
		],
		organization: [
			{ id: "org-e2e-user", searchWindowUsed: 2, chatWindowUsed: 1 },
		],
	},
});

const state = globalThis.__UPDATENIGHT_E2E_STATE__ = createInitialState();
export const e2eState = state;

export function resetE2EState() {
	Object.assign(state, createInitialState());
}

function sendJson(response, statusCode, value) {
	response.writeHead(statusCode, { "content-type": "application/json" });
	response.end(JSON.stringify(value));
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
		const slots = Object.fromEntries(Object.entries(maxSlots).map(([slot, max]) => {
			const activeCount = state.sponsorships.filter((sponsorship) => sponsorship.slot === slot && sponsorship.status === "active").length;
			return [slot, { maxSlots: max, activeCount, available: max === null || activeCount < max }];
		}));
		sendJson(response, 200, slots);
		return;
	}
	if (request.method === "POST" && requestUrl.pathname === "/api/sponsorships/checkout") {
		let body = "";
		for await (const chunk of request) body += chunk;
		let payload;
		try {
			payload = JSON.parse(body);
		} catch {
			sendJson(response, 400, { message: "Invalid checkout request" });
			return;
		}
		if (!["starter", "newsletter", "platinum", "spotlight"].includes(payload?.slot)) {
			sendJson(response, 400, { message: "Unknown sponsorship slot" });
			return;
		}
		state.sponsorshipCheckoutRequests.push({ slot: payload.slot });
		sendJson(response, 200, {
			url: `${process.env.VITE_SERVER_URL}/checkout?sponsorshipSlot=${encodeURIComponent(payload.slot)}`,
		});
		return;
	}
	if (request.method === "POST" && requestUrl.pathname === "/api/sponsorships/onboard") {
		let body = "";
		for await (const chunk of request) body += chunk;
		let payload;
		try {
			payload = JSON.parse(body);
		} catch {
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
		let body = "";
		for await (const chunk of request) body += chunk;
		let payload;
		try {
			payload = JSON.parse(body);
		} catch {
			sendJson(response, 400, { error: "Invalid sponsorship cancellation request" });
			return;
		}
		state.sponsorshipCancelAttempts.push({ cookie: sessionCookie, payload });
		if (!/(?:^|;\s*)un_e2e_session=admin(?:;|$)/.test(sessionCookie)) {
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
		for await (const _chunk of request) {
			// Consume the upload body so the browser can complete the request.
		}
		const token = request.headers.cookie?.match(/(?:^|;\s*)un_e2e_session=([^;]+)/)?.[1];
		const userId = token === "member" ? "e2e-user" : token === "new-user" ? "e2e-new-user" : token === "admin" ? "e2e-admin" : null;
		const user = state.users.find((candidate) => candidate.id === userId);
		if (!user) {
			sendJson(response, 401, { error: "Not signed in" });
			return;
		}
		const image = `https://example.test/avatars/${user.id}-${state.avatarRequests.length + 1}.png`;
		user.image = image;
		state.avatarRequests.push({ userId, action: "upload", image });
		sendJson(response, 200, { image });
		return;
	}
	if (request.method === "DELETE" && requestUrl.pathname === "/api/profile/avatar") {
		const token = request.headers.cookie?.match(/(?:^|;\s*)un_e2e_session=([^;]+)/)?.[1];
		const userId = token === "member" ? "e2e-user" : token === "new-user" ? "e2e-new-user" : token === "admin" ? "e2e-admin" : null;
		const user = state.users.find((candidate) => candidate.id === userId);
		if (!user) {
			sendJson(response, 401, { error: "Not signed in" });
			return;
		}
		user.image = null;
		state.avatarRequests.push({ userId, action: "remove" });
		sendJson(response, 200, { ok: true });
		return;
	}
	const brandLogoPath = requestUrl.pathname.match(/^\/api\/brands\/([^/]+)\/logo$/);
	if (request.method === "POST" && brandLogoPath) {
		for await (const _chunk of request) {
			// Consume the upload body so the browser can complete the request.
		}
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
		let body = "";
		for await (const chunk of request) body += chunk;
		let payload;
		try {
			payload = JSON.parse(body);
		} catch {
			sendJson(response, 400, { error: "Invalid chat request" });
			return;
		}
		state.aiRequests.push(payload);
		const lastMessage = payload.messages?.at(-1);
		const userText = lastMessage?.parts?.find((part) => part.type === "text")?.text ?? lastMessage?.content ?? "";
		const chunks = [
			{ type: "start", messageId: "assistant-e2e" },
			{ type: "text-start", id: "text-e2e" },
			{ type: "text-delta", id: "text-e2e", delta: `E2E assistant reply: ${userText}` },
			{ type: "text-end", id: "text-e2e" },
			{ type: "finish", finishReason: "stop" },
		];
		const stream = `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}data: [DONE]\n\n`;
		response.writeHead(200, {
			"Access-Control-Allow-Credentials": "true",
			"Access-Control-Allow-Origin": request.headers.origin ?? "*",
			"Cache-Control": "no-cache",
			"Content-Type": "text/event-stream",
			"X-Vercel-AI-UI-Message-Stream": "v1",
			Vary: "Origin",
		});
		response.end(stream);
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
		let body = "";
		for await (const chunk of request) body += chunk;
		let parsedBody;
		try {
			parsedBody = JSON.parse(body);
		} catch {
			sendJson(response, 400, { error: "Invalid search request" });
			return;
		}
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
process.env.VITE_SERVER_URL = `http://127.0.0.1:${fixtureAddress.port}`;

const plugin = {
	name: "updatenight-e2e-fixtures",
	enforce: "pre",
	resolveId(source) {
		if (source === "@updatenight/db") return "virtual:updatenight-e2e-db";
		if (source === "@updatenight/auth") return "virtual:updatenight-e2e-auth";
		if (source === "@updatenight/scraper") return "virtual:updatenight-e2e-scraper";
		if (source === "@updatenight/ai") return "virtual:updatenight-e2e-ai";
		if (source === "@/middleware/auth") return "virtual:updatenight-e2e-auth-middleware";
		if (source === "@/lib/auth-client") return "virtual:updatenight-e2e-auth-client";
		if (source === "@updatenight/payments") return "virtual:updatenight-e2e-payments";
		return undefined;
	},
	load(id) {
		if (id === "virtual:updatenight-e2e-db") {
			return readFileSync(path.join(e2eDirectory, "db-fixture.mjs"), "utf8");
		}
		if (id === "virtual:updatenight-e2e-auth") {
			return readFileSync(path.join(e2eDirectory, "auth-api-fixture.mjs"), "utf8");
		}
		if (id === "virtual:updatenight-e2e-scraper") {
			return readFileSync(path.join(e2eDirectory, "scraper-fixture.mjs"), "utf8");
		}
		if (id === "virtual:updatenight-e2e-ai") {
			return readFileSync(path.join(e2eDirectory, "ai-fixture.mjs"), "utf8");
		}
		if (id === "virtual:updatenight-e2e-auth-middleware") {
			return readFileSync(path.join(e2eDirectory, "auth-middleware-fixture.mjs"), "utf8");
		}
		if (id === "virtual:updatenight-e2e-auth-client") {
			return readFileSync(path.join(e2eDirectory, "auth-client-fixture.mjs"), "utf8");
		}
		if (id === "virtual:updatenight-e2e-payments") {
			return readFileSync(path.join(e2eDirectory, "payments-fixture.mjs"), "utf8");
		}
		return undefined;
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
