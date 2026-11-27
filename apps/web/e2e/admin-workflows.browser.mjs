import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer as createHttpServer } from "node:http";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { stderr } from "node:process";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright";

const repositoryRoot = resolve(import.meta.dirname, "../../..");
const webRoot = resolve(repositoryRoot, "apps/web");
const ADMIN_EVENT_PATH = /^\/api\/admin\/events\/([^/]+)$/;
const ADMIN_ENTRY_PATH = /^\/api\/admin\/entries\/([^/]+)$/;
const ADMIN_ENTRY_HARD_DELETE_PATH = /^\/api\/admin\/entries\/([^/]+)\/hard$/;
const ADMIN_ENTRY_PROCESS_PATH = /^\/api\/admin\/entries\/([^/]+)\/process$/;
const ADMIN_ENTRY_BULK_PATH =
	/^\/api\/admin\/entries\/bulk-(process|publish|archive|hard-delete)$/;
const ADMIN_ENTRY_UPDATE_REQUEST_LIST_PATH =
	/^\/api\/admin\/entries\/([^/]+)\/update-requests$/;
const ADMIN_ENTRY_UPDATE_REQUEST_PATH =
	/^\/api\/admin\/entries\/_\/update-requests\/([^/]+)$/;
const ADMIN_NEWS_ITEM_PATH = /^\/api\/admin\/news\/([^/]+)$/;
const ADMIN_NEWS_PROCESS_PATH = /^\/api\/admin\/news\/([^/]+)\/process$/;
const ADMIN_BRAND_ITEM_PATH = /^\/api\/admin\/brands\/([^/]+)$/;
const PUBLIC_BRAND_ENTRIES_PATH = /^\/api\/brands\/([^/]+)\/entries$/;
const PUBLIC_BRAND_CLAIM_PATH = /^\/api\/brands\/([^/]+)\/claim$/;
const PUBLIC_BRAND_PATH = /^\/api\/brands\/([^/]+)$/;
const ADMIN_USER_SESSION_LIST_PATH = /^\/api\/admin\/users\/([^/]+)\/sessions$/;
const BROWSE_TOOLS_LINK = /^Tools/;
const BROWSE_PUBLISHERS_LINK = /^Publishers/;
const ADMIN_USER_SESSION_REVOKE_PATH =
	/^\/api\/admin\/users\/_\/sessions\/([^/]+)$/;
const ADMIN_USER_BULK_ACTION_PATH =
	/^\/api\/admin\/users\/bulk-(delete|unban)$/;
const ADMIN_USER_ACTION_PATH =
	/^\/api\/admin\/users\/([^/]+)\/(role|ban|unban|revoke-sessions)$/;
const ADMIN_USER_ITEM_PATH = /^\/api\/admin\/users\/([^/]+)$/;
const ADMIN_JOB_PATH = /^\/api\/admin\/jobs\/([^/]+)$/;
const ADMIN_SOURCE_ACTION_PATH =
	/^\/api\/admin\/scrape\/(github|discord|telegram)-(import|trigger)$/;
const NEWS_BULK_MUTATIONS = {
	"/api/admin/news/bulk-process": (item) => {
		item.aiProcessed = true;
	},
	"/api/admin/news/bulk-publish": (item) => {
		item.status = "published";
	},
};
const TOOL_REQUEST_REVIEW_PATH =
	/^\/api\/tool-requests\/admin\/([^/]+)\/reviewed$/;
const ADMIN_CLAIM_ACTION_PATH =
	/^\/api\/admin\/brand-claims\/([^/]+)\/(approve|reject)$/;
const PUBLIC_EVENT_DETAIL_PATH = /^\/api\/community\/events\/([^/]+)$/;
const PUBLIC_EVENT_PARTICIPATION_PATH =
	/^\/api\/community\/events\/([^/]+)\/(join|leave)$/;
const LIBRARY_SAVE_PATH = /^\/api\/library\/saves\/([^/]+)$/;
const LIBRARY_COLLECTION_PATH = /^\/api\/library\/collections\/([^/]+)$/;
const PUBLIC_ENTRY_DETAIL_PATH = /^\/api\/entries\/(tool|skill|mcp)\/([^/]+)$/;
const PUBLIC_ENTRY_UPDATE_REQUEST_PATH =
	/^\/api\/entries\/(tool|skill|mcp)\/([^/]+)\/update-requests$/;
const PUBLIC_PERSON_PATH = /^\/api\/community\/people\/([^/]+)$/;
const COMMUNITY_POST_LIKE_PATH = /^\/api\/community\/feed\/([^/]+)\/like$/;
const COMMUNITY_POST_COMMENTS_PATH =
	/^\/api\/community\/feed\/([^/]+)\/comments$/;
const ORGANIZATION_TOOLS_PATH = /^\/api\/organizations\/([^/]+)\/tools$/;
const ORGANIZATION_TOOL_PATH =
	/^\/api\/organizations\/([^/]+)\/tools\/([^/]+)$/;
const ORGANIZATION_TOOL_SUBMIT_PATH =
	/^\/api\/organizations\/([^/]+)\/tools\/([^/]+)\/submit$/;
const COMMUNITY_PROJECT_PATH = /^\/api\/community\/projects\/([^/]+)$/;
const ORGANIZATION_LOGO_PATH = /^\/api\/organizations\/([^/]+)\/logo$/;
const COMPONENT_LIBRARY_PATH = /^\/api\/entries\/component-library\/([^/]+)$/;
const COMPONENT_DETAIL_PATH = /^\/api\/entries\/component\/([^/]+)\/([^/]+)$/;
const PUBLISHER_CARD_NAME = /Example Publisher/;
const COMPONENT_LIBRARY_LINK_NAME = /Regression UI Library/;
const USAGE_RESET_DESCRIPTION =
	/Resets after 24h of first use\s*·\s*searches \+ AI chats/;
const DELETE_ENTRY_CONFIRMATION = "Delete 1 entry?";
const DELETE_BRAND_CONFIRMATION = "Delete 1 publisher?";
const UPDATE_REQUEST_MENU_NAME = "Update requests 2";
const UPDATE_REQUEST_SUCCESS_TEXT =
	"Thanks! We've received your request for Example tool and will review it soon.";
const LOGIN_URL = /\/login(?:\?|$)/;
const SORT_MENU_NAME = /^Sort(?:\s+\d+)?$/;
const URL_MATCH_RE = /https?:\/\//g;
const nextBin = createRequire(resolve(webRoot, "package.json")).resolve(
	"next/dist/bin/next"
);
const seedEvent = {
	description: "Build a small, useful tool over a weekend.",
	endsAt: "2030-06-01T18:00:00.000Z",
	id: "event-seed",
	location: "Online",
	mode: "online",
	organizerHandle: "night-admin",
	organizerName: "Night Admin",
	participantCount: 4,
	prize: "",
	startsAt: "2030-06-01T10:00:00.000Z",
	status: "published",
	tags: ["build"],
	title: "Weekend build challenge",
	type: "challenge",
};
const seedClaim = {
	_id: "claim-1",
	brandId: "brand-1",
	brandName: "Example Publisher",
	brandSlug: "example-publisher",
	createdAt: "2030-01-01T00:00:00.000Z",
	orgId: "organization-1",
	status: "pending",
	userId: "user-1",
};
const seedRejectClaim = {
	_id: "claim-2",
	brandId: "brand-2",
	brandName: "Second Publisher",
	brandSlug: "second-publisher",
	createdAt: "2030-01-02T00:00:00.000Z",
	orgId: "organization-2",
	status: "pending",
	userId: "user-2",
};
const seedEntry = {
	_id: "entry-1",
	aiProcessed: false,
	brandId: null,
	body: {
		gettingStarted: "Initial setup",
		keyFeatures: ["Initial feature"],
		limitations: "Initial limitation",
		overview: "Initial overview",
		useCases: "Initial use case",
	},
	categories: ["AI"],
	createdAt: "2030-01-01T00:00:00.000Z",
	description: "A useful example tool.",
	docsUrl: "https://example.test/docs",
	featured: false,
	homepageUrl: "https://example.test",
	installSnippet: "bun add example",
	kind: "tool",
	name: "Example tool",
	ogImage: "",
	pendingRequests: 0,
	pricing: "free",
	publishedAt: undefined,
	repoUrl: "https://example.test/repo",
	slug: "example-tool",
	status: "draft",
	tagline: "Build faster",
	tags: ["AI"],
};
const seedPublicSkill = {
	...seedEntry,
	_id: "entry-skill",
	installSnippet: "npx skill install example-skill",
	kind: "skill",
	name: "Example skill",
	slug: "example-skill",
	status: "published",
	tagline: "Review changes with confidence",
};
const seedPublicMcp = {
	...seedEntry,
	_id: "entry-2",
	installSnippet: "npx mcp install example-mcp",
	kind: "mcp",
	name: "Example MCP",
	slug: "example-mcp",
	status: "published",
	tagline: "Connect your tools",
};
const seedNews = {
	_id: "news-1",
	aiProcessed: false,
	createdAt: "2030-01-01T00:00:00.000Z",
	postedAt: "2030-01-01T00:00:00.000Z",
	sourceName: "Example News",
	sourceUrl: "https://example.test/story",
	status: "draft",
	summary: "A short update.",
	title: "Example product update",
	topics: ["tools"],
};
const seedSecondNews = {
	...seedNews,
	_id: "news-2",
	sourceName: "Second News Source",
	title: "Alpha product update",
};
const seedToolRequest = {
	_id: "request-1",
	createdAt: "2030-01-01T00:00:00.000Z",
	note: "Please review this listing.",
	ogTitle: "Example tool",
	orgId: "organization-1",
	publisherName: "Example Publisher",
	status: "pending",
	url: "https://example.test/tool",
	userId: "user-1",
};
const seedSponsorship = {
	_id: "sponsorship-1",
	companyName: "Example Company",
	endsAt: "2030-12-31T00:00:00.000Z",
	slot: "starter",
	startsAt: "2030-01-01T00:00:00.000Z",
	status: "pending",
	websiteUrl: "https://example.test",
};
const seedCancelSponsorship = {
	_id: "sponsorship-2",
	companyName: "Second Company",
	endsAt: "2030-12-31T00:00:00.000Z",
	slot: "newsletter",
	startsAt: "2030-01-01T00:00:00.000Z",
	status: "pending",
	websiteUrl: "https://second.example.test",
};
const seedCommunityEvent = {
	description: "Build a tool and share the result with other developers.",
	endsAt: "2030-08-10T18:00:00.000Z",
	id: "community-event-1",
	joined: false,
	location: "Online",
	mode: "online",
	organizer: { handle: "updatenight", name: "Update Night" },
	participantCount: 4,
	prize: "",
	startsAt: "2030-08-10T10:00:00.000Z",
	tags: ["AI", "testing"],
	title: "Regression community hackathon",
	type: "hackathon",
};
const seedBrand = {
	_id: "brand-1",
	createdAt: "2030-01-01T00:00:00.000Z",
	description: "Example publisher tools.",
	entryCount: 2,
	name: "Example Publisher",
	slug: "example-publisher",
	verified: false,
	website: "https://example.test",
};
const seedUser = {
	banExpires: null,
	banned: false,
	createdAt: "2030-01-01T00:00:00.000Z",
	email: "builder@example.test",
	id: "user-1",
	name: "Example Builder",
	role: "user",
};
const seedOtherUser = {
	banExpires: null,
	banned: false,
	createdAt: "2030-01-02T00:00:00.000Z",
	email: "another@example.test",
	id: "user-2",
	name: "Other Builder",
	role: "user",
};
const seedPublicProfile = {
	accountType: "builder",
	bio: "I build small tools for software teams.",
	displayName: "Regression Builder",
	handle: "regression-builder",
	headline: "Building useful AI tools",
	isPublic: true,
	location: "Singapore",
	openToWork: true,
	projectCount: 2,
	skills: ["TypeScript", "AI"],
	websiteUrl: "https://portfolio.example.test",
};
const seedShowcaseProject = {
	category: "AI",
	coverStyle: "blue",
	createdAt: "2030-03-01T00:00:00.000Z",
	demoUrl: "https://demo.example.test",
	description: "A published project used by the browser regression suite.",
	id: "public-project-1",
	owner: { handle: "regression-builder", name: "Regression Builder" },
	sourceUrl: "https://github.com/example/project",
	tagline: "A complete project detail flow.",
	tags: ["AI", "testing"],
	title: "Regression Project",
	type: "website",
};
const seedSecondShowcaseProject = {
	...seedShowcaseProject,
	category: "Open source",
	id: "public-project-2",
	title: "Open Source Regression Kit",
	type: "open-source",
};
const seedTalentProfiles = [
	seedPublicProfile,
	{
		accountType: "builder",
		bio: "Design systems and accessible interfaces.",
		displayName: "Design Builder",
		handle: "design-builder",
		headline: "Designing product interfaces",
		isPublic: true,
		location: "Tokyo",
		openToWork: false,
		projectCount: 1,
		skills: ["Product design", "Open source"],
		websiteUrl: "https://design.example.test",
	},
];
const seedComponentLibrary = {
	_id: "library-1",
	categories: ["React", "UI"],
	componentCount: 1,
	description: "A small component library for browser workflow coverage.",
	docsUrl: "https://ui.example.test/docs",
	homepageUrl: "https://ui.example.test",
	kind: "component-library",
	name: "Regression UI Library",
	repoUrl: "https://github.com/example/ui-library",
	slug: "regression-ui",
	status: "published",
	tagline: "Useful controls with working previews.",
	tags: ["React", "components"],
};
const seedComponent = {
	_id: "component-1",
	categories: ["Settings"],
	componentPreview: { demoId: "switch", type: "demo" },
	componentLibrarySlug: "regression-ui",
	componentSlug: "email-notifications",
	description: "A preference switch that changes state when activated.",
	docsUrl: "https://ui.example.test/docs/notifications",
	homepageUrl: "https://ui.example.test/components/notifications",
	installSnippet: "bun add @example/ui",
	kind: "component",
	name: "Email Notifications Toggle",
	repoUrl: "https://github.com/example/ui-library/tree/main/notifications",
	screenshots: [],
	slug: "regression-ui-email-notifications",
	status: "published",
	tagline: "A setting with a visible, keyboard-accessible state.",
	tags: ["settings", "accessibility"],
};
const seedAccountUsage = {
	chatCostWeight: 1,
	chatWindowHours: 24,
	chatWindowLimit: 5,
	chatWindowResetAt: null,
	chatWindowUsed: 4,
	searchCostWeight: 1,
	searchWindowHours: 24,
	searchWindowLimit: 3,
	searchWindowResetAt: null,
	searchWindowUsed: 2,
};
const seedSponsorshipSlots = {
	starter: { activeCount: 4, available: true, maxSlots: 5 },
	newsletter: { activeCount: 2, available: true, maxSlots: 3 },
	platinum: { activeCount: 1, available: false, maxSlots: 1 },
	spotlight: { activeCount: 0, available: true, maxSlots: null },
};
const seedOrganization = {
	id: "organization-1",
	invitations: [
		{
			email: "existing-invite@example.test",
			expiresAt: "2030-02-01T00:00:00.000Z",
			id: "invitation-1",
			role: "member",
			status: "pending",
		},
	],
	logo: null,
	members: [
		{
			id: "membership-owner",
			role: "owner",
			userId: "e2e-user",
			user: {
				email: "user@example.test",
				id: "e2e-user",
				image: null,
				name: "E2E User",
			},
		},
		{
			id: "membership-member",
			role: "member",
			userId: "member-user-2",
			user: {
				email: "member@example.test",
				id: "member-user-2",
				image: null,
				name: "Member Builder",
			},
		},
	],
	name: "E2E Organization",
	slug: "e2e-organization",
};
let browser;
let mockApi;
let nextProcess;
let apiUrl;
let webUrl;
let nextOutput = "";
let eventSequence = 0;
const onlyFlows =
	process.env.WEB_E2E_ONLY?.toLowerCase()
		.split(",")
		.map((name) => name.trim())
		.filter(Boolean) ?? [];
let selectedFlowCount = 0;
const openContexts = new Set();
const pageErrors = new WeakMap();
const state = {
	apiCalls: [],
	lastPayload: undefined,
	logoUploads: [],
	searchRequests: [],
	aiRequests: [],
	publicUpdateRequests: [],
	waitlistSignups: [],
	waitlistFailure: false,
	billingCheckouts: [],
	sponsorshipOnboardings: [],
	sponsorshipCheckouts: [],
	sponsorshipCheckoutFailure: false,
	sponsorshipSlots: {},
	communityEvents: [],
	communityPosts: [],
	publicNews: [],
	brands: [],
	claims: [],
	entries: [],
	updateRequests: [],
	publicEntries: [],
	events: [],
	news: [],
	sponsorships: [],
	toolRequests: [],
	users: [],
	sessions: [],
	jobs: [],
	publicToolRequests: [],
	publicToolRequestSubmissions: [],
	publicToolRequestPreviews: [],
	publicToolRequestFailure: false,
	backfill: { errors: 0, processed: 0, updated: 0 },
	imageStats: { missingOg: 3, missingShot: 2, total: 5 },
	impersonatedBy: undefined,
	collections: [],
	saves: [],
	profile: { image: null, name: "E2E User", username: "e2e-user" },
	organizations: [],
	activeOrganizationId: null,
	organizationLogoUploads: [],
	talentProfiles: [],
	publicProfile: null,
	portfolioProjects: [],
	organizationTools: [],
	authCalls: [],
	authUser: undefined,
	accountUsage: { ...seedAccountUsage },
	subscriptionTier: "free",
	scrapeStatus: {
		entries: { draft: 2 },
		news: { draft: 1 },
		rawSources: { github: { processed: 4, unprocessed: 2 } },
		recentJobs: [],
	},
};

function sendJson(request, response, payload, status = 200, extraHeaders = {}) {
	const origin = request.headers.origin;
	response.writeHead(status, {
		"Access-Control-Allow-Credentials": "true",
		"Access-Control-Allow-Headers": "content-type",
		"Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
		"Access-Control-Allow-Origin": origin ?? "*",
		"Content-Type": "application/json",
		Vary: "Origin",
		...extraHeaders,
	});
	response.end(JSON.stringify(payload));
}

async function readJson(request) {
	const chunks = [];
	for await (const chunk of request) {
		chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
	}
	try {
		return JSON.parse(Buffer.concat(chunks).toString("utf8"));
	} catch {
		return;
	}
}

function eventInputIsValid(value) {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof value.title === "string" &&
		typeof value.description === "string" &&
		typeof value.startsAt === "string" &&
		typeof value.endsAt === "string" &&
		typeof value.location === "string" &&
		(value.mode === "online" || value.mode === "in-person") &&
		typeof value.prize === "string" &&
		Array.isArray(value.tags) &&
		value.tags.every((tag) => typeof tag === "string") &&
		["challenge", "hackathon", "meetup"].includes(value.type) &&
		(value.registrationUrl === undefined ||
			typeof value.registrationUrl === "string")
	);
}

function mockSession(request) {
	const role = request.headers.cookie
		?.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith("e2e-role="))
		?.slice("e2e-role=".length);
	if (!role) {
		return null;
	}
	const now = "2030-01-01T00:00:00.000Z";
	return {
		session: {
			createdAt: now,
			expiresAt: "2031-01-01T00:00:00.000Z",
			id: "e2e-session",
			...(state.activeOrganizationId
				? { activeOrganizationId: state.activeOrganizationId }
				: {}),
			...(state.impersonatedBy ? { impersonatedBy: state.impersonatedBy } : {}),
			token: state.impersonatedBy ? "e2e-impersonated-token" : "e2e-token",
			updatedAt: now,
			userId: "e2e-user",
		},
		user: {
			createdAt: now,
			email: state.authUser?.email ?? `${role}@example.test`,
			emailVerified: true,
			id: state.authUser?.id ?? "e2e-user",
			image: state.profile.image,
			name: state.authUser?.name ?? state.profile.name,
			role,
			username: state.authUser?.username ?? state.profile.username,
			updatedAt: now,
		},
	};
}

function sendOptions(request, response) {
	response.writeHead(204, {
		"Access-Control-Allow-Credentials": "true",
		"Access-Control-Allow-Headers": "content-type",
		"Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
		"Access-Control-Allow-Origin": request.headers.origin ?? "*",
		Vary: "Origin",
	});
	response.end();
}

async function handleEventCollection(request, response, pathname) {
	if (pathname !== "/api/admin/events") {
		return false;
	}
	if (request.method === "GET") {
		sendJson(request, response, state.events);
		return true;
	}
	if (request.method !== "POST") {
		return false;
	}
	const payload = await readJson(request);
	if (!eventInputIsValid(payload)) {
		sendJson(request, response, { error: "Invalid event input" }, 400);
		return true;
	}
	eventSequence += 1;
	const event = {
		...payload,
		id: `event-${eventSequence}`,
		organizerHandle: "e2e-admin",
		organizerName: "E2E Admin",
		participantCount: 0,
		status: "published",
	};
	state.events.push(event);
	sendJson(request, response, { id: event.id }, 201);
	return true;
}

async function handleEventUpdate(request, response, pathname) {
	const eventMatch = pathname.match(ADMIN_EVENT_PATH);
	if (!eventMatch || request.method !== "PATCH") {
		return false;
	}
	const id = decodeURIComponent(eventMatch[1] ?? "");
	const event = state.events.find((item) => item.id === id);
	const payload = await readJson(request);
	if (!event) {
		sendJson(request, response, { error: "Event not found" }, 404);
		return true;
	}
	if (
		typeof payload !== "object" ||
		payload === null ||
		Array.isArray(payload)
	) {
		sendJson(request, response, { error: "Invalid event update" }, 400);
		return true;
	}
	Object.assign(event, payload);
	sendJson(request, response, event);
	return true;
}

async function handleEntryCollection(request, response, pathname) {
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

async function handleEntryItem(request, response, pathname) {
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
	Object.assign(entry, payload);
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

async function handleNews(request, response, pathname) {
	if (await handleNewsCollection(request, response, pathname)) {
		return true;
	}
	if (await handleNewsBulkAction(request, response, pathname)) {
		return true;
	}
	return await handleNewsItem(request, response, pathname);
}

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

function handleAuthImpersonation(request, response, pathname) {
	if (request.method !== "POST") {
		return false;
	}
	if (pathname === "/api/auth/admin/impersonate-user") {
		state.impersonatedBy = "e2e-admin-user";
		const session = {
			createdAt: "2030-01-01T00:00:00.000Z",
			expiresAt: "2031-01-01T00:00:00.000Z",
			id: "impersonated",
			impersonatedBy: state.impersonatedBy,
			token: "e2e-impersonated-token",
			updatedAt: "2030-01-01T00:00:00.000Z",
			userId: "e2e-user",
		};
		sendJson(
			request,
			response,
			{ session, user: mockSession(request)?.user },
			200,
			{
				"Set-Cookie":
					"better-auth.session_token=e2e-impersonated-token; Path=/; HttpOnly; SameSite=Lax",
			}
		);
		return true;
	}
	if (pathname !== "/api/auth/admin/stop-impersonating") {
		return false;
	}
	state.impersonatedBy = undefined;
	const session = {
		createdAt: "2030-01-01T00:00:00.000Z",
		expiresAt: "2031-01-01T00:00:00.000Z",
		id: "e2e-session",
		token: "e2e-token",
		updatedAt: "2030-01-01T00:00:00.000Z",
		userId: "e2e-user",
	};
	sendJson(
		request,
		response,
		{ session, user: mockSession(request)?.user },
		200,
		{
			"Set-Cookie":
				"better-auth.session_token=e2e-token; Path=/; HttpOnly; SameSite=Lax",
		}
	);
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
		jobId: "paste-job",
		newCount: urlCount,
		urlCount,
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

async function handleScrape(request, response, pathname) {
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

function sendAuthSuccess(request, response, user) {
	state.authUser = user;
	const now = "2030-01-01T00:00:00.000Z";
	sendJson(
		request,
		response,
		{
			token: "e2e-auth-token",
			user: {
				...user,
				createdAt: now,
				emailVerified: true,
				role: "user",
				updatedAt: now,
			},
		},
		200,
		{
			"Set-Cookie": [
				"e2e-role=user; Path=/; SameSite=Lax",
				"better-auth.session_token=e2e-auth-token; Path=/; SameSite=Lax",
			],
		}
	);
}

function handleOrganizationReadApi(request, response, url) {
	if (request.method === "GET" && url.pathname === "/api/auth/get-session") {
		sendJson(request, response, mockSession(request));
		return true;
	}
	if (
		request.method === "GET" &&
		url.pathname === "/api/auth/organization/list"
	) {
		sendJson(request, response, state.organizations);
		return true;
	}
	if (
		request.method !== "GET" ||
		url.pathname !== "/api/auth/organization/get-full-organization"
	) {
		return false;
	}
	const slug = url.searchParams.get("organizationSlug");
	const organization = state.organizations.find(
		(item) =>
			(slug && item.slug === slug) ||
			(!slug && item.id === state.activeOrganizationId)
	);
	if (!organization) {
		sendJson(request, response, { error: "Organization not found" }, 404);
		return true;
	}
	sendJson(request, response, organization);
	return true;
}

async function handleOrganizationCreateApi(request, response, url) {
	if (
		request.method === "POST" &&
		url.pathname === "/api/auth/organization/create"
	) {
		const payload = await readJson(request);
		const organization = {
			id: `organization-${state.organizations.length + 1}`,
			invitations: [],
			logo: null,
			members: [
				{
					id: `membership-owner-${state.organizations.length + 1}`,
					role: "owner",
					userId: "e2e-user",
					user: {
						email: "user@example.test",
						id: "e2e-user",
						image: null,
						name: state.profile.name,
					},
				},
			],
			name: payload?.name,
			slug: payload?.slug,
		};
		state.organizations.push(organization);
		state.activeOrganizationId = organization.id;
		sendJson(request, response, organization, 201);
		return true;
	}
	if (
		request.method === "POST" &&
		url.pathname === "/api/auth/organization/set-active"
	) {
		const payload = await readJson(request);
		state.activeOrganizationId = payload?.organizationId ?? null;
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

async function handleOrganizationMemberApi(request, response, url) {
	if (
		request.method === "POST" &&
		url.pathname === "/api/auth/organization/update"
	) {
		const payload = await readJson(request);
		const organization = state.organizations.find(
			(item) => item.id === payload?.organizationId
		);
		if (!organization) {
			sendJson(request, response, { error: "Organization not found" }, 404);
			return true;
		}
		Object.assign(organization, payload?.data);
		sendJson(request, response, organization);
		return true;
	}
	if (
		request.method === "POST" &&
		url.pathname === "/api/auth/organization/update-member-role"
	) {
		const payload = await readJson(request);
		const organization = state.organizations.find(
			(item) => item.id === payload?.organizationId
		);
		const member = organization?.members.find(
			(item) => item.id === payload?.memberId
		);
		if (!member) {
			sendJson(request, response, { error: "Member not found" }, 404);
			return true;
		}
		member.role = payload?.role;
		sendJson(request, response, member);
		return true;
	}
	if (
		request.method === "POST" &&
		url.pathname === "/api/auth/organization/remove-member"
	) {
		const payload = await readJson(request);
		const organization = state.organizations.find(
			(item) => item.id === payload?.organizationId
		);
		if (!organization) {
			sendJson(request, response, { error: "Organization not found" }, 404);
			return true;
		}
		organization.members = organization.members.filter(
			(member) =>
				member.id !== payload?.memberIdOrEmail &&
				member.user.email !== payload?.memberIdOrEmail
		);
		sendJson(request, response, { ok: true });
		return true;
	}
	if (
		request.method === "POST" &&
		url.pathname === "/api/auth/organization/leave"
	) {
		const payload = await readJson(request);
		const organization = state.organizations.find(
			(item) => item.id === payload?.organizationId
		);
		if (!organization) {
			sendJson(request, response, { error: "Organization not found" }, 404);
			return true;
		}
		organization.members = organization.members.filter(
			(member) => member.userId !== mockSession(request)?.user.id
		);
		state.activeOrganizationId = null;
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

async function handleOrganizationInvitationApi(request, response, url) {
	if (
		request.method === "POST" &&
		url.pathname === "/api/auth/organization/invite-member"
	) {
		const payload = await readJson(request);
		const organization = state.organizations.find(
			(item) => item.id === payload?.organizationId
		);
		if (!organization) {
			sendJson(request, response, { error: "Organization not found" }, 404);
			return true;
		}
		const invitation = {
			email: payload?.email,
			expiresAt: "2030-02-01T00:00:00.000Z",
			id: `invitation-${organization.invitations.length + 1}`,
			role: payload?.role,
			status: "pending",
		};
		organization.invitations.push(invitation);
		sendJson(request, response, invitation, 201);
		return true;
	}
	if (
		request.method === "POST" &&
		url.pathname === "/api/auth/organization/cancel-invitation"
	) {
		const payload = await readJson(request);
		for (const organization of state.organizations) {
			organization.invitations = organization.invitations.filter(
				(invitation) => invitation.id !== payload?.invitationId
			);
		}
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

async function handleOrganizationDeleteApi(request, response, url) {
	if (
		request.method === "POST" &&
		url.pathname === "/api/auth/organization/delete"
	) {
		const payload = await readJson(request);
		state.organizations = state.organizations.filter(
			(item) => item.id !== payload?.organizationId
		);
		state.activeOrganizationId = null;
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

async function handleEmailAuthApi(request, response, url) {
	if (request.method === "POST" && url.pathname === "/api/auth/sign-out") {
		state.authUser = undefined;
		state.authCalls.push({ path: url.pathname });
		sendJson(request, response, { success: true }, 200, {
			"Set-Cookie": [
				"e2e-role=; Max-Age=0; Path=/; SameSite=Lax",
				"better-auth.session_token=; Max-Age=0; Path=/; SameSite=Lax",
			],
		});
		return true;
	}
	if (request.method === "POST" && url.pathname === "/api/auth/sign-up/email") {
		const payload = await readJson(request);
		state.authCalls.push({ email: payload?.email, path: url.pathname });
		if (payload?.email === "taken@example.test") {
			sendJson(
				request,
				response,
				{
					code: "USER_ALREADY_EXISTS",
					message: "Email is already registered",
				},
				409
			);
			return true;
		}
		sendAuthSuccess(request, response, {
			email: payload?.email,
			id: "created-account",
			name: payload?.name,
			username: payload?.username,
		});
		return true;
	}
	if (request.method !== "POST" || url.pathname !== "/api/auth/sign-in/email") {
		return false;
	}
	const payload = await readJson(request);
	state.authCalls.push({ email: payload?.email, path: url.pathname });
	if (
		payload?.email !== "returning@example.test" ||
		payload?.password !== "valid-password-123"
	) {
		sendJson(
			request,
			response,
			{
				code: "INVALID_EMAIL_OR_PASSWORD",
				message: "Invalid email or password",
			},
			401
		);
		return true;
	}
	sendAuthSuccess(request, response, {
		email: payload.email,
		id: "returning-account",
		name: "Returning Builder",
		username: "returning_builder",
	});
	return true;
}

async function handleAuthApi(request, response, url) {
	if (handleOrganizationReadApi(request, response, url)) {
		return true;
	}
	if (await handleOrganizationCreateApi(request, response, url)) {
		return true;
	}
	if (await handleOrganizationMemberApi(request, response, url)) {
		return true;
	}
	if (await handleOrganizationInvitationApi(request, response, url)) {
		return true;
	}
	if (await handleOrganizationDeleteApi(request, response, url)) {
		return true;
	}
	if (await handleEmailAuthApi(request, response, url)) {
		return true;
	}
	if (url.pathname === "/api/auth/update-user" && request.method === "POST") {
		const payload = await readJson(request);
		state.profile = {
			...state.profile,
			name: payload?.name,
			username: payload?.username,
		};
		sendJson(request, response, state.profile);
		return true;
	}
	return false;
}

async function handleProfileApi(request, response, url) {
	if (url.pathname === "/api/profile/avatar" && request.method === "POST") {
		for await (const _chunk of request) {
			// Consume the uploaded file before responding.
		}
		state.profile.image = "https://images.example.test/e2e-avatar.png";
		sendJson(request, response, { image: state.profile.image });
		return true;
	}
	if (url.pathname === "/api/profile/avatar" && request.method === "DELETE") {
		state.profile.image = null;
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

async function handleCommunityEventCollectionApi(request, response, url) {
	if (url.pathname === "/api/community/events" && request.method === "GET") {
		const query = url.searchParams.get("q")?.toLowerCase();
		const type = url.searchParams.get("type");
		const items = state.communityEvents.filter(
			(event) =>
				(!type || event.type === type) &&
				(!query ||
					`${event.title} ${event.tags.join(" ")}`
						.toLowerCase()
						.includes(query))
		);
		sendJson(request, response, {
			items,
			limit: Number(url.searchParams.get("limit") ?? 24),
			page: 1,
			total: items.length,
		});
		return true;
	}
	if (url.pathname === "/api/community/events" && request.method === "POST") {
		if (!mockSession(request)) {
			sendJson(request, response, { error: "unauthorized" }, 401);
			return true;
		}
		if (!state.publicProfile) {
			sendJson(request, response, { error: "Public profile required" }, 409);
			return true;
		}
		const payload = await readJson(request);
		if (
			!eventInputIsValid(payload) ||
			new Date(payload.startsAt).getTime() >= new Date(payload.endsAt).getTime()
		) {
			sendJson(request, response, { error: "Invalid event input" }, 400);
			return true;
		}
		const event = {
			...payload,
			id: `hosted-event-${state.communityEvents.length + 1}`,
			joined: false,
			organizer: {
				handle: state.publicProfile.handle,
				name: state.publicProfile.displayName,
			},
			participantCount: 0,
		};
		state.communityEvents.unshift(event);
		sendJson(request, response, event, 201);
		return true;
	}
	return false;
}

function handleCommunityEventDetailApi(request, response, url) {
	const detailMatch = url.pathname.match(PUBLIC_EVENT_DETAIL_PATH);
	if (detailMatch && request.method === "GET") {
		const event = state.communityEvents.find(
			(item) => item.id === detailMatch[1]
		);
		if (!event) {
			sendJson(request, response, { error: "Event not found" }, 404);
			return true;
		}
		sendJson(request, response, event);
		return true;
	}
	return false;
}

function handleCommunityEventParticipationApi(request, response, url) {
	const participationMatch = url.pathname.match(
		PUBLIC_EVENT_PARTICIPATION_PATH
	);
	if (participationMatch && request.method === "POST") {
		const session = mockSession(request);
		const event = state.communityEvents.find(
			(item) => item.id === participationMatch[1]
		);
		if (!session) {
			sendJson(request, response, { error: "unauthorized" }, 401);
			return true;
		}
		if (!event) {
			sendJson(request, response, { error: "Event not found" }, 404);
			return true;
		}
		if (participationMatch[2] === "join" && !event.joined) {
			event.joined = true;
			event.participantCount += 1;
		} else if (participationMatch[2] === "leave" && event.joined) {
			event.joined = false;
			event.participantCount -= 1;
		}
		sendJson(request, response, {
			joined: event.joined,
			participantCount: event.participantCount,
		});
		return true;
	}
	return false;
}

async function handleCommunityEventApi(request, response, url) {
	if (await handleCommunityEventCollectionApi(request, response, url)) {
		return true;
	}
	return (
		handleCommunityEventDetailApi(request, response, url) ||
		handleCommunityEventParticipationApi(request, response, url)
	);
}

async function handleCommunityFeedCollectionApi(request, response, url) {
	if (url.pathname === "/api/community/feed" && request.method === "GET") {
		sendJson(request, response, {
			items: state.communityPosts,
			limit: Number(url.searchParams.get("limit") ?? 20),
			page: 1,
			total: state.communityPosts.length,
		});
		return true;
	}
	if (url.pathname === "/api/community/feed" && request.method === "POST") {
		if (!mockSession(request)) {
			sendJson(request, response, { error: "unauthorized" }, 401);
			return true;
		}
		if (!state.publicProfile) {
			sendJson(request, response, { error: "Public profile required" }, 409);
			return true;
		}
		const payload = await readJson(request);
		const post = {
			author: {
				handle: state.publicProfile.handle,
				name: state.publicProfile.displayName,
			},
			body: payload?.body,
			commentCount: 0,
			comments: [],
			createdAt: new Date().toISOString(),
			id: `community-post-${state.communityPosts.length + 1}`,
			likeCount: 0,
			liked: false,
			projectId: payload?.projectId,
			tags: Array.isArray(payload?.tags) ? payload.tags : [],
			type: payload?.type ?? "build-update",
		};
		state.communityPosts.unshift(post);
		sendJson(request, response, post, 201);
		return true;
	}
	return false;
}

async function handleCommunityPostInteractionApi(request, response, url) {
	const likeMatch = url.pathname.match(COMMUNITY_POST_LIKE_PATH);
	if (likeMatch && request.method === "POST") {
		const post = state.communityPosts.find((item) => item.id === likeMatch[1]);
		if (!post) {
			sendJson(request, response, { error: "Post not found" }, 404);
			return true;
		}
		post.liked = !post.liked;
		post.likeCount += post.liked ? 1 : -1;
		sendJson(request, response, {
			likeCount: post.likeCount,
			liked: post.liked,
		});
		return true;
	}
	const commentsMatch = url.pathname.match(COMMUNITY_POST_COMMENTS_PATH);
	if (commentsMatch && request.method === "POST") {
		const post = state.communityPosts.find(
			(item) => item.id === commentsMatch[1]
		);
		if (!post) {
			sendJson(request, response, { error: "Post not found" }, 404);
			return true;
		}
		const payload = await readJson(request);
		const comment = {
			author: {
				handle: state.publicProfile?.handle ?? "e2e-user",
				name: state.publicProfile?.displayName ?? "E2E User",
			},
			body: payload?.body,
			createdAt: new Date().toISOString(),
			id: `community-comment-${post.comments.length + 1}`,
		};
		post.comments.push(comment);
		post.commentCount += 1;
		sendJson(request, response, {
			comment,
			commentCount: post.commentCount,
		});
		return true;
	}
	return false;
}

async function handleCommunityFeedApi(request, response, url) {
	if (await handleCommunityFeedCollectionApi(request, response, url)) {
		return true;
	}
	return await handleCommunityPostInteractionApi(request, response, url);
}

async function handlePortfolioProfileApi(request, response, url) {
	if (
		url.pathname === "/api/community/profile/self" &&
		request.method === "GET"
	) {
		sendJson(request, response, {
			profile: state.publicProfile,
			projects: state.portfolioProjects,
		});
		return true;
	}
	if (
		url.pathname === "/api/community/profile/self" &&
		request.method === "PUT"
	) {
		const payload = await readJson(request);
		state.publicProfile = {
			...payload,
			projectCount: state.portfolioProjects.length,
		};
		sendJson(request, response, state.publicProfile);
		return true;
	}
	return false;
}

async function handlePortfolioProjectsApi(request, response, url) {
	if (url.pathname === "/api/community/projects" && request.method === "GET") {
		const query = url.searchParams.get("q")?.toLowerCase();
		const category = url.searchParams.get("category")?.toLowerCase();
		const type = url.searchParams.get("type");
		const items = state.portfolioProjects.filter((project) => {
			const searchText = [
				project.title,
				project.tagline,
				project.description,
				project.category,
				project.owner.name,
				...project.tags,
			]
				.join(" ")
				.toLowerCase();
			return (
				(!query || searchText.includes(query)) &&
				(!category || project.category.toLowerCase() === category) &&
				(!type || project.type === type)
			);
		});
		sendJson(request, response, {
			items,
			limit: Number(url.searchParams.get("limit") ?? 24),
			page: Number(url.searchParams.get("page") ?? 1),
			total: items.length,
		});
		return true;
	}
	const projectMatch = url.pathname.match(COMMUNITY_PROJECT_PATH);
	if (projectMatch && request.method === "GET") {
		const project = state.portfolioProjects.find(
			(item) => item.id === projectMatch[1]
		);
		if (!project) {
			sendJson(request, response, { error: "Project not found" }, 404);
			return true;
		}
		sendJson(request, response, project);
		return true;
	}
	if (url.pathname === "/api/community/projects" && request.method === "POST") {
		if (!state.publicProfile) {
			sendJson(
				request,
				response,
				{ error: "Create a public profile first." },
				409
			);
			return true;
		}
		const payload = await readJson(request);
		const project = {
			...payload,
			createdAt: new Date().toISOString(),
			id: `portfolio-project-${state.portfolioProjects.length + 1}`,
			owner: {
				handle: state.publicProfile.handle,
				name: state.publicProfile.displayName,
			},
		};
		state.portfolioProjects.push(project);
		state.publicProfile.projectCount = state.portfolioProjects.length;
		sendJson(request, response, { id: project.id }, 201);
		return true;
	}
	return false;
}

function handlePortfolioPersonApi(request, response, url) {
	const personMatch = url.pathname.match(PUBLIC_PERSON_PATH);
	if (personMatch && request.method === "GET") {
		if (
			!state.publicProfile?.isPublic ||
			state.publicProfile.handle !== personMatch[1]
		) {
			sendJson(request, response, { error: "Profile not found" }, 404);
			return true;
		}
		sendJson(request, response, {
			posts: [],
			profile: state.publicProfile,
			projects: state.portfolioProjects,
		});
		return true;
	}
	return false;
}

async function handlePortfolioApi(request, response, url) {
	if (await handlePortfolioProfileApi(request, response, url)) {
		return true;
	}
	if (await handlePortfolioProjectsApi(request, response, url)) {
		return true;
	}
	return handlePortfolioPersonApi(request, response, url);
}

function handleTalentApi(request, response, url) {
	if (url.pathname !== "/api/community/talent" || request.method !== "GET") {
		return false;
	}
	const query = url.searchParams.get("q")?.toLowerCase();
	const skill = url.searchParams.get("skill")?.toLowerCase();
	const openToWork = url.searchParams.get("openToWork") === "true";
	const items = state.talentProfiles.filter((profile) => {
		const searchText = [
			profile.displayName,
			profile.handle,
			profile.headline,
			profile.bio,
			profile.location,
			...profile.skills,
		]
			.join(" ")
			.toLowerCase();
		return (
			(!query || searchText.includes(query)) &&
			(!skill || profile.skills.some((item) => item.toLowerCase() === skill)) &&
			(!openToWork || profile.openToWork)
		);
	});
	sendJson(request, response, {
		items,
		limit: Number(url.searchParams.get("limit") ?? 24),
		page: Number(url.searchParams.get("page") ?? 1),
		total: items.length,
	});
	return true;
}

async function handleOrganizationToolsApi(request, response, url) {
	const collectionMatch = url.pathname.match(ORGANIZATION_TOOLS_PATH);
	if (collectionMatch && request.method === "GET") {
		sendJson(request, response, state.organizationTools);
		return true;
	}
	if (collectionMatch && request.method === "POST") {
		const payload = await readJson(request);
		const tool = {
			_id: `organization-tool-${state.organizationTools.length + 1}`,
			createdAt: new Date().toISOString(),
			ownedByOrg: Boolean(payload?.ownedByOrg),
			status: "draft",
			submittedPublicly: false,
			url: payload?.url,
		};
		state.organizationTools.push(tool);
		sendJson(request, response, tool, 201);
		return true;
	}
	const submitMatch = url.pathname.match(ORGANIZATION_TOOL_SUBMIT_PATH);
	if (submitMatch && request.method === "POST") {
		const tool = state.organizationTools.find(
			(item) => item._id === submitMatch[2]
		);
		if (!tool) {
			sendJson(
				request,
				response,
				{ error: "Organization tool not found" },
				404
			);
			return true;
		}
		tool.submittedPublicly = true;
		state.toolRequests.push({
			_id: `org-request-${state.toolRequests.length + 1}`,
			createdAt: new Date().toISOString(),
			note: "Submitted from the publisher dashboard",
			orgId: submitMatch[1],
			publisherName: seedBrand.name,
			status: "pending",
			url: tool.url,
			userId: "e2e-user",
		});
		sendJson(request, response, { ok: true });
		return true;
	}
	const toolMatch = url.pathname.match(ORGANIZATION_TOOL_PATH);
	if (toolMatch && request.method === "DELETE") {
		state.organizationTools = state.organizationTools.filter(
			(item) => item._id !== toolMatch[2]
		);
		sendJson(request, response, { ok: true });
		return true;
	}
	return false;
}

async function handleOrganizationLogoApi(request, response, url) {
	const match = url.pathname.match(ORGANIZATION_LOGO_PATH);
	if (!(match && ["POST", "DELETE"].includes(request.method))) {
		return false;
	}
	const organization = state.organizations.find((item) => item.id === match[1]);
	if (!organization) {
		sendJson(request, response, { error: "Organization not found" }, 404);
		return true;
	}
	if (request.method === "POST") {
		for await (const _chunk of request) {
			// Consume the uploaded file before committing the fixture response.
		}
		organization.logo = `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(organization.name)}`;
		state.organizationLogoUploads.push(organization.id);
		sendJson(request, response, { logo: organization.logo });
		return true;
	}
	organization.logo = null;
	sendJson(request, response, { ok: true });
	return true;
}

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
	if (
		request.method !== "POST" ||
		url.pathname !== "/api/sponsorships/onboard"
	) {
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
			{ message: "No slots available for this tier" },
			409
		);
		return true;
	}
	sendJson(request, response, {
		url: `https://checkout.example.test/sponsorship-${encodeURIComponent(payload?.slot ?? "unknown")}`,
	});
	return true;
}

async function handleWaitlistApi(request, response, url) {
	if (request.method !== "POST" || url.pathname !== "/api/waitlist") {
		return false;
	}
	const payload = await readJson(request);
	if (state.waitlistFailure) {
		sendJson(request, response, { error: "Waitlist is unavailable" }, 500);
		return true;
	}
	state.waitlistSignups.push(payload);
	sendJson(request, response, { ok: true });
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
	const chunks = [
		{ type: "start", messageId: "assistant-e2e" },
		{ type: "text-start", id: "text-e2e" },
		{
			type: "text-delta",
			id: "text-e2e",
			delta: "The Vector Atlas recommendation is available.",
		},
		{ type: "text-end", id: "text-e2e" },
		{ type: "finish", finishReason: "stop" },
	];
	const body = `${chunks
		.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
		.join("")}data: [DONE]\n\n`;
	response.writeHead(200, {
		"Access-Control-Allow-Credentials": "true",
		"Access-Control-Allow-Origin": request.headers.origin ?? "*",
		"Cache-Control": "no-cache",
		"Content-Type": "text/event-stream",
		"X-Vercel-AI-UI-Message-Stream": "v1",
		Vary: "Origin",
	});
	response.end(body);
	return true;
}

async function handlePublicMockApi(request, response, url) {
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
		handleWaitlistApi,
	];
	for (const handler of handlers) {
		if (await handler(request, response, url)) {
			return true;
		}
	}
	return false;
}
async function handleAdminMockApi(request, response, url) {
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

async function handleMockApi(request, response) {
	const url = new URL(request.url ?? "/", apiUrl);
	state.apiCalls.push(`${request.method} ${url.pathname}${url.search}`);
	if (await handlePublicMockApi(request, response, url)) {
		return;
	}
	if (await handleAdminMockApi(request, response, url)) {
		return;
	}
	sendJson(
		request,
		response,
		{ error: `Unhandled mock endpoint: ${request.method} ${url.pathname}` },
		404
	);
}

async function findFreePort() {
	const server = createServer();
	return await new Promise((resolvePort, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			if (!address || typeof address === "string") {
				reject(new Error("Could not allocate an E2E port"));
				return;
			}
			server.close((error) =>
				error ? reject(error) : resolvePort(address.port)
			);
		});
	});
}

async function waitForNext() {
	const probeUrl = `${webUrl}/favicon.ico`;
	const deadline = Date.now() + 45_000;
	let lastError = "No response yet";
	while (Date.now() < deadline) {
		if (nextProcess.exitCode !== null) {
			throw new Error(
				`Next exited with ${nextProcess.exitCode}.\n${nextOutput}`
			);
		}
		try {
			const response = await fetch(probeUrl, {
				signal: AbortSignal.timeout(2000),
			});
			if (response.status < 500) {
				return;
			}
			lastError = `HTTP ${response.status}`;
		} catch (error) {
			lastError = error instanceof Error ? error.message : String(error);
		}
		await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
	}
	throw new Error(
		`Next failed its readiness probe: ${lastError}.\n${nextOutput}`
	);
}

async function pageForRole(role) {
	const context = await browser.newContext({
		viewport: { width: 1440, height: 900 },
	});
	openContexts.add(context);
	if (role) {
		await context.addCookies([
			{ name: "e2e-role", value: role, url: webUrl, httpOnly: false },
		]);
	}
	const page = await context.newPage();
	await page.route("**://api.dicebear.com/**", (route) =>
		route.fulfill({
			body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>',
			contentType: "image/svg+xml",
		})
	);
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") {
			errors.push(message.text());
		}
	});
	pageErrors.set(page, errors);
	page.setDefaultTimeout(10_000);
	page.setDefaultNavigationTimeout(30_000);
	return page;
}

async function openAdminEvents(page) {
	try {
		await page.goto(`${webUrl}/admin/events`, {
			timeout: 30_000,
			waitUntil: "load",
		});
		await page.waitForLoadState("networkidle", { timeout: 15_000 });
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		stderr.write(
			`[web-e2e] admin navigation failed. API requests: ${state.apiCalls.join(", ")}. Next output: ${nextOutput}\n`
		);
		throw new Error(
			`Admin route did not load: ${detail}. Mock API requests: ${state.apiCalls.join(", ")}. Next output: ${nextOutput}`
		);
	}
}

async function waitForText(page, text) {
	try {
		await page.getByText(text).waitFor({ timeout: 5000 });
	} catch (error) {
		const bodyText = await page.locator("body").innerText();
		stderr.write(
			`[web-e2e] missing text ${text}; url=${page.url()}; errors=${pageErrors.get(page).join(" | ")}; body=${bodyText.slice(0, 1500)}; api=${state.apiCalls.join(", ")}\n`
		);
		throw error;
	}
}

async function dismissToastNotifications(page) {
	const notifications = page.locator("[data-sonner-toast]");
	while ((await notifications.count()) > 0) {
		const notification = notifications.first();
		const bounds = await notification.boundingBox();
		if (!bounds) {
			return;
		}
		const centerX = bounds.x + bounds.width / 2;
		const centerY = bounds.y + bounds.height / 2;
		await page.mouse.move(centerX, centerY);
		await page.mouse.down();
		await page.mouse.move(centerX, centerY + 120, { steps: 5 });
		await page.mouse.up();
		await notification.waitFor({ state: "detached" });
	}
}

/**
 * Answers the AlertDialog of useConfirm (src/components/confirm-dialog.tsx).
 * Call it after the click that opens the dialog. The confirming action is the
 * last footer button, Cancel the first.
 */
async function answerConfirmDialog(page, { accept, text }) {
	const dialog = page.getByRole("alertdialog");
	await dialog.waitFor();
	if (text !== undefined) {
		assert.equal((await dialog.innerText()).includes(text), true);
	}
	const buttons = dialog.locator("[data-slot='alert-dialog-footer'] button");
	await (accept ? buttons.last() : buttons.first()).click();
	await dialog.waitFor({ state: "hidden" });
}

async function waitForMockState(description, predicate) {
	const deadline = Date.now() + 5000;
	while (!predicate()) {
		if (Date.now() >= deadline) {
			throw new Error(
				`Timed out waiting for ${description}. API calls: ${state.apiCalls.join(", ")}. State: ${JSON.stringify({ brands: state.brands, lastPayload: state.lastPayload, news: state.news, sponsorships: state.sponsorships, users: state.users })}`
			);
		}
		await new Promise((resolveDelay) => setTimeout(resolveDelay, 20));
	}
}

async function selectFirstDataRow(page) {
	const checkbox = page
		.getByRole("checkbox", {
			name: "Select row",
			exact: true,
		})
		.first();
	await checkbox.locator("xpath=../label").click();
}

async function selectAllDataRows(page) {
	const checkbox = page.getByRole("checkbox", {
		name: "Select all",
		exact: true,
	});
	await checkbox.locator("xpath=../label").click();
}

async function exerciseAdminGridSettings(page, config) {
	await page.goto(`${webUrl}${config.path}`, { waitUntil: "domcontentloaded" });
	const grid = page.getByRole("grid", { name: "Data grid" });
	await grid.waitFor();
	await grid
		.getByRole("row")
		.nth(1)
		.getByText(config.initialFirst, {
			exact: true,
		})
		.waitFor();

	const sortMenu = page.getByRole("button", { name: SORT_MENU_NAME });
	await sortMenu.click();
	await page.getByRole("button", { name: "Add sort" }).click();
	const sortDialog = page.getByRole("dialog", { name: "Sort by" });
	const sortField = sortDialog.locator('button[id$="-field-trigger"]').last();
	if ((await sortField.innerText()).trim() !== config.sortField) {
		await sortField.click();
		await page
			.getByRole("option", { name: config.sortField, exact: true })
			.dispatchEvent("click");
	}
	await grid
		.getByRole("row")
		.nth(1)
		.getByText(config.sortedFirst, { exact: true })
		.waitFor();
	await sortDialog.getByRole("button", { name: "Reset sorting" }).click();
	await grid
		.getByRole("row")
		.nth(1)
		.getByText(config.initialFirst, { exact: true })
		.waitFor();
	await page.keyboard.press("Escape");

	const visibleCell = grid
		.getByRole("row")
		.filter({ hasText: config.filteredValue })
		.getByText(config.filteredValue, { exact: true });
	await visibleCell.waitFor();
	const columnsMenu = page.getByRole("combobox", { name: "Toggle columns" });
	await columnsMenu.click();
	await page.getByPlaceholder("Search columns...").waitFor();
	await page
		.getByRole("option", { name: config.columnName, exact: true })
		.dispatchEvent("click");
	await visibleCell.waitFor({ state: "hidden" });
	await columnsMenu.click();
	await page
		.getByRole("option", { name: config.columnName, exact: true })
		.dispatchEvent("click");
	await visibleCell.waitFor();

	await page.getByRole("button", { name: "Filter" }).click();
	await page.getByRole("button", { name: "Add filter" }).click();
	const filterDialog = page.getByRole("dialog", { name: "Filter by" });
	const filterField = filterDialog
		.locator('button[id$="-field-trigger"]')
		.last();
	if ((await filterField.innerText()).trim() !== config.filterField) {
		await filterField.click();
		await page
			.getByRole("option", { name: config.filterField, exact: true })
			.dispatchEvent("click");
	}
	await filterDialog.getByPlaceholder("Value").fill(config.filterValue);
	await grid.getByRole("row").filter({ hasText: config.filterValue }).waitFor();
	await grid
		.getByRole("row")
		.filter({ hasText: config.filteredValue })
		.waitFor({ state: "hidden" });
	await filterDialog.getByRole("button", { name: "Reset filters" }).click();
	await grid
		.getByRole("row")
		.filter({ hasText: config.filteredValue })
		.waitFor();
}

async function startBrowserFixture() {
	if (onlyFlows.length > 0 && selectedFlowCount === 0) {
		throw new Error(
			`No browser flow title matched WEB_E2E_ONLY=${onlyFlows.join(",")}`
		);
	}
	mockApi = createHttpServer((request, response) => {
		handleMockApi(request, response).catch((error) => {
			sendJson(
				request,
				response,
				{
					error: error instanceof Error ? error.message : String(error),
				},
				500
			);
		});
	});
	await new Promise((resolveListen, reject) => {
		mockApi.once("error", reject);
		mockApi.listen(0, "::", resolveListen);
	});
	const apiAddress = mockApi.address();
	if (!apiAddress || typeof apiAddress === "string") {
		throw new Error("Mock API did not expose its port");
	}
	apiUrl = `http://localhost:${apiAddress.port}`;
	const port = await findFreePort();
	webUrl = `http://localhost:${port}`;
	nextProcess = spawn(
		process.execPath,
		[nextBin, "dev", "--port", String(port)],
		{
			cwd: webRoot,
			env: {
				...process.env,
				NEXT_PUBLIC_SERVER_URL: apiUrl,
				NEXT_TELEMETRY_DISABLED: "1",
			},
			stdio: "pipe",
		}
	);
	nextProcess.stdout.on("data", (chunk) => {
		nextOutput = `${nextOutput}${chunk.toString()}`.slice(-12_000);
	});
	nextProcess.stderr.on("data", (chunk) => {
		nextOutput = `${nextOutput}${chunk.toString()}`.slice(-12_000);
	});
	await waitForNext();
	browser = await chromium.launch({ headless: true });
}

function resetMockState() {
	state.events = [{ ...seedEvent }];
	state.claims = [{ ...seedClaim }, { ...seedRejectClaim }];
	state.entries = [{ ...seedEntry }];
	state.updateRequests = [];
	state.publicEntries = [
		{ ...seedEntry, aiProcessed: true, status: "published" },
		{
			...seedPublicSkill,
			aiProcessed: true,
			categories: [...seedPublicSkill.categories],
		},
		{
			...seedPublicMcp,
			aiProcessed: true,
			categories: [...seedPublicMcp.categories],
		},
		{
			...seedComponentLibrary,
			categories: [...seedComponentLibrary.categories],
		},
		{ ...seedComponent, categories: [...seedComponent.categories] },
	];
	state.news = [{ ...seedNews, topics: [...seedNews.topics] }];
	state.brands = [{ ...seedBrand }];
	state.toolRequests = [{ ...seedToolRequest }];
	state.sponsorships = [{ ...seedSponsorship }, { ...seedCancelSponsorship }];
	state.communityEvents = [
		{ ...seedCommunityEvent, tags: [...seedCommunityEvent.tags] },
	];
	state.communityPosts = [];
	state.publicNews = [
		{
			...seedNews,
			_id: "public-news-1",
			postedAt: "2030-02-02T00:00:00.000Z",
			sourceName: "Public E2E Source",
			status: "published",
			summary: "A verified public update from the archive fixture.",
			title: "Public E2E news headline",
		},
	];
	state.users = [{ ...seedUser }, { ...seedOtherUser }];
	state.collections = [{ _id: "collection-1", name: "Build tools" }];
	state.saves = [
		{
			_id: "save-1",
			collectionIds: ["collection-1"],
			createdAt: "2030-01-01T00:00:00.000Z",
			entryId: {
				_id: "entry-1",
				categories: ["AI"],
				kind: "tool",
				name: "Example tool",
				pricing: "free",
				slug: "example-tool",
				tagline: "Build faster",
			},
		},
		{
			_id: "save-2",
			collectionIds: [],
			createdAt: "2030-01-02T00:00:00.000Z",
			entryId: {
				_id: "entry-2",
				categories: ["AI"],
				kind: "mcp",
				name: "Example MCP",
				pricing: "free",
				slug: "example-mcp",
				tagline: "Connect your tools",
			},
		},
	];
	state.profile = { image: null, name: "E2E User", username: "e2e-user" };
	state.organizations = [
		{
			...seedOrganization,
			invitations: seedOrganization.invitations.map((invitation) => ({
				...invitation,
			})),
			members: seedOrganization.members.map((member) => ({
				...member,
				user: { ...member.user },
			})),
		},
	];
	state.activeOrganizationId = null;
	state.organizationLogoUploads = [];
	state.publicProfile = null;
	state.portfolioProjects = [];
	state.talentProfiles = seedTalentProfiles.map((profile) => ({
		...profile,
		skills: [...profile.skills],
	}));
	state.organizationTools = [];
	state.authCalls = [];
	state.authUser = undefined;
	state.accountUsage = { ...seedAccountUsage };
	state.subscriptionTier = "free";
	state.sessions = [
		{
			createdAt: "2030-01-01T00:00:00.000Z",
			expiresAt: "2030-02-01T00:00:00.000Z",
			id: "session-1",
			token: "session-token-1",
			userAgent: "Browser test",
		},
	];
	state.jobs = [];
	state.backfill = { errors: 0, processed: 0, updated: 0 };
	state.imageStats = { missingOg: 3, missingShot: 2, total: 5 };
	state.impersonatedBy = undefined;
	state.scrapeStatus = {
		entries: { draft: 2 },
		news: { draft: 1 },
		rawSources: { github: { processed: 4, unprocessed: 2 } },
		recentJobs: [],
	};
	state.apiCalls = [];
	state.lastPayload = undefined;
	state.logoUploads = [];
	state.searchRequests = [];
	state.aiRequests = [];
	state.publicUpdateRequests = [];
	state.waitlistSignups = [];
	state.waitlistFailure = false;
	state.billingCheckouts = [];
	state.sponsorshipOnboardings = [];
	state.sponsorshipCheckouts = [];
	state.sponsorshipCheckoutFailure = false;
	state.publicToolRequests = [];
	state.publicToolRequestSubmissions = [];
	state.publicToolRequestPreviews = [];
	state.publicToolRequestFailure = false;
	state.sponsorshipSlots = Object.fromEntries(
		Object.entries(seedSponsorshipSlots).map(([slot, info]) => [
			slot,
			{ ...info },
		])
	);
	eventSequence = 0;
}

async function stopBrowserFixture() {
	await Promise.all([...openContexts].map((context) => context.close()));
	await browser?.close();
	if (nextProcess && nextProcess.exitCode === null) {
		if (process.platform === "win32") {
			spawnSync("taskkill", ["/PID", String(nextProcess.pid), "/T", "/F"], {
				stdio: "ignore",
			});
		} else {
			nextProcess.kill("SIGTERM");
		}
	}
	if (mockApi?.listening) {
		mockApi.close();
		mockApi.closeAllConnections?.();
	}
}

let flowQueue = Promise.resolve();

function flow(name, run) {
	if (
		onlyFlows.length > 0 &&
		!onlyFlows.some((item) => name.toLowerCase().includes(item))
	) {
		return;
	}
	selectedFlowCount += 1;
	const previousFlow = flowQueue;
	let releaseFlow;
	flowQueue = new Promise((resolveFlow) => {
		releaseFlow = resolveFlow;
	});
	it(name, async () => {
		await previousFlow;
		const contextsAtStart = new Set(openContexts);
		resetMockState();
		try {
			await run();
		} finally {
			try {
				const flowContexts = [...openContexts].filter(
					(context) => !contextsAtStart.has(context)
				);
				await Promise.allSettled(
					flowContexts.map(async (context) => {
						await context.close();
						openContexts.delete(context);
					})
				);
			} finally {
				releaseFlow();
			}
		}
	});
}

describe("admin controls", () => {
	before(startBrowserFixture, { timeout: 90_000 });
	after(stopBrowserFixture);

	flow("redirects guests and hides controls from editors", async () => {
		const adminRoutes = [
			"/admin",
			"/admin/events",
			"/admin/entries",
			"/admin/news",
			"/admin/scrape",
			"/admin/brand-claims",
			"/admin/brands",
			"/admin/sponsorships",
			"/admin/requests",
			"/admin/users",
		];
		const guestPage = await pageForRole(undefined);
		for (const route of adminRoutes) {
			await guestPage.goto(`${webUrl}${route}`, {
				waitUntil: "domcontentloaded",
			});
			await guestPage.waitForURL(LOGIN_URL);
			assert.equal(
				new URL(guestPage.url()).pathname,
				"/login",
				`Guest access to ${route} must land on the sign-in page`
			);
		}

		const editorPage = await pageForRole("editor");
		for (const route of adminRoutes) {
			await editorPage.goto(`${webUrl}${route}`, {
				waitUntil: "domcontentloaded",
			});
			await editorPage
				.getByText("Admin access required", { exact: true })
				.waitFor();
			await editorPage
				.getByRole("link", { name: "Sign in", exact: true })
				.waitFor();
			assert.equal(
				await editorPage.getByRole("grid", { name: "Data grid" }).count(),
				0,
				`Editors must not see admin controls at ${route}`
			);
		}
	});

	flow(
		"creates, edits, cancels, and restores an event from the admin page",
		async () => {
			const page = await pageForRole("admin");
			await openAdminEvents(page);
			await page.getByRole("heading", { name: "Challenges" }).waitFor();
			await page.getByText(seedEvent.title).waitFor();

			await page.getByRole("button", { name: "New challenge" }).click();
			const cancelDialog = page.getByRole("dialog", {
				name: "Create a challenge or event",
			});
			try {
				await cancelDialog.waitFor({ state: "visible", timeout: 5000 });
			} catch (error) {
				const bodyText = await page.locator("body").innerText();
				stderr.write(
					`[web-e2e] editor missing; errors=${pageErrors.get(page).join(" | ")}; body=${bodyText.slice(0, 1200)}\n`
				);
				throw error;
			}
			await cancelDialog.getByLabel("Title").fill("Cancelled event draft");
			await cancelDialog.getByRole("button", { name: "Cancel" }).click();
			await cancelDialog.waitFor({ state: "hidden" });
			assert.equal(state.events.length, 1);

			await page.getByRole("button", { name: "New challenge" }).click();
			const createDialog = page.getByRole("dialog", {
				name: "Create a challenge or event",
			});
			await createDialog.getByLabel("Title").fill("Regression proof hackathon");
			await createDialog.getByLabel("Type").selectOption("hackathon");
			await createDialog
				.getByLabel("Description")
				.fill("Test a complete admin workflow.");
			await createDialog.getByLabel("Starts").fill("2030-08-10T10:00");
			await createDialog.getByLabel("Ends").fill("2030-08-10T18:00");
			await createDialog.getByLabel("Format").selectOption("online");
			await createDialog
				.getByLabel("Topics (comma-separated)")
				.fill("ai, tests, ai");
			await createDialog.getByRole("button", { name: "Publish event" }).click();
			await createDialog.waitFor({ state: "hidden" });
			await page.getByText("Regression proof hackathon").waitFor();

			const created = state.events.find(
				(event) => event.title === "Regression proof hackathon"
			);
			assert.deepEqual(created?.tags, ["ai", "tests", "ai"]);
			assert.equal(created?.status, "published");

			await page.getByRole("button", { name: "Edit" }).last().click();
			const editDialog = page.getByRole("dialog", { name: "Edit event" });
			await editDialog.getByLabel("Title").fill("Renamed regression hackathon");
			await editDialog.getByRole("button", { name: "Save changes" }).click();
			await editDialog.waitFor({ state: "hidden" });
			await page.getByText("Renamed regression hackathon").waitFor();

			const updatedRow = page
				.getByText("Renamed regression hackathon")
				.locator("xpath=../../..");
			await updatedRow.getByRole("button", { name: "Cancel" }).click();
			await updatedRow.getByRole("button", { name: "Restore" }).waitFor();
			await updatedRow.getByRole("button", { name: "Restore" }).click();
			await updatedRow
				.getByRole("button", { name: "Restore" })
				.waitFor({ state: "hidden" });

			const finalEvent = state.events.find(
				(event) => event.title === "Renamed regression hackathon"
			);
			assert.equal(finalEvent?.status, "published");
			assert.equal(finalEvent?.type, "hackathon");
			await dismissToastNotifications(page);
			await page.screenshot({
				fullPage: true,
				path: resolve(
					repositoryRoot,
					"verification/admin-events-regression-proof.png"
				),
			});
		}
	);

	flow(
		"approves a pending publisher claim from the row context menu",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/brand-claims`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByText(seedClaim.brandName).waitFor();
			await page.getByText(seedClaim.brandName).click({ button: "right" });
			await page.getByRole("menuitem", { name: "Approve" }).click();
			try {
				await page.getByText("approved", { exact: true }).waitFor();
			} catch (error) {
				stderr.write(
					`[web-e2e] claim status=${state.claims[0]?.status}; api=${state.apiCalls.join(", ")}; pageErrors=${pageErrors.get(page).join(" | ")}\n`
				);
				throw error;
			}
			await waitForMockState(
				"the publisher claim approval to persist",
				() => state.claims[0]?.status === "approved"
			);
			assert.equal(state.claims[0]?.status, "approved");
		}
	);

	flow(
		"rejects a pending publisher claim from the row context menu",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/brand-claims`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByText(seedRejectClaim.brandName).waitFor();
			await page
				.getByText(seedRejectClaim.brandName)
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Reject" }).click();
			await waitForMockState(
				"the publisher claim rejection to persist",
				() =>
					state.claims.find((claim) => claim._id === seedRejectClaim._id)
						?.status === "rejected"
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/brand-claims/claim-2/reject"),
				true
			);
		}
	);

	flow("submits a publisher claim for the selected organization", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/publishers`, {
			waitUntil: "domcontentloaded",
		});
		await page.waitForLoadState("networkidle");
		await page.getByRole("heading", { name: "Publishers" }).waitFor();
		await page.getByRole("link", { name: PUBLISHER_CARD_NAME }).first().click();
		await page.waitForURL(`${webUrl}/publishers/example-publisher`);
		await page.getByRole("heading", { name: "Example Publisher" }).waitFor();
		await page.getByRole("link", { name: "Claim this publisher" }).click();
		await page.waitForURL(`${webUrl}/publishers/example-publisher/claim`);
		await page
			.getByRole("heading", { name: "Claim Example Publisher" })
			.waitFor();
		await page.getByLabel("Organization").selectOption("organization-1");
		await page
			.getByLabel("Note (optional)")
			.fill("Our team maintains the Example Publisher tools.");
		await page.getByRole("button", { name: "Submit claim request" }).click();
		await waitForMockState("the publisher claim to persist", () =>
			state.claims.some(
				(claim) =>
					claim.brandSlug === "example-publisher" &&
					claim.orgId === "organization-1" &&
					claim.note === "Our team maintains the Example Publisher tools."
			)
		);
		const claim = state.claims.find(
			(item) =>
				item.brandSlug === "example-publisher" &&
				item.note === "Our team maintains the Example Publisher tools."
		);
		assert.equal(
			claim?.note,
			"Our team maintains the Example Publisher tools."
		);
		assert.equal(claim?.status, "pending");
		assert.equal(
			state.apiCalls.includes("POST /api/brands/example-publisher/claim"),
			true
		);
		await page.waitForURL(`${webUrl}/publishers/example-publisher`);
		await page.getByRole("heading", { name: "Example Publisher" }).waitFor();
	});

	flow(
		"creates an organization from the publisher claim setup path",
		async () => {
			state.organizations = [];
			state.activeOrganizationId = null;
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/publishers/example-publisher/claim`, {
				waitUntil: "domcontentloaded",
			});
			await page
				.getByRole("heading", { name: "Claim Example Publisher" })
				.waitFor();
			await page.getByRole("link", { name: "Create one first." }).click();
			await page.waitForURL(`${webUrl}/settings/organizations`);
			await page
				.getByRole("heading", { name: "Organizations", exact: true })
				.waitFor();
			await page.getByText("No organizations yet", { exact: true }).waitFor();

			const organizationMenu = page.getByTestId("organization-index-switcher");
			await organizationMenu.getByRole("button").click();
			await page.getByRole("menuitem", { name: "Create Organization" }).click();
			const createDialog = page.getByRole("dialog", {
				name: "Create Organization",
			});
			await createDialog.getByLabel("Name").fill("Regression Organization");
			await page.getByText("Slug: regression-organization").waitFor();
			await createDialog.getByRole("button", { name: "Create" }).click();
			await waitForMockState("the organization to persist", () =>
				state.organizations.some(
					(organization) => organization.slug === "regression-organization"
				)
			);
			await createDialog.waitFor({ state: "hidden" });
			const organizationsList = page.getByRole("region", {
				name: "Your organizations",
			});
			await page.getByRole("link", { name: "Manage", exact: true }).waitFor();
			await organizationsList
				.getByText("Regression Organization", { exact: true })
				.waitFor();

			await page.getByRole("link", { name: "Manage", exact: true }).click();
			await page.waitForURL(`${webUrl}/org/regression-organization`);
			await page
				.getByRole("heading", { name: "Regression Organization" })
				.waitFor();
			assert.equal(
				state.apiCalls.includes("POST /api/auth/organization/create"),
				true
			);
		}
	);

	flow(
		"manages organization details, members, invitations, and deletion",
		async () => {
			state.organizations = [structuredClone(seedOrganization)];
			state.activeOrganizationId = seedOrganization.id;
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/org/${seedOrganization.slug}`, {
				waitUntil: "domcontentloaded",
			});
			await page
				.getByRole("heading", { name: seedOrganization.name })
				.waitFor();

			await page
				.getByPlaceholder("Organization name")
				.fill("Regression Organization");
			await page.getByRole("button", { name: "Save", exact: true }).click();
			await page
				.getByRole("heading", { name: "Regression Organization" })
				.waitFor();
			assert.equal(state.organizations[0]?.name, "Regression Organization");
			assert.equal(
				state.apiCalls.includes("POST /api/auth/organization/update"),
				true
			);

			await page
				.getByRole("button", { name: "Organization logo actions" })
				.click();
			await page.getByRole("menuitem", { name: "Change logo" }).click();
			await page.locator('input[type="file"]').setInputFiles({
				buffer: Buffer.from("organization logo"),
				mimeType: "image/png",
				name: "organization-logo.png",
			});
			await waitForMockState(
				"the organization logo to upload",
				() => state.organizations[0]?.logo !== null
			);
			assert.equal(state.organizationLogoUploads.length, 1);
			await page
				.getByRole("button", { name: "Organization logo actions" })
				.click();
			await page.getByRole("menuitem", { name: "Remove logo" }).click();
			await waitForMockState(
				"the organization logo to be removed",
				() => state.organizations[0]?.logo === null
			);
			assert.equal(
				state.apiCalls.includes(
					"DELETE /api/organizations/organization-1/logo"
				),
				true
			);

			await page.getByRole("tab", { name: "Members" }).click();
			await page.getByText("Members (2)", { exact: true }).waitFor();
			await page
				.getByRole("button", { name: "Actions for Member Builder" })
				.click();
			await page.getByRole("menuitem", { name: "Make admin" }).click();
			await waitForMockState(
				"the member promotion to persist",
				() =>
					state.organizations[0]?.members.find(
						(member) => member.id === "membership-member"
					)?.role === "admin"
			);
			await page.getByText("admin", { exact: true }).waitFor();
			await page
				.getByRole("button", { name: "Actions for Member Builder" })
				.click();
			await page.getByRole("menuitem", { name: "Make member" }).click();
			await waitForMockState(
				"the member role change to persist",
				() =>
					state.organizations[0]?.members.find(
						(member) => member.id === "membership-member"
					)?.role === "member"
			);
			await page
				.getByRole("button", { name: "Actions for Member Builder" })
				.click();
			await page.getByRole("menuitem", { name: "Remove member" }).click();
			await waitForMockState(
				"the organization member removal to persist",
				() =>
					!state.organizations[0]?.members.some(
						(member) => member.id === "membership-member"
					)
			);
			await page.getByText("Member Builder", { exact: true }).waitFor({
				state: "hidden",
			});

			await page.getByRole("tab", { name: "Invitations" }).click();
			await page.getByLabel("Invitation role").selectOption("admin");
			await page
				.getByPlaceholder("Email address")
				.fill("new-invite@example.test");
			await page.getByRole("button", { name: "Invite" }).click();
			await waitForMockState("the organization invitation to persist", () =>
				state.organizations[0]?.invitations.some(
					(invitation) => invitation.email === "new-invite@example.test"
				)
			);
			const invitationRow = page
				.getByText("new-invite@example.test", { exact: true })
				.locator("xpath=../..");
			await invitationRow.getByText("admin", { exact: true }).waitFor();
			await invitationRow.getByRole("button", { name: "Cancel" }).click();
			await waitForMockState(
				"the organization invitation cancellation",
				() =>
					!state.organizations[0]?.invitations.some(
						(invitation) => invitation.email === "new-invite@example.test"
					)
			);
			await page
				.getByText("new-invite@example.test", { exact: true })
				.waitFor({ state: "hidden" });

			await page.getByRole("tab", { name: "General" }).click();
			await page.getByRole("button", { name: "Delete", exact: true }).click();
			const deleteDialog = page.getByRole("dialog", {
				name: "Delete Organization",
			});
			const deleteButton = deleteDialog.getByRole("button", {
				name: "Delete Organization",
			});
			assert.equal(await deleteButton.isDisabled(), true);
			await deleteDialog
				.getByPlaceholder("Regression Organization")
				.fill("Wrong name");
			assert.equal(await deleteButton.isDisabled(), true);
			await deleteDialog
				.getByPlaceholder("Regression Organization")
				.fill("Regression Organization");
			assert.equal(await deleteButton.isDisabled(), false);
			await deleteButton.click();
			await waitForMockState(
				"the organization deletion to persist",
				() => state.organizations.length === 0
			);
			await page.waitForURL(`${webUrl}/`);
			assert.equal(
				state.apiCalls.includes("POST /api/auth/organization/delete"),
				true
			);
		}
	);

	flow(
		"limits organization management for members and lets them leave",
		async () => {
			const organization = structuredClone(seedOrganization);
			organization.members = [
				{
					id: "membership-owner",
					role: "owner",
					userId: "organization-owner",
					user: {
						email: "owner@example.test",
						id: "organization-owner",
						image: null,
						name: "Organization Owner",
					},
				},
				{
					id: "membership-current",
					role: "member",
					userId: "e2e-user",
					user: {
						email: "user@example.test",
						id: "e2e-user",
						image: null,
						name: "E2E User",
					},
				},
			];
			state.organizations = [organization];
			state.activeOrganizationId = organization.id;
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/org/${organization.slug}`, {
				waitUntil: "domcontentloaded",
			});
			await page.getByRole("heading", { name: organization.name }).waitFor();
			assert.equal(
				await page.getByPlaceholder("Organization name").isDisabled(),
				true
			);
			assert.equal(
				await page.getByText("Delete organization", { exact: true }).count(),
				0
			);

			await page.getByRole("tab", { name: "Members" }).click();
			await page.getByRole("button", { name: "Actions for E2E User" }).click();
			await page
				.getByRole("menuitem", { name: "Leave organization" })
				.waitFor();
			assert.equal(
				await page.getByRole("menuitem", { name: "Make admin" }).count(),
				0
			);
			await page.getByRole("menuitem", { name: "Leave organization" }).click();
			await waitForMockState(
				"the current member to leave",
				() =>
					!state.organizations[0]?.members.some(
						(member) => member.userId === "e2e-user"
					)
			);
			await page.waitForURL(`${webUrl}/`);
			assert.equal(
				state.apiCalls.includes("POST /api/auth/organization/leave"),
				true
			);
		}
	);

	flow(
		"adds, submits, and removes a private tool from the publisher dashboard",
		async () => {
			state.brands[0].orgId = "organization-1";
			state.organizationTools = [];
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/publishers/example-publisher`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Private Tools" }).waitFor();

			const privateToolUrl = "https://private.example.test/tool";
			await page.getByLabel("Add a tool URL").fill(privateToolUrl);
			await page.getByLabel("We made this").check();
			await page.getByRole("button", { name: "Add", exact: true }).click();
			await waitForMockState(
				"the private tool to persist",
				() => state.organizationTools.length === 1
			);
			await page.getByText(privateToolUrl, { exact: true }).first().waitFor();
			assert.equal(state.organizationTools[0]?.ownedByOrg, true);

			page.once("dialog", async (dialog) => {
				assert.equal(
					dialog.message().includes("Submit this tool for public review?"),
					true
				);
				await dialog.accept();
			});
			await page.getByRole("button", { name: "Submit publicly" }).click();
			await waitForMockState(
				"public tool submission to persist",
				() => state.organizationTools[0]?.submittedPublicly === true
			);
			await page.getByText("Submitted for review", { exact: true }).waitFor();
			assert.equal(
				state.toolRequests.some((request) => request.url === privateToolUrl),
				true
			);

			page.once("dialog", async (dialog) => {
				assert.equal(
					dialog.message().includes("Remove this tool from your private list?"),
					true
				);
				await dialog.accept();
			});
			await page.getByRole("button", { name: "Remove", exact: true }).click();
			await waitForMockState(
				"the private tool removal to persist",
				() => state.organizationTools.length === 0
			);
			await page
				.getByText(privateToolUrl, { exact: true })
				.first()
				.waitFor({ state: "hidden" });
			assert.equal(
				state.apiCalls.includes("POST /api/organizations/organization-1/tools"),
				true
			);
		}
	);

	flow(
		"creates a public builder profile and publishes a portfolio project",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/portfolio`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: "A home for what you make." })
				.waitFor();

			await page.getByLabel("Display name").fill("Regression Builder");
			await page.getByLabel("Profile handle").fill("regression-builder");
			await page.getByLabel("I am here as").selectOption("builder");
			await page.getByLabel("Headline").fill("Building tools that ship");
			await page.getByLabel("Location").fill("Singapore");
			await page.getByLabel("Website").fill("https://portfolio.example.test");
			await page
				.getByLabel("About")
				.fill("I build small tools for software teams.");
			await page.getByLabel("Skills").fill("TypeScript, UX, AI");
			await page.getByLabel("Open to opportunities").check();
			await page.getByRole("button", { name: "Create profile" }).click();
			await waitForMockState(
				"the builder profile to persist",
				() => state.publicProfile?.handle === "regression-builder"
			);
			assert.deepEqual(state.publicProfile, {
				accountType: "builder",
				bio: "I build small tools for software teams.",
				displayName: "Regression Builder",
				handle: "regression-builder",
				headline: "Building tools that ship",
				isPublic: true,
				location: "Singapore",
				openToWork: true,
				projectCount: 0,
				skills: ["TypeScript", "UX", "AI"],
				websiteUrl: "https://portfolio.example.test",
			});
			await page.getByRole("link", { name: "View public page" }).waitFor();

			await page
				.getByLabel("Project name")
				.fill("Regression Portfolio Project");
			await page.getByLabel("What is it?").selectOption("website");
			await page
				.getByLabel("One-line description")
				.fill("A complete portfolio project flow.");
			await page.getByLabel("Category").fill("Developer tools");
			await page.getByLabel("Tags").fill("AI, testing");
			await page
				.getByLabel("Live project link")
				.fill("https://project.example.test");
			await page
				.getByLabel("Source code")
				.fill("https://github.com/example/project");
			await page
				.getByLabel("What did you build?")
				.fill("A project created by the browser regression suite.");
			await page.getByLabel("Card color").selectOption("blue");
			await page.getByRole("button", { name: "Add project" }).click();
			await waitForMockState(
				"the portfolio project to persist",
				() => state.portfolioProjects.length === 1
			);
			const { createdAt, ...savedProject } = state.portfolioProjects[0];
			assert.equal(Number.isFinite(Date.parse(createdAt)), true);
			assert.deepEqual(savedProject, {
				category: "Developer tools",
				coverStyle: "blue",
				demoUrl: "https://project.example.test",
				description: "A project created by the browser regression suite.",
				id: "portfolio-project-1",
				owner: {
					handle: "regression-builder",
					name: "Regression Builder",
				},
				sourceUrl: "https://github.com/example/project",
				tagline: "A complete portfolio project flow.",
				tags: ["AI", "testing"],
				title: "Regression Portfolio Project",
				type: "website",
			});
			await page
				.getByRole("link", {
					name: "Regression Portfolio Project",
					exact: true,
				})
				.waitFor();

			await page.getByRole("link", { name: "View public page" }).click();
			await page.waitForURL(`${webUrl}/people/regression-builder`);
			await page.getByRole("heading", { name: "Regression Builder" }).waitFor();
			await page.getByText("Open to work", { exact: true }).waitFor();
			await page
				.getByRole("link", {
					name: "Regression Portfolio Project",
					exact: true,
				})
				.waitFor();
		}
	);

	flow(
		"filters projects and follows a project through its public profile",
		async () => {
			state.publicProfile = {
				...seedPublicProfile,
				skills: [...seedPublicProfile.skills],
			};
			state.portfolioProjects = [
				{ ...seedShowcaseProject, tags: [...seedShowcaseProject.tags] },
				{
					...seedSecondShowcaseProject,
					tags: [...seedSecondShowcaseProject.tags],
				},
			];
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/projects`, { waitUntil: "domcontentloaded" });
			const projectSearchForm = page.locator('form[action="/projects"]');
			await page.getByRole("heading", { name: "Made by builders." }).waitFor();
			await page
				.getByRole("link", {
					name: seedShowcaseProject.title,
					exact: true,
				})
				.waitFor();
			await page
				.getByRole("link", {
					name: seedSecondShowcaseProject.title,
					exact: true,
				})
				.waitFor();

			await page.getByLabel("Filter by project type").selectOption("website");
			await projectSearchForm
				.getByRole("button", { name: "Search", exact: true })
				.click();
			await page
				.getByRole("link", {
					name: seedShowcaseProject.title,
					exact: true,
				})
				.waitFor();
			await page
				.getByRole("link", {
					name: seedSecondShowcaseProject.title,
					exact: true,
				})
				.waitFor({ state: "hidden" });
			await page.getByRole("link", { name: "AI", exact: true }).first().click();
			await page.waitForURL(
				(currentUrl) =>
					new URL(currentUrl.href).searchParams.get("category") === "AI"
			);
			await page
				.getByRole("link", {
					name: seedShowcaseProject.title,
					exact: true,
				})
				.waitFor();
			await page
				.getByRole("link", {
					name: seedSecondShowcaseProject.title,
					exact: true,
				})
				.waitFor({ state: "hidden" });

			await page
				.getByRole("link", {
					name: `View ${seedShowcaseProject.title} project`,
				})
				.click();
			await page.waitForURL(`${webUrl}/projects/${seedShowcaseProject.id}`);
			await page
				.getByRole("heading", { name: seedShowcaseProject.title })
				.waitFor();
			await page.getByText(seedShowcaseProject.description).waitFor();
			assert.equal(
				await page
					.getByRole("link", { name: "Visit live project" })
					.getAttribute("href"),
				seedShowcaseProject.demoUrl
			);
			assert.equal(
				await page
					.getByRole("link", { name: "View source" })
					.getAttribute("href"),
				seedShowcaseProject.sourceUrl
			);

			await page.getByRole("link", { name: "See their other work" }).click();
			await page.waitForURL(`${webUrl}/people/${seedPublicProfile.handle}`);
			await page
				.getByRole("heading", { name: seedPublicProfile.displayName })
				.waitFor();
			await page
				.getByRole("link", {
					name: seedShowcaseProject.title,
					exact: true,
				})
				.waitFor();
			assert.equal(
				state.apiCalls.includes(
					`GET /api/community/projects/${seedShowcaseProject.id}`
				),
				true
			);
		}
	);

	flow("filters talent by skills, availability, and search", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/talent`, { waitUntil: "domcontentloaded" });
		const talentSearchForm = page.locator('form[action="/talent"]');
		await page
			.getByRole("heading", { name: "Find the person behind the work." })
			.waitFor();
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		await page.getByText("Design Builder", { exact: true }).waitFor();

		await page.getByRole("link", { name: "AI", exact: true }).click();
		await page.waitForURL(
			(currentUrl) =>
				new URL(currentUrl.href).searchParams.get("skill") === "AI"
		);
		await page.getByRole("heading", { name: "AI builders" }).waitFor();
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		await page
			.getByText("Design Builder", { exact: true })
			.waitFor({ state: "hidden" });

		await page.getByLabel("Open to work").check();
		await talentSearchForm
			.getByRole("button", { name: "Search", exact: true })
			.click();
		await page.waitForURL(
			(currentUrl) =>
				new URL(currentUrl.href).searchParams.get("openToWork") === "true"
		);
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		await page
			.getByRole("article")
			.filter({ hasText: "Regression Builder" })
			.getByText("Open to work", { exact: true })
			.waitFor();
		await page.getByLabel("Search builders").fill("TypeScript");
		await talentSearchForm
			.getByRole("button", { name: "Search", exact: true })
			.click();
		await page.waitForURL(
			(currentUrl) =>
				new URL(currentUrl.href).searchParams.get("q") === "TypeScript"
		);
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		assert.equal(
			state.apiCalls.some(
				(call) =>
					call.includes("GET /api/community/talent?") &&
					call.includes("skill=AI") &&
					call.includes("openToWork=true") &&
					call.includes("q=TypeScript")
			),
			true
		);
	});

	flow(
		"hosts a community event and sees it in the public calendar",
		async () => {
			state.publicProfile = {
				...seedPublicProfile,
				skills: [...seedPublicProfile.skills],
			};
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/events?host=true`, {
				waitUntil: "domcontentloaded",
			});
			await page
				.getByRole("heading", { name: "Host something worth building for" })
				.waitFor();
			await page.getByLabel("Event name").fill("Hosted Regression Meetup");
			await page.getByLabel("Format").selectOption("meetup");
			await page.getByLabel("Starts").fill("2030-10-01T10:00");
			await page.getByLabel("Ends").fill("2030-10-01T12:00");
			await page.getByLabel("Where").selectOption("in-person");
			await page.getByLabel("Location").fill("Singapore");
			await page.getByLabel("Prize (optional)").fill("Community credits");
			await page
				.getByLabel("Registration link (optional)")
				.fill("https://events.example.test/register");
			await page
				.getByLabel("What will people do?")
				.fill("Build together and share what you learn.");
			await page.getByLabel("Topics").fill("AI, community");
			await page.getByRole("button", { name: "Publish event" }).click();
			await waitForMockState(
				"the hosted event to persist",
				() => state.communityEvents[0]?.title === "Hosted Regression Meetup"
			);
			await page
				.getByRole("heading", { name: "Host something worth building for" })
				.waitFor({ state: "hidden" });
			assert.deepEqual(
				{
					description: state.communityEvents[0]?.description,
					location: state.communityEvents[0]?.location,
					mode: state.communityEvents[0]?.mode,
					organizer: state.communityEvents[0]?.organizer,
					prize: state.communityEvents[0]?.prize,
					registrationUrl: state.communityEvents[0]?.registrationUrl,
					tags: state.communityEvents[0]?.tags,
					title: state.communityEvents[0]?.title,
					type: state.communityEvents[0]?.type,
				},
				{
					description: "Build together and share what you learn.",
					location: "Singapore",
					mode: "in-person",
					organizer: {
						handle: seedPublicProfile.handle,
						name: seedPublicProfile.displayName,
					},
					prize: "Community credits",
					registrationUrl: "https://events.example.test/register",
					tags: ["AI", "community"],
					title: "Hosted Regression Meetup",
					type: "meetup",
				}
			);
			await page
				.getByText("Hosted Regression Meetup", { exact: true })
				.waitFor();
			await page.reload({ waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByText("Hosted Regression Meetup", { exact: true })
				.waitFor();
			await page
				.getByRole("link", { name: "Hosted Regression Meetup" })
				.click();
			await page.waitForURL(
				`${webUrl}/events/hosted-event-${state.communityEvents.length}`
			);
			await page
				.getByRole("heading", { name: "Hosted Regression Meetup" })
				.waitFor();
			assert.equal(state.apiCalls.includes("POST /api/community/events"), true);
		}
	);

	flow(
		"requires a public builder profile before hosting an event",
		async () => {
			state.publicProfile = null;
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/events?host=true`, {
				waitUntil: "domcontentloaded",
			});
			await page.getByLabel("Event name").fill("Profile-gated Event");
			await page.getByLabel("Starts").fill("2030-10-02T10:00");
			await page.getByLabel("Ends").fill("2030-10-02T12:00");
			await page
				.getByLabel("What will people do?")
				.fill("A profile-gated community event.");
			await page.getByRole("button", { name: "Publish event" }).click();
			await page.waitForURL(`${webUrl}/portfolio`);
			await page
				.getByRole("heading", { name: "A home for what you make." })
				.waitFor();
			assert.equal(state.apiCalls.includes("POST /api/community/events"), true);
			assert.equal(
				state.communityEvents.some(
					(event) => event.title === "Profile-gated Event"
				),
				false
			);
		}
	);

	flow(
		"publishes a community update, reacts to it, and posts a reply",
		async () => {
			state.publicProfile = {
				accountType: "builder",
				bio: "A browser fixture builder.",
				displayName: "Regression Builder",
				handle: "regression-builder",
				headline: "Building tools that ship",
				isPublic: true,
				location: "Singapore",
				openToWork: false,
				projectCount: 0,
				skills: ["TypeScript"],
				websiteUrl: "https://portfolio.example.test",
			};
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByLabel("Write a build update")
				.fill("Regression build update");
			await page.getByLabel("Update type").selectOption("discussion");
			await page.getByLabel("Tags separated by commas").fill("AI, regression");
			await page.getByRole("button", { name: "Post update" }).click();
			await waitForMockState(
				"the community post to persist",
				() => state.communityPosts.length === 1
			);
			assert.deepEqual(
				{
					body: state.communityPosts[0]?.body,
					tags: state.communityPosts[0]?.tags,
					type: state.communityPosts[0]?.type,
				},
				{
					body: "Regression build update",
					tags: ["AI", "regression"],
					type: "discussion",
				}
			);
			await page
				.getByText("Regression build update", { exact: true })
				.waitFor();

			await page.getByRole("button", { name: "0 likes" }).click();
			await waitForMockState(
				"the post reaction to persist",
				() =>
					state.communityPosts[0]?.liked === true &&
					state.communityPosts[0]?.likeCount === 1
			);
			await page
				.getByRole("button", { name: "1 likes", pressed: true })
				.waitFor();

			await page.getByRole("button", { name: "0 replies" }).click();
			await page
				.getByPlaceholder("Add something useful...")
				.fill("Useful reply");
			await page.getByRole("button", { name: "Post reply" }).click();
			await waitForMockState(
				"the post reply to persist",
				() => state.communityPosts[0]?.commentCount === 1
			);
			await waitForText(page, "Useful reply");
			assert.equal(state.communityPosts[0]?.comments[0]?.body, "Useful reply");

			await page.reload({ waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByText("Regression build update", { exact: true })
				.waitFor();
			await page.getByRole("button", { name: "1 replies" }).click();
			await waitForText(page, "Useful reply");
		}
	);

	flow(
		"publishes a draft catalog entry from the row context menu",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/entries`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByRole("heading", { name: "Entries" }).waitFor();
			await page.getByText(seedEntry.name).waitFor();
			await page.getByText(seedEntry.name).click({ button: "right" });
			await page.getByRole("menuitem", { name: "Publish" }).click();
			const entryRow = page
				.getByRole("row")
				.filter({ hasText: seedEntry.name });
			try {
				await entryRow
					.getByText("Published", { exact: true })
					.first()
					.waitFor();
			} catch (error) {
				stderr.write(
					`[web-e2e] entry status=${state.entries[0]?.status}; api=${state.apiCalls.join(", ")}; pageErrors=${pageErrors.get(page).join(" | ")}\n`
				);
				throw error;
			}
			await waitForMockState(
				"the entry publish request to persist",
				() => state.entries[0]?.status === "published"
			);
			assert.equal(state.entries[0]?.status, "published");
			assert.equal(
				state.apiCalls.includes("PATCH /api/admin/entries/entry-1"),
				true
			);

			const entryListReadsBeforeEdit = state.apiCalls.filter(
				(call) => call === "GET /api/admin/entries"
			).length;
			await page.getByText(seedEntry.name).click({ button: "right" });
			await page.getByRole("menuitem", { name: "Edit full form" }).click();
			const editDialog = page.getByRole("dialog", {
				name: `Edit entry: ${seedEntry.name}`,
			});
			await editDialog.getByLabel("Name").fill("Renamed example tool");
			await editDialog.getByLabel("Categories").fill("AI, regression");
			await editDialog.getByLabel("Tags").fill("tested, durable");
			await editDialog.getByText("Body (detailed write-up)").click();
			await editDialog
				.getByLabel("Overview")
				.fill("Updated from the admin editor.");
			await editDialog
				.getByLabel("Key Features")
				.fill("Reliable updates\nSaved body fields");
			await editDialog.getByRole("button", { name: "Save changes" }).click();
			await editDialog.waitFor({ state: "hidden" });
			await waitForMockState(
				"the full entry edit to persist",
				() => state.entries[0]?.name === "Renamed example tool"
			);
			assert.deepEqual(state.entries[0]?.categories, ["AI", "regression"]);
			assert.deepEqual(state.entries[0]?.tags, ["tested", "durable"]);
			assert.deepEqual(state.entries[0]?.body, {
				gettingStarted: "Initial setup",
				keyFeatures: ["Reliable updates", "Saved body fields"],
				limitations: "Initial limitation",
				overview: "Updated from the admin editor.",
				useCases: "Initial use case",
			});
			await waitForMockState(
				"the entry list to refresh after editing",
				() =>
					state.apiCalls.filter((call) => call === "GET /api/admin/entries")
						.length > entryListReadsBeforeEdit
			);
			await waitForText(page, "Renamed example tool");

			await page.getByText("Renamed example tool").click({ button: "right" });
			await page.getByRole("menuitem", { name: "Process AI" }).click();
			await waitForMockState(
				"the entry AI processing request to persist",
				() => state.entries[0]?.aiProcessed === true
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/entries/entry-1/process"),
				true
			);

			await page.getByText("Renamed example tool").click({ button: "right" });
			await page.getByRole("menuitem", { name: "Archive" }).click();
			await waitForMockState(
				"the entry archive request to persist",
				() => state.entries[0]?.status === "archived"
			);
			const updatedEntryRow = page
				.getByRole("row")
				.filter({ hasText: "Renamed example tool" });
			await updatedEntryRow.getByText("Archived", { exact: true }).waitFor();
		}
	);

	flow(
		"creates an entry and runs selected bulk process, publish, archive, and delete actions",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/entries`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByRole("heading", { name: "Entries" }).waitFor();

			await page.getByRole("button", { name: "+ New entry" }).click();
			const createDialog = page.getByRole("dialog", { name: "New entry" });
			await createDialog.getByLabel("Name").fill("Bulk regression tool");
			await createDialog
				.getByLabel("Tagline")
				.fill("A catalog entry used by the bulk workflow test.");
			await createDialog
				.getByLabel("Homepage URL")
				.fill("https://bulk.example.test");
			await createDialog.getByLabel("Categories").fill("testing, regression");
			await createDialog.getByLabel("Tags").fill("browser, persisted");
			await createDialog.getByRole("button", { name: "Create entry" }).click();
			await createDialog.waitFor({ state: "hidden" });
			await waitForMockState("the new admin entry to persist", () =>
				state.entries.some((entry) => entry.name === "Bulk regression tool")
			);
			const createdEntry = state.entries.find(
				(entry) => entry.name === "Bulk regression tool"
			);
			assert.equal(createdEntry?.slug, "bulk-regression-tool");
			assert.deepEqual(createdEntry?.categories, ["testing", "regression"]);
			assert.deepEqual(createdEntry?.tags, ["browser", "persisted"]);
			assert.equal(state.apiCalls.includes("POST /api/admin/entries"), true);

			await page.getByText("Bulk regression tool").waitFor();
			const entryNames = [seedEntry.name, "Bulk regression tool"];
			const selectEntries = async () => {
				for (const name of entryNames) {
					const row = page.getByRole("row").filter({ hasText: name });
					await row
						.getByRole("checkbox", { name: "Select row" })
						.locator("xpath=../label")
						.click();
				}
			};

			await selectEntries();
			await page.getByText("2 selected").waitFor();
			await page.getByRole("button", { name: "Process AI" }).click();
			await waitForMockState(
				"bulk AI processing to persist for both entries",
				() => state.entries.every((entry) => entry.aiProcessed === true)
			);
			assert.deepEqual(state.lastPayload?.ids, ["entry-1", "entry-2"]);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/entries/bulk-process"),
				true
			);

			await selectEntries();
			await page.getByRole("button", { name: "Publish", exact: true }).click();
			await waitForMockState("bulk publishing to persist", () =>
				state.entries.every((entry) => entry.status === "published")
			);
			for (const name of entryNames) {
				await page
					.getByRole("row")
					.filter({ hasText: name })
					.getByText("Published", { exact: true })
					.waitFor();
			}

			await selectEntries();
			await page.getByRole("button", { name: "Archive", exact: true }).click();
			await waitForMockState("bulk archiving to persist", () =>
				state.entries.every((entry) => entry.status === "archived")
			);
			for (const name of entryNames) {
				await page
					.getByRole("row")
					.filter({ hasText: name })
					.getByText("Archived", { exact: true })
					.waitFor();
			}

			await page
				.getByRole("row")
				.filter({ hasText: "Bulk regression tool" })
				.getByRole("checkbox", { name: "Select row" })
				.locator("xpath=../label")
				.click();
			await page.getByRole("button", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, {
				accept: false,
				text: DELETE_ENTRY_CONFIRMATION,
			});
			assert.equal(
				state.entries.some((entry) => entry.name === "Bulk regression tool"),
				true
			);

			await page.getByRole("button", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, {
				accept: true,
				text: DELETE_ENTRY_CONFIRMATION,
			});
			await waitForMockState(
				"the selected entry deletion to persist",
				() =>
					!state.entries.some((entry) => entry.name === "Bulk regression tool")
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/entries/bulk-hard-delete"),
				true
			);
		}
	);

	flow(
		"resolves and dismisses entry update requests from the admin review dialog",
		async () => {
			state.entries[0].pendingRequests = 2;
			state.updateRequests = [
				{
					_id: "update-1",
					comment: "The listed price is out of date.",
					createdAt: "2030-01-03T00:00:00.000Z",
					entryId: "entry-1",
					reasons: ["wrong-pricing"],
					status: "pending",
				},
				{
					_id: "update-2",
					comment: "The main link now redirects.",
					createdAt: "2030-01-04T00:00:00.000Z",
					entryId: "entry-1",
					reasons: ["broken-links"],
					status: "pending",
				},
			];
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/entries`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByText(seedEntry.name).waitFor();
			await page.getByText(seedEntry.name).click({ button: "right" });
			await page
				.getByRole("menuitem", { name: UPDATE_REQUEST_MENU_NAME, exact: true })
				.click();

			const dialog = page.getByRole("dialog", {
				name: "Update requests for Example tool",
			});
			await dialog.getByText("The listed price is out of date.").waitFor();
			await dialog
				.getByRole("button", { name: "Mark resolved" })
				.first()
				.click();
			await dialog.getByText("resolved", { exact: true }).waitFor();
			await waitForMockState(
				"the entry request resolution to persist",
				() => state.updateRequests[0]?.status === "resolved"
			);
			assert.equal(
				state.apiCalls.includes(
					"PATCH /api/admin/entries/_/update-requests/update-1"
				),
				true
			);

			await dialog.getByRole("button", { name: "Dismiss" }).click();
			await dialog.getByText("dismissed", { exact: true }).waitFor();
			await waitForMockState(
				"the entry request dismissal to persist",
				() => state.updateRequests[1]?.status === "dismissed"
			);
			assert.equal(
				state.apiCalls.includes(
					"PATCH /api/admin/entries/_/update-requests/update-2"
				),
				true
			);
		}
	);

	flow(
		"creates, edits, publishes, and deletes a news item through the page",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/news`, { waitUntil: "load" });
			await page.getByRole("heading", { exact: true, name: "News" }).waitFor();
			await page.getByText(seedNews.title).waitFor();

			await page.getByRole("button", { name: "+ New item" }).click();
			const createDialog = page.getByRole("dialog", { name: "New news item" });
			await createDialog.getByLabel("Title").fill("New regression news item");
			await createDialog.getByLabel("Summary").fill("A tested news summary.");
			await createDialog
				.getByLabel("Source URL")
				.fill("https://example.test/new-story");
			await createDialog.getByLabel("Source name").fill("Test Source");
			await createDialog.getByLabel("Topics").fill("testing, release");
			await createDialog.getByRole("button", { name: "Create" }).click();
			await createDialog.waitFor({ state: "hidden" });
			await page.getByText("New regression news item").waitFor();

			const createdItem = state.news.find(
				(item) => item.title === "New regression news item"
			);
			assert.deepEqual(createdItem?.topics, ["testing", "release"]);

			await page
				.getByText("New regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Process AI" }).click();
			await waitForMockState(
				"the news AI processing request to persist",
				() => createdItem?.aiProcessed === true
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/news/news-2/process"),
				true
			);

			await page
				.getByText("New regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Publish" }).click();
			const createdRow = page
				.getByRole("row")
				.filter({ hasText: "New regression news item" });
			await createdRow.getByText("Published", { exact: true }).waitFor();
			await waitForMockState(
				"the news publish request to persist",
				() => createdItem?.status === "published"
			);
			assert.equal(createdItem?.status, "published");

			await page
				.getByText("New regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Edit" }).click();
			const editDialog = page.getByRole("dialog", {
				name: "Edit news item: New regression news item",
			});
			await editDialog.getByLabel("Title").fill("Updated regression news item");
			await editDialog.getByRole("button", { name: "Save changes" }).click();
			await page.getByText("Updated regression news item").waitFor();
			assert.equal(createdItem?.title, "Updated regression news item");

			await page
				.getByText("Updated regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Unpublish" }).click();
			await waitForMockState(
				"the news item to be unpublished",
				() => createdItem?.status === "draft"
			);
			const updatedRow = page
				.getByRole("row")
				.filter({ hasText: "Updated regression news item" });
			await updatedRow.getByText("Draft", { exact: true }).waitFor();

			await page
				.getByText("Updated regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Publish" }).click();
			await waitForMockState(
				"the news item to be republished",
				() => createdItem?.status === "published"
			);

			await page
				.getByText("Updated regression news item")
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, { accept: true });
			await page.getByText("Updated regression news item").waitFor({
				state: "hidden",
			});
			await waitForMockState(
				"the news delete request to persist",
				() => !state.news.some((item) => item._id === createdItem?._id)
			);
			assert.equal(
				state.news.some((item) => item._id === createdItem?._id),
				false
			);
		}
	);

	flow("runs the news bulk process, publish, and delete controls", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/news`, { waitUntil: "load" });
		await page.getByRole("heading", { exact: true, name: "News" }).waitFor();
		await page.getByText(seedNews.title).waitFor();
		const newsRow = page.getByRole("row").filter({ hasText: seedNews.title });

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Process AI" }).click();
		await waitForMockState(
			"the selected news item to finish processing",
			() => state.news[0]?.aiProcessed === true
		);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/news/bulk-process"),
			true
		);

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Publish", exact: true }).click();
		await waitForMockState(
			"the selected news item to be published",
			() => state.news[0]?.status === "published"
		);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/news/bulk-publish"),
			true
		);

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Delete", exact: true }).click();
		await answerConfirmDialog(page, { accept: true });
		await waitForMockState(
			"the selected news item to be deleted",
			() => state.news.length === 0
		);
		await newsRow.waitFor({ state: "hidden" });
		assert.equal(
			state.apiCalls.includes("POST /api/admin/news/bulk-delete"),
			true
		);
	});

	flow("filters, sorts, and changes visible news columns", async () => {
		state.news = [
			{
				...seedNews,
				topics: [...seedNews.topics],
				title: "Zebra product update",
			},
			{ ...seedSecondNews, topics: [...seedSecondNews.topics] },
		];
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/news`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { exact: true, name: "News" }).waitFor();
		await page.getByText("Zebra product update").waitFor();
		await page.getByText("Alpha product update").waitFor();

		const sortMenu = page.getByRole("button", { name: SORT_MENU_NAME });
		await sortMenu.click();
		await page.getByRole("button", { name: "Add sort" }).click();
		await page
			.getByRole("row")
			.nth(1)
			.getByText("Alpha product update")
			.waitFor();
		await sortMenu.click();
		await page
			.getByRole("button", { name: "Reset sorting" })
			.dispatchEvent("click");
		await page
			.getByRole("row")
			.nth(1)
			.getByText("Zebra product update")
			.waitFor();
		await page.keyboard.press("Escape");

		await page.getByRole("button", { name: "Filter" }).click();
		await page.getByRole("button", { name: "Add filter" }).click();
		const filterDialog = page.getByRole("dialog", { name: "Filter by" });
		assert.equal(
			(
				await filterDialog.locator('button[id$="-field-trigger"]').innerText()
			).trim(),
			"Title"
		);
		await page.getByPlaceholder("Value").fill("Alpha product update");
		await page
			.getByRole("row")
			.filter({ hasText: "Zebra product update" })
			.waitFor({ state: "hidden" });
		try {
			await page
				.getByRole("row")
				.filter({ hasText: "Alpha product update" })
				.waitFor({ timeout: 3000 });
		} catch (error) {
			stderr.write(
				`[web-e2e] filter value=${await page.getByPlaceholder("Value").inputValue()}; body=${(await page.locator("body").innerText()).slice(0, 1200)}\n`
			);
			throw error;
		}
		await page
			.getByRole("button", { name: "Reset filters" })
			.dispatchEvent("click");
		await page.getByText("Zebra product update").waitFor();
		await page.keyboard.press("Escape");

		const zebraRow = page
			.getByRole("row")
			.filter({ hasText: "Zebra product update" });
		const sourceCell = zebraRow.getByText("Example News", { exact: true });
		await sourceCell.waitFor();
		const columnsMenu = page.getByRole("combobox", { name: "Toggle columns" });
		await columnsMenu.click();
		await page.getByPlaceholder("Search columns...").waitFor();
		await page
			.getByRole("option", { name: "Source", exact: true })
			.dispatchEvent("click");
		await sourceCell.waitFor({ state: "hidden" });
		await columnsMenu.click();
		await page
			.getByRole("option", { name: "Source", exact: true })
			.dispatchEvent("click");
		await sourceCell.waitFor();
	});

	flow(
		"filters, sorts, and changes columns on every admin data grid",
		async () => {
			state.entries.push({
				...seedEntry,
				_id: "entry-alpha",
				description: "An alpha entry for the admin data-grid check.",
				name: "Alpha Regression Entry",
				slug: "alpha-regression-entry",
			});
			state.brands[0] = {
				...state.brands[0],
				description: "A row used to verify brand grid settings.",
				name: "Zebra Studio",
			};
			state.brands.push({
				...seedBrand,
				_id: "brand-alpha",
				name: "Alpha Publisher",
				slug: "alpha-publisher",
			});
			state.claims = [
				{ ...seedClaim, brandName: "Example Publisher" },
				{
					...seedRejectClaim,
					brandName: "Alpha Publisher",
					status: "approved",
				},
			];
			state.toolRequests.push({
				...seedToolRequest,
				_id: "request-alpha",
				publisherName: "Alpha Publisher",
				url: "https://alpha.example.test/tool",
			});
			state.sponsorships = [
				{ ...seedCancelSponsorship },
				{ ...seedSponsorship },
			];
			state.users = [{ ...seedUser }, { ...seedOtherUser }];

			const page = await pageForRole("admin");
			const grids = [
				{
					columnName: "Name",
					filterField: "Name",
					filterValue: "Alpha Regression Entry",
					filteredValue: seedEntry.name,
					initialFirst: seedEntry.name,
					path: "/admin/entries",
					sortField: "Name",
					sortedFirst: "Alpha Regression Entry",
				},
				{
					columnName: "Name",
					filterField: "Name",
					filterValue: "Alpha Publisher",
					filteredValue: "Zebra Studio",
					initialFirst: "Zebra Studio",
					path: "/admin/brands",
					sortField: "Name",
					sortedFirst: "Alpha Publisher",
				},
				{
					columnName: "Publisher",
					filterField: "Publisher",
					filterValue: "Alpha Publisher",
					filteredValue: seedClaim.brandName,
					initialFirst: seedClaim.brandName,
					path: "/admin/brand-claims",
					sortField: "Publisher",
					sortedFirst: "Alpha Publisher",
				},
				{
					columnName: "Publisher",
					filterField: "Publisher",
					filterValue: "Alpha Publisher",
					filteredValue: seedToolRequest.publisherName,
					initialFirst: seedToolRequest.publisherName,
					path: "/admin/requests",
					sortField: "Publisher",
					sortedFirst: "Alpha Publisher",
				},
				{
					columnName: "Company",
					filterField: "Company",
					filterValue: seedSponsorship.companyName,
					filteredValue: seedCancelSponsorship.companyName,
					initialFirst: seedCancelSponsorship.companyName,
					path: "/admin/sponsorships",
					sortField: "Company",
					sortedFirst: seedSponsorship.companyName,
				},
				{
					columnName: "Email",
					filterField: "Email",
					filterValue: seedOtherUser.email,
					filteredValue: seedUser.email,
					initialFirst: seedUser.email,
					path: "/admin/users",
					sortField: "Email",
					sortedFirst: seedOtherUser.email,
				},
			];

			for (const grid of grids) {
				try {
					await exerciseAdminGridSettings(page, grid);
				} catch (error) {
					const message =
						error instanceof Error ? error.message : String(error);
					throw new Error(`Admin grid ${grid.path} failed: ${message}`);
				}
			}
		}
	);

	flow(
		"creates a brand and verifies it from the row context menu",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/brands`, { waitUntil: "load" });
			await page
				.getByRole("heading", { level: 1, name: "Publishers" })
				.waitFor();
			await page.getByText(seedBrand.name, { exact: true }).waitFor();

			await page.getByRole("button", { name: "New brand" }).click();
			const createDialog = page.getByRole("dialog", { name: "New Brand" });
			await createDialog.getByLabel("Name").fill("Regression Brand");
			await createDialog
				.getByLabel("Website")
				.fill("https://brand.example.test");
			await createDialog
				.getByLabel("Description")
				.fill("Created through the admin form.");
			await createDialog.getByRole("button", { name: "Create" }).click();
			await createDialog.waitFor({ state: "hidden" });
			await page.getByText("Regression Brand").waitFor();
			assert.equal(state.brands.length, 2);

			await page
				.getByText(seedBrand.name, { exact: true })
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Edit" }).click();
			const editDialog = page.getByRole("dialog", { name: "Edit Brand" });
			await editDialog.getByLabel("Name").fill("Renamed Publisher");
			await editDialog.getByRole("button", { name: "Save" }).click();
			await waitForMockState(
				"the brand update to persist",
				() =>
					state.brands.find((brand) => brand._id === seedBrand._id)?.name ===
					"Renamed Publisher"
			);
			await page.getByText("Renamed Publisher", { exact: true }).waitFor();

			await page
				.getByText("Renamed Publisher", { exact: true })
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Verify brand" }).click();
			await waitForMockState(
				"the brand verification to persist",
				() =>
					state.brands.find((brand) => brand._id === seedBrand._id)?.verified
			);
			const verifiedBrand = state.brands.find(
				(brand) => brand._id === seedBrand._id
			);
			assert.equal(verifiedBrand?.verified, true);
			assert.equal(
				state.apiCalls.includes("PATCH /api/admin/brands/brand-1"),
				true
			);

			await page.route(
				"**/api/brands/example-publisher/logo",
				async (route) => {
					state.apiCalls.push("POST /api/brands/example-publisher/logo");
					state.logoUploads.push({ name: "logo.png", type: "image/png" });
					const brand = state.brands.find((item) => item._id === seedBrand._id);
					if (brand) {
						brand.logo = "https://example.test/logo.png";
					}
					await route.fulfill({
						body: JSON.stringify({ logo: brand?.logo, ok: true }),
						contentType: "application/json",
						status: 200,
					});
				}
			);
			await page
				.getByText("Renamed Publisher", { exact: true })
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Upload logo" }).click();
			await page.locator('input[type="file"]').setInputFiles({
				buffer: Buffer.from("iVBORw0KGgo=", "base64"),
				mimeType: "image/png",
				name: "logo.png",
			});
			await waitForMockState(
				"the brand logo upload to reach the API",
				() => state.logoUploads.length === 1
			);
			assert.equal(
				state.brands.find((brand) => brand._id === seedBrand._id)?.logo,
				"https://example.test/logo.png"
			);

			await page
				.getByText("Regression Brand", { exact: true })
				.click({ button: "right" });
			await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
			const deleteDialog = page.getByRole("dialog", { name: "Delete brand" });
			await deleteDialog
				.getByRole("button", { name: "Delete", exact: true })
				.click();
			await waitForMockState(
				"the brand deletion to persist",
				() => !state.brands.some((brand) => brand.name === "Regression Brand")
			);
			await page.getByText("Regression Brand", { exact: true }).waitFor({
				state: "hidden",
			});
		}
	);

	flow(
		"bulk-verifies and permanently deletes selected publisher brands",
		async () => {
			state.brands.push({
				...seedBrand,
				_id: "brand-2",
				name: "Second Publisher",
				slug: "second-publisher",
				verified: false,
			});
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/brands`, { waitUntil: "load" });
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByText(seedBrand.name, { exact: true }).waitFor();
			await page.getByText("Second Publisher", { exact: true }).waitFor();

			await selectFirstDataRow(page);
			await page
				.getByRole("checkbox", { name: "Select row", exact: true })
				.last()
				.locator("xpath=../label")
				.click();
			await page.getByText("2 selected").waitFor();
			await page.getByRole("button", { name: "Verify", exact: true }).click();
			await waitForMockState("both publisher verifications to persist", () =>
				state.brands.every((brand) => brand.verified)
			);
			for (const name of [seedBrand.name, "Second Publisher"]) {
				const row = page.getByRole("row").filter({ hasText: name });
				await row.getByText(name, { exact: true }).click({ button: "right" });
				await page.getByRole("menuitem", { name: "Edit" }).waitFor();
				assert.equal(
					await page.getByRole("menuitem", { name: "Verify brand" }).count(),
					0
				);
				await page.keyboard.press("Escape");
			}
			assert.equal(
				state.apiCalls.includes("POST /api/admin/brands/bulk-verify"),
				true
			);

			await page
				.getByRole("checkbox", { name: "Select row", exact: true })
				.last()
				.locator("xpath=../label")
				.click();
			await page.getByRole("button", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, {
				accept: false,
				text: DELETE_BRAND_CONFIRMATION,
			});
			assert.equal(
				state.brands.some((brand) => brand._id === "brand-2"),
				true
			);

			await page.getByRole("button", { name: "Delete", exact: true }).click();
			await answerConfirmDialog(page, {
				accept: true,
				text: DELETE_BRAND_CONFIRMATION,
			});
			await waitForMockState(
				"the selected publisher deletion to persist",
				() => !state.brands.some((brand) => brand._id === "brand-2")
			);
			await page.getByText("Second Publisher", { exact: true }).waitFor({
				state: "hidden",
			});
			assert.equal(
				state.apiCalls.includes("POST /api/admin/brands/bulk-delete"),
				true
			);
		}
	);

	flow("marks a tool request reviewed from its row context menu", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/requests`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Tool Requests" }).waitFor();
		await page.getByText(seedToolRequest.publisherName).waitFor();
		await page
			.getByText(seedToolRequest.publisherName)
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Mark reviewed" }).click();
		await waitForMockState(
			"the tool request review to persist",
			() => state.toolRequests[0]?.status === "reviewed"
		);
		const requestRow = page
			.getByRole("row")
			.filter({ hasText: seedToolRequest.publisherName });
		await requestRow.getByText("Reviewed", { exact: true }).waitFor();
		assert.equal(state.toolRequests[0]?.status, "reviewed");
		assert.equal(
			state.apiCalls.includes(
				"POST /api/tool-requests/admin/request-1/reviewed"
			),
			true
		);
	});

	flow("runs the request bulk review and delete controls", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/requests`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Tool Requests" }).waitFor();
		await page.getByText(seedToolRequest.publisherName).waitFor();
		const requestRow = page
			.getByRole("row")
			.filter({ hasText: seedToolRequest.publisherName });

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Mark Reviewed" }).click();
		await waitForMockState(
			"the selected request to be reviewed",
			() => state.toolRequests[0]?.status === "reviewed"
		);
		assert.equal(
			state.apiCalls.includes("POST /api/tool-requests/admin/bulk-reviewed"),
			true
		);

		await selectFirstDataRow(page);
		await page.getByRole("button", { name: "Delete", exact: true }).click();
		await answerConfirmDialog(page, { accept: true });
		await waitForMockState(
			"the selected request to be deleted",
			() => state.toolRequests.length === 0
		);
		await requestRow.waitFor({ state: "hidden" });
		assert.equal(
			state.apiCalls.includes("POST /api/tool-requests/admin/bulk-delete"),
			true
		);
	});

	flow("approves a sponsorship from its row context menu", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/sponsorships`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Sponsorships" }).waitFor();
		await page.getByText(seedSponsorship.companyName).waitFor();
		await page
			.getByText(seedSponsorship.companyName)
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Approve" }).click();
		await waitForMockState(
			"the sponsorship approval request to persist",
			() => state.sponsorships[0]?.status === "active"
		);
		const sponsorshipRow = page
			.getByRole("row")
			.filter({ hasText: seedSponsorship.companyName });
		await sponsorshipRow.getByText("Active", { exact: true }).waitFor();
		assert.equal(state.sponsorships[0]?.status, "active");
		assert.equal(
			state.apiCalls.includes("POST /api/admin/sponsorships/bulk-approve"),
			true
		);
	});

	flow("cancels a sponsorship from its row context menu", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/sponsorships`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Sponsorships" }).waitFor();
		await page.getByText(seedCancelSponsorship.companyName).waitFor();
		await page
			.getByText(seedCancelSponsorship.companyName)
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Cancel" }).click();
		await waitForMockState(
			"the sponsorship cancellation to persist",
			() =>
				state.sponsorships.find(
					(item) => item._id === seedCancelSponsorship._id
				)?.status === "canceled"
		);
		const sponsorshipRow = page
			.getByRole("row")
			.filter({ hasText: seedCancelSponsorship.companyName });
		await sponsorshipRow.getByText("Canceled", { exact: true }).waitFor();
		assert.equal(
			state.apiCalls.includes("POST /api/admin/sponsorships/bulk-cancel"),
			true
		);
	});

	flow("bulk approves all selected sponsorships", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/sponsorships`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Sponsorships" }).waitFor();
		await page.getByText(seedSponsorship.companyName).waitFor();
		await page.getByText(seedCancelSponsorship.companyName).waitFor();

		await selectAllDataRows(page);
		await page.getByText("2 selected", { exact: true }).waitFor();
		await page
			.locator("[data-grid-action-bar]")
			.getByRole("button", { name: "Approve", exact: true })
			.click();
		await waitForMockState("both sponsorship approvals to persist", () =>
			state.sponsorships.every((item) => item.status === "active")
		);
		for (const companyName of [
			seedSponsorship.companyName,
			seedCancelSponsorship.companyName,
		]) {
			await page
				.getByRole("row")
				.filter({ hasText: companyName })
				.getByText("Active", { exact: true })
				.waitFor();
		}
		assert.deepEqual([...state.lastPayload.ids].sort(), [
			"sponsorship-1",
			"sponsorship-2",
		]);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/sponsorships/bulk-approve"),
			true
		);
	});

	flow("bulk cancels all selected sponsorships", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/sponsorships`, { waitUntil: "load" });
		await page.getByRole("heading", { name: "Sponsorships" }).waitFor();
		await page.getByText(seedSponsorship.companyName).waitFor();
		await page.getByText(seedCancelSponsorship.companyName).waitFor();

		await selectAllDataRows(page);
		await page.getByText("2 selected", { exact: true }).waitFor();
		await page
			.locator("[data-grid-action-bar]")
			.getByRole("button", { name: "Cancel", exact: true })
			.click();
		await waitForMockState("both sponsorship cancellations to persist", () =>
			state.sponsorships.every((item) => item.status === "canceled")
		);
		for (const companyName of [
			seedSponsorship.companyName,
			seedCancelSponsorship.companyName,
		]) {
			await page
				.getByRole("row")
				.filter({ hasText: companyName })
				.getByText("Canceled", { exact: true })
				.waitFor();
		}
		assert.deepEqual([...state.lastPayload.ids].sort(), [
			"sponsorship-1",
			"sponsorship-2",
		]);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/sponsorships/bulk-cancel"),
			true
		);
	});

	flow("bulk unbans and deletes the selected users", async () => {
		state.users = [
			{ ...seedUser, banned: true, banReason: "Expired policy review" },
			{ ...seedOtherUser, banned: true, banReason: "Expired policy review" },
		];
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();
		await page.getByText(seedOtherUser.email).waitFor();

		await selectAllDataRows(page);
		await page.getByText("2 selected", { exact: true }).waitFor();
		const actionBar = page.locator("[data-grid-action-bar]");
		await actionBar.getByRole("button", { name: "Unban", exact: true }).click();
		await waitForMockState("the selected users to be unbanned", () =>
			state.users.every((user) => user.banned === false)
		);
		for (const email of [seedUser.email, seedOtherUser.email]) {
			const row = page.getByRole("row").filter({ hasText: email });
			await row.getByText(email, { exact: true }).click({ button: "right" });
			await page.getByRole("menuitem", { name: "Ban user" }).waitFor();
			await page
				.getByRole("menuitem", { name: "Unban" })
				.waitFor({ state: "hidden" });
			await page.keyboard.press("Escape");
		}
		assert.deepEqual([...state.lastPayload.ids].sort(), ["user-1", "user-2"]);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/users/bulk-unban"),
			true
		);

		await selectAllDataRows(page);
		await page.getByText("2 selected", { exact: true }).waitFor();
		await page
			.locator("[data-grid-action-bar]")
			.getByRole("button", { name: "Delete", exact: true })
			.click();
		await answerConfirmDialog(page, { accept: true, text: "Delete 2 users?" });
		await waitForMockState(
			"both selected users to be deleted",
			() => state.users.length === 0
		);
		await page.getByText(seedUser.email).waitFor({ state: "hidden" });
		await page.getByText(seedOtherUser.email).waitFor({ state: "hidden" });
		assert.deepEqual([...state.lastPayload.ids].sort(), ["user-1", "user-2"]);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/users/bulk-delete"),
			true
		);
	});

	flow("revokes all sessions for a selected user", async () => {
		state.sessions = [
			{
				createdAt: "2030-01-01T00:00:00.000Z",
				expiresAt: "2030-02-01T00:00:00.000Z",
				id: "session-1",
				token: "session-token-1",
				userAgent: "Browser test",
			},
			{
				createdAt: "2030-01-02T00:00:00.000Z",
				expiresAt: "2030-02-02T00:00:00.000Z",
				id: "session-2",
				token: "session-token-2",
				userAgent: "Second browser",
			},
		];
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Revoke all sessions" }).click();
		await waitForMockState(
			"all selected user sessions to be revoked",
			() => state.sessions.length === 0
		);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/users/user-1/revoke-sessions"),
			true
		);
	});

	flow("filters the user table from the visible search control", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();
		const search = page.getByPlaceholder("Search by email…");
		await search.fill(seedUser.email);
		const searchButton = page.getByRole("button", { name: "Search users" });
		await searchButton.waitFor({ state: "visible" });
		await searchButton.dispatchEvent("click");
		await waitForMockState("the user search request to reach the API", () =>
			state.apiCalls.includes("GET /api/admin/users?q=builder%40example.test")
		);
		await page.getByText(seedUser.email).waitFor();
		await page.getByText(seedOtherUser.email).waitFor({ state: "hidden" });
	});

	flow("changes a user role and applies a timed ban", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();
		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Set role to admin" }).click();
		const userRow = page.getByRole("row").filter({ hasText: seedUser.email });
		try {
			await userRow.getByText("Admin", { exact: true }).waitFor();
		} catch (error) {
			throw new Error(
				`Role click failed. Page errors: ${pageErrors.get(page).join(" | ")}. User row: ${await userRow.innerText()}. ${error instanceof Error ? error.message : String(error)}`
			);
		}
		await waitForMockState(
			"the user role update to persist",
			() => state.users[0]?.role === "admin"
		);
		assert.equal(state.users[0]?.role, "admin");

		await page.getByText(seedUser.email).click({ button: "right" });
		await page.getByRole("menuitem", { name: "Ban user" }).click();
		const banDialog = page.getByRole("dialog", { name: "Ban user" });
		await banDialog.getByLabel("Reason (optional)").fill("Regression test");
		await banDialog.getByLabel("Expires in days (blank = permanent)").fill("7");
		await banDialog.getByRole("button", { name: "Ban user" }).click();
		await banDialog.waitFor({ state: "hidden" });
		await waitForMockState(
			"the timed ban to persist",
			() => state.users[0]?.banned === true
		);
		assert.equal(state.users[0]?.banned, true);
		assert.equal(state.users[0]?.reason, "Regression test");
		assert.equal(state.users[0]?.expiresInDays, 7);

		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Unban" }).click();
		await waitForMockState(
			"the user unban action to persist",
			() => state.users[0]?.banned === false
		);
		assert.equal(
			state.apiCalls.includes("POST /api/admin/users/user-1/unban"),
			true
		);
	});

	flow("creates a user and revokes an active session", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();

		await page.getByRole("button", { name: "Create user" }).click();
		const createDialog = page.getByRole("dialog", { name: "Create user" });
		await createDialog
			.getByPlaceholder("Email")
			.fill("new-builder@example.test");
		await createDialog.getByPlaceholder("Full name").fill("New Builder");
		await createDialog.getByPlaceholder("Password").fill("test-password-123");
		await createDialog.locator("select").selectOption("editor");
		await createDialog
			.getByRole("button", { name: "Create", exact: true })
			.click();
		await createDialog.waitFor({ state: "hidden" });
		await waitForMockState("the new user to be created", () =>
			state.users.some((user) => user.email === "new-builder@example.test")
		);
		await page.getByText("new-builder@example.test").waitFor();
		assert.equal(
			state.users.find((user) => user.email === "new-builder@example.test")
				?.role,
			"editor"
		);

		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "View sessions" }).click();
		const sessionsDialog = page.getByRole("dialog", { name: "Sessions" });
		await sessionsDialog.getByText("Browser test").waitFor();
		await sessionsDialog.getByRole("button", { name: "Revoke" }).click();
		await sessionsDialog.getByText("No active sessions.").waitFor();
		assert.equal(state.sessions.length, 0);
		assert.equal(
			state.apiCalls.includes(
				"DELETE /api/admin/users/_/sessions/session-token-1"
			),
			true
		);
		await sessionsDialog.getByRole("button", { name: "Close" }).first().click();
		await sessionsDialog.waitFor({ state: "hidden" });

		await page
			.getByText("new-builder@example.test", { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Delete user" }).click();
		const deleteDialog = page.getByRole("dialog", { name: "Delete user" });
		await deleteDialog
			.getByRole("button", { name: "Delete", exact: true })
			.click();
		await waitForMockState(
			"the created user deletion to persist",
			() =>
				!state.users.some((user) => user.email === "new-builder@example.test")
		);
		assert.equal(
			state.apiCalls.includes("DELETE /api/admin/users/user-3"),
			true
		);
	});

	flow("impersonates a user and returns to the admin session", async () => {
		const page = await pageForRole("admin");
		await page.goto(`${webUrl}/admin/users`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Users" }).waitFor();
		await page.getByText(seedUser.email).waitFor();
		await page
			.getByText(seedUser.email, { exact: true })
			.click({ button: "right" });
		await page.getByRole("menuitem", { name: "Impersonate" }).click();
		await waitForMockState(
			"the impersonation request to reach the auth API",
			() => state.impersonatedBy === "e2e-admin-user"
		);
		await page.getByText("Impersonating a user").waitFor();
		assert.equal(
			state.apiCalls.includes("POST /api/auth/admin/impersonate-user"),
			true
		);

		await page.getByRole("button", { name: "Stop impersonating" }).click();
		await waitForMockState(
			"the stop-impersonating request to reach the auth API",
			() => state.impersonatedBy === undefined
		);
		await page.getByText("Impersonating a user").waitFor({ state: "hidden" });
		assert.equal(
			state.apiCalls.includes("POST /api/auth/admin/stop-impersonating"),
			true
		);
	});

	flow(
		"runs a real scrape trigger and checks the returned job result",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/scrape`, { waitUntil: "load" });
			await page.getByRole("heading", { name: "Scrape sources" }).waitFor();
			await page.getByRole("button", { name: "Scrape all" }).nth(0).click();
			await page.getByText("github job started").waitFor();
			await waitForMockState("the GitHub scrape trigger to reach the API", () =>
				state.apiCalls.includes("POST /api/admin/scrape/github-trigger")
			);
			await waitForMockState("the scrape status refresh to reach the API", () =>
				state.apiCalls.includes("GET /api/admin/scrape/status")
			);
			assert.equal(
				state.apiCalls.includes("POST /api/admin/scrape/github-trigger"),
				true
			);
			assert.equal(
				state.apiCalls.includes("GET /api/admin/scrape/status"),
				true
			);
		}
	);

	flow(
		"runs source imports, URL paste, library import, backfill, and purge",
		async () => {
			const page = await pageForRole("admin");
			await page.goto(`${webUrl}/admin/scrape`, { waitUntil: "load" });
			await page.getByRole("heading", { name: "Scrape sources" }).waitFor();

			for (const [title, kind] of [
				["GitHub stars", "github"],
				["Discord", "discord"],
				["Telegram", "telegram"],
			]) {
				const card = page
					.getByText(title, { exact: true })
					.locator("xpath=../..");
				await card.getByRole("button", { name: "10", exact: true }).click();
				await card.getByRole("button", { name: "Import", exact: true }).click();
				await waitForMockState(
					`${kind} import to reach the API`,
					() =>
						state.apiCalls.includes(`POST /api/admin/scrape/${kind}-import`) &&
						state.lastPayload?.count === 10
				);
				await card.getByText("Done. 2 imported", { exact: true }).waitFor();
			}

			for (const [title, kind] of [
				["GitHub stars", "github"],
				["Discord", "discord"],
				["Telegram", "telegram"],
			]) {
				const card = page
					.getByText(title, { exact: true })
					.locator("xpath=../..");
				await card.getByRole("button", { name: "Scrape all" }).click();
				await waitForMockState(`${kind} scrape trigger to reach the API`, () =>
					state.apiCalls.includes(`POST /api/admin/scrape/${kind}-trigger`)
				);
				await page.getByText(new RegExp(`${kind} job started`, "i")).waitFor();
				assert.equal(
					state.apiCalls.includes(`POST /api/admin/scrape/${kind}-trigger`),
					true
				);
			}

			const textPaste = page.getByPlaceholder(
				"Paste any text containing URLs. Each URL is extracted and queued."
			);
			await textPaste.fill("Read https://one.example and https://two.example");
			await page.getByText("2 URLs detected").waitFor();
			await page.getByRole("button", { name: "Queue 2 URLs" }).click();
			await waitForMockState("pasted URLs to reach the API", () =>
				state.apiCalls.includes("POST /api/admin/scrape/text-paste")
			);
			assert.equal(
				state.lastPayload?.text,
				"Read https://one.example and https://two.example"
			);
			await page.getByText("Done. 2 new entries extracted.").waitFor();

			await page.getByLabel("Library name").fill("Regression UI Library");
			await page
				.getByLabel("Component index URL")
				.fill("https://ui.example.test/components");
			const librarySection = page
				.getByRole("heading", { name: "Component library" })
				.locator("xpath=..");
			await librarySection
				.getByRole("button", { name: "Import library" })
				.click();
			try {
				await waitForMockState(
					"the component library import to reach the API",
					() =>
						state.apiCalls.includes("POST /api/admin/scrape/component-library")
				);
			} catch (error) {
				const visibleState = await librarySection.innerText();
				const browserErrors = pageErrors.get(page) ?? [];
				throw new Error(
					`${error instanceof Error ? error.message : String(error)}\n` +
						`Visible component library state: ${visibleState}\n` +
						`Browser errors: ${browserErrors.join(" | ")}`
				);
			}
			assert.deepEqual(state.lastPayload, {
				componentsUrl: "https://ui.example.test/components",
				name: "Regression UI Library",
			});
			await librarySection
				.getByText("Done. 2 imported", { exact: true })
				.waitFor();

			const backfill = page
				.getByRole("heading", { name: "Image backfill" })
				.locator("xpath=..");
			await backfill.getByRole("button", { name: "25", exact: true }).click();
			await backfill.getByRole("button", { name: "Backfill" }).click();
			await waitForMockState(
				"the image backfill request to finish",
				() => state.backfill.processed === 25
			);
			assert.deepEqual(state.lastPayload, { limit: 25 });
			await backfill.getByText("25 checked").waitFor();

			await page
				.getByRole("button", { name: "Purge processed github" })
				.click();
			await answerConfirmDialog(page, { accept: true });
			await waitForMockState("the source purge request to reach the API", () =>
				state.apiCalls.includes("POST /api/admin/scrape/raw-sources/purge")
			);
			assert.deepEqual(state.lastPayload, {
				kind: "github",
				processed: "true",
			});
		}
	);

	flow(
		"persists public discovery view and centered-layout settings",
		async () => {
			const page = await pageForRole("user");
			try {
				await page.goto(`${webUrl}/tools`, { waitUntil: "domcontentloaded" });
			} catch (error) {
				throw new Error(
					`Tools route failed. API calls: ${state.apiCalls.join(", ")}. Next output: ${nextOutput}. ${error instanceof Error ? error.message : String(error)}`
				);
			}
			await page.getByRole("heading", { name: "Tools" }).waitFor();
			await page
				.getByRole("link", { name: "Example tool Build faster" })
				.first()
				.waitFor();
			await page.waitForLoadState("networkidle", { timeout: 15_000 });

			const listButton = page.getByRole("button", { name: "List" });
			await listButton.click();
			const listState = {
				ariaPressed: await listButton.getAttribute("aria-pressed"),
				storedMode: await page.evaluate(() =>
					localStorage.getItem("discoveryViewMode")
				),
			};
			if (listState.ariaPressed !== "true" || listState.storedMode !== "list") {
				stderr.write(
					`[web-e2e] view selection state ${JSON.stringify(listState)}\n`
				);
			}
			await page.getByRole("button", { name: "List", pressed: true }).waitFor();
			await page
				.getByRole("button", { name: "Toggle centered layout" })
				.click();
			await page
				.getByRole("button", {
					name: "Toggle centered layout",
					pressed: true,
				})
				.waitFor();

			const storedPreferences = await page.evaluate(() => ({
				centered: localStorage.getItem("discoveryCentered"),
				viewMode: localStorage.getItem("discoveryViewMode"),
			}));
			assert.deepEqual(storedPreferences, {
				centered: "true",
				viewMode: "list",
			});

			await page.reload({ waitUntil: "domcontentloaded" });
			await page.getByRole("heading", { name: "Tools" }).waitFor();
			await page.waitForLoadState("networkidle", { timeout: 15_000 });
			await page.getByRole("button", { name: "List", pressed: true }).waitFor();
			await page
				.getByRole("button", {
					name: "Toggle centered layout",
					pressed: true,
				})
				.waitFor();
			await page
				.getByRole("link", { name: "Example tool Build faster" })
				.first()
				.waitFor();
		}
	);

	flow(
		"changes and persists Light, Dark, and System theme choices",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/tools`, { waitUntil: "domcontentloaded" });
			await page.getByRole("heading", { name: "Tools" }).waitFor();
			await page.getByRole("button", { exact: true, name: "E2E User" }).click();
			await page.getByText("Theme", { exact: true }).waitFor();

			await page.getByRole("button", { name: "Dark", exact: true }).click();
			await page.waitForFunction(
				() =>
					localStorage.getItem("theme") === "dark" &&
					document.documentElement.classList.contains("dark")
			);
			const darkBackground = await page
				.locator("body")
				.evaluate((element) => getComputedStyle(element).backgroundColor);

			await page.getByRole("button", { name: "Light", exact: true }).click();
			await page.waitForFunction(
				() =>
					localStorage.getItem("theme") === "light" &&
					document.documentElement.classList.contains("light")
			);
			const lightBackground = await page
				.locator("body")
				.evaluate((element) => getComputedStyle(element).backgroundColor);
			assert.notEqual(darkBackground, lightBackground);

			await page.getByRole("button", { name: "System", exact: true }).click();
			await page.waitForFunction(
				() =>
					localStorage.getItem("theme") === "system" &&
					document.documentElement.classList.contains(
						window.matchMedia("(prefers-color-scheme: dark)").matches
							? "dark"
							: "light"
					)
			);
			await page.reload({ waitUntil: "domcontentloaded" });
			await page.waitForFunction(
				() => localStorage.getItem("theme") === "system"
			);
			await page.getByRole("heading", { name: "Tools" }).waitFor();
		}
	);

	flow("opens global search and submits it with the keyboard", async () => {
		const page = await pageForRole(undefined);
		await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.getByRole("button", { exact: true, name: "Search" }).click();
		await page.getByRole("dialog").waitFor();
		const searchField = page.getByPlaceholder(
			"Search tools, skills, MCP servers, components..."
		);
		await searchField.waitFor();
		await searchField.fill("vector search");
		await searchField.press("Enter");
		await page.waitForURL(`${webUrl}/search?q=vector%20search`);
		await page
			.getByRole("link", { name: "Regression Search Tool" })
			.first()
			.waitFor();
		assert.equal(state.searchRequests[0], "vector search");

		await page.keyboard.press("Control+k");
		await page.getByRole("dialog").waitFor();
		await page.waitForFunction(() => {
			const input = document.querySelector(
				'input[placeholder="Search tools, skills, MCP servers, components..."]'
			);
			return document.activeElement === input;
		});
		await page.keyboard.press("Escape");
		await page.getByRole("dialog").waitFor({ state: "hidden" });
	});

	flow(
		"previews and submits a tool request from the footer dialog",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("button", { name: "Submit a tool", exact: true })
				.click();
			const dialog = page.getByRole("dialog");
			await dialog.getByRole("heading", { name: "Request a tool" }).waitFor();
			await page
				.getByLabel("URL")
				.fill("https://candidate.example.test/vector-atlas");
			await page.getByText("Vector Atlas", { exact: true }).waitFor();
			await page
				.getByLabel("Note")
				.fill("Add this for vector search projects.");
			await dialog.getByRole("button", { name: "Submit request" }).click();
			await waitForText(page, "Request submitted!");
			await dialog.waitFor({ state: "hidden" });
			assert.deepEqual(state.publicToolRequestPreviews, [
				{ url: "https://candidate.example.test/vector-atlas" },
			]);
			assert.deepEqual(state.publicToolRequests, [
				{
					ogDescription: "A focused tool for vector search workflows.",
					ogImage: "https://preview.example.test/tool.png",
					ogTitle: "Vector Atlas",
					note: "Add this for vector search projects.",
					url: "https://candidate.example.test/vector-atlas",
				},
			]);
		}
	);

	flow(
		"keeps failed tool requests open and allows a successful retry",
		async () => {
			const page = await pageForRole("user");
			state.publicToolRequestFailure = true;
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("button", { name: "Submit a tool", exact: true })
				.click();
			const dialog = page.getByRole("dialog");
			await page
				.getByLabel("URL")
				.fill("https://candidate.example.test/vector-atlas");
			await page.getByText("Vector Atlas", { exact: true }).waitFor();
			await page.getByLabel("Note").fill("Keep the failed request for retry.");
			await dialog.getByRole("button", { name: "Submit request" }).click();
			await waitForText(page, "Failed to submit. Please try again.");
			assert.equal(await dialog.isVisible(), true);
			assert.equal(
				await page.getByLabel("Note").inputValue(),
				"Keep the failed request for retry."
			);
			assert.equal(state.publicToolRequests.length, 0);

			state.publicToolRequestFailure = false;
			await dialog.getByRole("button", { name: "Submit request" }).click();
			await waitForText(page, "Request submitted!");
			await dialog.waitFor({ state: "hidden" });
			assert.equal(state.publicToolRequestSubmissions.length, 2);
			assert.equal(state.publicToolRequests.length, 1);
		}
	);

	flow(
		"creates library folders, filters saved entries, and deletes a folder",
		async () => {
			state.subscriptionTier = "pro";
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/library`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { level: 1, name: "Saved" }).waitFor();
			await page
				.getByRole("link", { name: "Example tool", exact: true })
				.waitFor();
			await page
				.getByRole("link", { name: "Example MCP", exact: true })
				.waitFor();

			const folderFilter = page.getByRole("button", {
				name: "Build tools 1",
			});
			await folderFilter.click();
			await page
				.getByRole("button", { name: "Build tools 1", pressed: true })
				.waitFor();
			await page
				.getByRole("link", { name: "Example tool", exact: true })
				.waitFor();
			await page
				.getByRole("link", { name: "Example MCP", exact: true })
				.waitFor({ state: "hidden" });

			await page.getByRole("button", { name: "New folder" }).click();
			await page.getByPlaceholder("Folder name").fill("Regression folder");
			await page.getByRole("button", { name: "Create folder" }).click();
			await page.getByRole("button", { name: "Regression folder 0" }).waitFor();
			await waitForMockState("the new library folder to persist", () =>
				state.collections.some(
					(collection) => collection.name === "Regression folder"
				)
			);

			await page
				.getByRole("button", { name: "Delete Regression folder" })
				.click();
			await page
				.getByRole("button", { name: "Regression folder 0" })
				.waitFor({ state: "hidden" });
			assert.equal(
				state.collections.some(
					(collection) => collection.name === "Regression folder"
				),
				false
			);
			assert.equal(
				state.apiCalls.includes("DELETE /api/library/collections/collection-2"),
				true
			);
		}
	);

	flow(
		"browses a component preview, saves it, and builds a cart prompt",
		async () => {
			state.saves = [];
			state.collections = [];
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/libraries`, {
				waitUntil: "domcontentloaded",
			});
			await page
				.getByRole("heading", { exact: true, name: "Components" })
				.waitFor();
			await page
				.getByRole("link", { name: COMPONENT_LIBRARY_LINK_NAME })
				.click();
			await page.waitForURL(`${webUrl}/libraries/${seedComponentLibrary.slug}`);
			await page
				.getByRole("heading", { name: seedComponentLibrary.name })
				.waitFor();

			const componentCard = page
				.getByRole("article")
				.filter({ hasText: seedComponent.name });
			const gallerySwitch = componentCard.getByRole("switch", {
				name: "Email notifications",
			});
			assert.equal(await gallerySwitch.isChecked(), true);
			await gallerySwitch.click();
			assert.equal(await gallerySwitch.isChecked(), false);
			await componentCard.getByRole("button", { name: "Add to cart" }).click();
			await page.getByRole("link", { name: "Stack, 1 item" }).waitFor();

			await componentCard
				.getByRole("link", { name: seedComponent.name, exact: true })
				.click();
			await page.waitForURL(
				`${webUrl}/libraries/${seedComponentLibrary.slug}/${seedComponent.componentSlug}`
			);
			await page.getByRole("heading", { name: seedComponent.name }).waitFor();
			await page
				.getByText(seedComponent.description, { exact: true })
				.waitFor();
			const detailSwitch = page.getByRole("switch", {
				name: "Email notifications",
			});
			assert.equal(await detailSwitch.isChecked(), true);
			await detailSwitch.click();
			assert.equal(await detailSwitch.isChecked(), false);
			assert.equal(
				await page
					.getByRole("link", { name: "Visit library" })
					.getAttribute("href"),
				"https://ui.example.test/components/notifications?ref=updatenight"
			);
			assert.equal(
				await page.getByRole("link", { name: "Source" }).getAttribute("href"),
				"https://github.com/example/ui-library/tree/main/notifications?ref=updatenight"
			);
			assert.equal(
				await page.getByRole("link", { name: "Docs" }).getAttribute("href"),
				"https://ui.example.test/docs/notifications?ref=updatenight"
			);

			await page.getByRole("button", { name: "Save to library" }).click();
			await page.getByText("Saved to library", { exact: true }).waitFor();
			await waitForMockState("the component save to persist", () =>
				state.saves.some((save) => save.entryId._id === seedComponent._id)
			);
			assert.equal(state.apiCalls.includes("POST /api/library/saves"), true);
			const savePopover = page.getByRole("dialog");
			await savePopover.waitFor({ state: "visible" });
			await savePopover.evaluate(async (popover) => {
				await Promise.all(
					popover
						.getAnimations({ subtree: true })
						.map((animation) => animation.finished.catch(() => undefined))
				);
			});
			await page.screenshot({
				path: "verification/component-detail-save-popover.png",
			});
			await page.getByRole("button", { name: "Remove from library" }).click();
			await waitForMockState(
				"the component unsave to persist",
				() => state.saves.length === 0
			);
			assert.equal(
				state.apiCalls.includes("DELETE /api/library/saves/save-1"),
				true
			);

			await page.getByRole("link", { name: "Stack, 1 item" }).click();
			await page.waitForURL(`${webUrl}/cart`);
			const cartItems = page.getByRole("region", { name: "Cart items" });
			const cartItem = cartItems
				.getByRole("article")
				.filter({ hasText: seedComponent.name });
			await cartItem
				.getByRole("link", { name: seedComponent.name, exact: true })
				.waitFor();
			await cartItem.getByText("Component", { exact: true }).waitFor();
			await cartItem.getByRole("button", { name: "Add instructions" }).click();
			const itemInstructions =
				"Keep the notification setting keyboard accessible.";
			await cartItem
				.getByLabel(`Instructions for ${seedComponent.name}`)
				.fill(itemInstructions);
			await page.getByRole("button", { name: "Preview prompt" }).click();
			const prompt = page.getByLabel("Generated cart prompt");
			assert.equal(
				(await prompt.inputValue()).includes(seedComponent.name),
				true
			);
			assert.equal(
				(await prompt.inputValue()).includes(itemInstructions),
				true
			);
		}
	);

	flow(
		"saves, shows, and removes a catalog entry from the library",
		async () => {
			state.saves = [];
			state.collections = [];
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/tools/example-tool`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Example tool" }).waitFor();
			await page.getByRole("button", { name: "Request update" }).click();
			const updateDialog = page.getByRole("dialog", {
				name: "Request an update",
			});
			await updateDialog
				.getByRole("button", { name: "Submit request" })
				.click();
			await updateDialog
				.getByText("Please select at least one reason.")
				.waitFor();
			await updateDialog
				.getByRole("checkbox", { name: "Wrong pricing" })
				.click();
			await updateDialog
				.locator("#update-comment")
				.fill("The current price has changed.");
			await updateDialog
				.getByRole("button", { name: "Submit request" })
				.click();
			await updateDialog.getByText(UPDATE_REQUEST_SUCCESS_TEXT).waitFor();
			assert.deepEqual(state.publicUpdateRequests[0], {
				comment: "The current price has changed.",
				entryKind: "tool",
				entrySlug: "example-tool",
				id: "public-update-1",
				reasons: ["wrong-pricing"],
			});
			await updateDialog.getByRole("button", { name: "Done" }).click();
			await updateDialog.waitFor({ state: "hidden" });

			await page.getByRole("button", { name: "Save to library" }).click();
			await page.getByText("Saved to library", { exact: true }).waitFor();
			await waitForMockState("the catalog save to persist", () =>
				state.saves.some((save) => save.entryId._id === "entry-1")
			);
			assert.equal(state.apiCalls.includes("POST /api/library/saves"), true);

			await page.goto(`${webUrl}/library`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("link", { name: "Example tool", exact: true })
				.waitFor();

			await page.goto(`${webUrl}/tools/example-tool`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("button", { name: "Saved. Manage folders" }).click();
			await page.getByRole("button", { name: "Remove from library" }).click();
			await waitForMockState(
				"the catalog unsave to persist",
				() => state.saves.length === 0
			);
			assert.equal(
				state.apiCalls.includes("DELETE /api/library/saves/save-1"),
				true
			);

			await page.goto(`${webUrl}/library`, { waitUntil: "domcontentloaded" });
			await page.getByText("Nothing saved yet", { exact: true }).waitFor();
		}
	);

	flow(
		"renders subscription usage and routes free users to pricing",
		async () => {
			state.subscriptionTier = "free";
			state.accountUsage = { ...seedAccountUsage };
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/account`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Account" }).waitFor();
			await page.getByText("free", { exact: true }).waitFor();
			await page
				.getByText("3 searches/day · 5 chats/day", { exact: true })
				.waitFor();
			await page.getByText("Heavy usage", { exact: true }).waitFor();
			await page.getByText(USAGE_RESET_DESCRIPTION).waitFor();
			assert.equal(
				state.apiCalls.includes("GET /api/billing/subscription"),
				true
			);
			assert.equal(state.apiCalls.includes("GET /api/billing/usage"), true);

			await page.getByRole("link", { name: "Upgrade", exact: true }).click();
			await page.waitForURL(`${webUrl}/pricing`);
			await page
				.getByRole("heading", { name: "Start free. Upgrade when it clicks." })
				.waitFor();

			state.subscriptionTier = "pro";
			await page.goto(`${webUrl}/account`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByText("pro", { exact: true }).waitFor();
			await page.getByRole("link", { name: "Upgrade", exact: true }).waitFor({
				state: "hidden",
			});
			await page.getByText("Heavy usage", { exact: true }).waitFor();
		}
	);

	flow("updates account profile details and manages the avatar", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/account`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.getByRole("heading", { name: "Account" }).waitFor();
		await page.getByRole("button", { name: "Edit", exact: true }).click();
		await page.locator("#account-name").fill("Regression Builder");
		await page.locator("#account-username").fill("Regression_Handle");
		await page.getByRole("button", { name: "Save", exact: true }).click();
		await page.getByText("Regression Builder", { exact: true }).waitFor();
		await page.getByText("@regression_handle", { exact: true }).waitFor();
		await waitForMockState(
			"account name and username updates to persist",
			() =>
				state.profile.name === "Regression Builder" &&
				state.profile.username === "regression_handle"
		);

		const [fileChooser] = await Promise.all([
			page.waitForEvent("filechooser"),
			page.getByRole("button", { name: "Change" }).click(),
		]);
		await fileChooser.setFiles({
			buffer: Buffer.from("e2e avatar image"),
			mimeType: "image/png",
			name: "avatar.png",
		});
		await waitForMockState("the avatar upload to persist", () =>
			Boolean(state.profile.image)
		);
		await page
			.locator('img[alt="Regression Builder"]')
			.waitFor({ state: "visible" });
		assert.equal(
			await page.locator('img[alt="Regression Builder"]').getAttribute("src"),
			state.profile.image
		);

		await page.getByRole("button", { name: "Remove" }).click();
		await waitForMockState(
			"the avatar removal to persist",
			() => state.profile.image === null
		);
		assert.equal(state.apiCalls.includes("DELETE /api/profile/avatar"), true);
		await page.waitForFunction(() =>
			document
				.querySelector('img[alt="Regression Builder"]')
				?.getAttribute("src")
				?.startsWith("https://api.dicebear.com/")
		);
		assert.equal(
			await page
				.locator('img[alt="Regression Builder"]')
				.getAttribute("src")
				.then((src) => src?.startsWith("https://api.dicebear.com/")),
			true
		);
	});

	flow(
		"creates an account, handles invalid credentials, and signs in safely",
		async () => {
			const signup = await pageForRole(undefined);
			await signup.goto(`${webUrl}/signup?redirect=%2Flibrary`, {
				waitUntil: "domcontentloaded",
			});
			await signup.waitForLoadState("networkidle");
			await signup.getByRole("heading", { name: "Create Account" }).waitFor();
			await signup.getByPlaceholder("Full name").fill("E2E Builder");
			await signup.getByPlaceholder("yourhandle").fill("Regression_Handle");
			await signup.getByPlaceholder("Email").fill("new-builder@example.test");
			await signup.getByPlaceholder("Password").fill("signup-password-123");
			await signup.getByRole("button", { name: "Create Account" }).click();
			await signup.waitForURL(`${webUrl}/library`);
			await signup.getByRole("heading", { level: 1, name: "Saved" }).waitFor();
			await signup
				.getByRole("link", { name: "Example tool", exact: true })
				.waitFor();
			assert.deepEqual(state.authUser, {
				email: "new-builder@example.test",
				id: "created-account",
				name: "E2E Builder",
				username: "regression_handle",
			});
			assert.equal(state.authCalls[0]?.path, "/api/auth/sign-up/email");

			const login = await pageForRole(undefined);
			await login.goto(`${webUrl}/login?redirect=%2Faccount`, {
				waitUntil: "domcontentloaded",
			});
			await login.waitForLoadState("networkidle");
			await login.getByRole("heading", { name: "Welcome Back" }).waitFor();
			await login.getByPlaceholder("Email").fill("returning@example.test");
			await login.getByPlaceholder("Password").fill("wrong-password-123");
			await login
				.getByRole("main")
				.getByRole("button", { name: "Sign In", exact: true })
				.click();
			await login
				.getByText("Invalid email or password", { exact: true })
				.first()
				.waitFor();
			assert.equal(state.authCalls[1]?.path, "/api/auth/sign-in/email");

			await login.getByPlaceholder("Password").fill("valid-password-123");
			await login
				.getByRole("main")
				.getByRole("button", { name: "Sign In", exact: true })
				.click();
			await login.waitForURL(`${webUrl}/account`);
			await login.getByRole("heading", { name: "Account" }).waitFor();
			assert.equal(state.authCalls.length, 3);
			assert.equal(state.authCalls[2]?.email, "returning@example.test");
			assert.equal(state.authUser?.name, "Returning Builder");
		}
	);

	flow("handles GitHub OAuth errors from sign-in and sign-up", async () => {
		const page = await pageForRole(undefined);
		const socialRequests = [];
		await page.route("**/api/auth/sign-in/social", async (route) => {
			const request = route.request();
			const origin = (await request.headerValue("origin")) ?? "null";
			if (request.method() === "OPTIONS") {
				await route.fulfill({
					headers: {
						"Access-Control-Allow-Credentials": "true",
						"Access-Control-Allow-Headers": "content-type",
						"Access-Control-Allow-Methods": "POST, OPTIONS",
						"Access-Control-Allow-Origin": origin,
						Vary: "Origin",
					},
					status: 204,
				});
				return;
			}
			socialRequests.push(request.postDataJSON());
			await route.fulfill({
				body: JSON.stringify({
					code: "SOCIAL_PROVIDER_NOT_CONFIGURED",
					message: "GitHub OAuth is unavailable in this environment.",
				}),
				contentType: "application/json",
				headers: {
					"Access-Control-Allow-Credentials": "true",
					"Access-Control-Allow-Origin": origin,
					Vary: "Origin",
				},
				status: 400,
			});
		});

		await page.goto(`${webUrl}/login?redirect=%2Fportfolio`, {
			waitUntil: "domcontentloaded",
		});
		const loginButton = page.getByTestId("github-oauth-button");
		await loginButton.waitFor();
		await loginButton.dblclick();
		const loginError = page.getByText(
			"GitHub OAuth is unavailable in this environment.",
			{ exact: true }
		);
		await loginError.first().waitFor();
		assert.equal(socialRequests.length, 1);
		assert.equal(socialRequests[0]?.provider, "github");
		assert.equal(socialRequests[0]?.callbackURL, `${webUrl}/portfolio`);
		assert.equal(
			socialRequests[0]?.errorCallbackURL,
			`${webUrl}/login?redirect=%2Fportfolio`
		);
		await loginButton
			.getByText("Continue with GitHub", { exact: true })
			.waitFor();
		assert.equal(await loginButton.isDisabled(), false);

		await page.goto(`${webUrl}/signup?redirect=%2Fportfolio`, {
			waitUntil: "domcontentloaded",
		});
		const signupButton = page.getByTestId("github-oauth-button");
		await signupButton.waitFor();
		await signupButton.dblclick();
		const signupError = page.getByText(
			"GitHub OAuth is unavailable in this environment.",
			{ exact: true }
		);
		await signupError.first().waitFor();
		assert.equal(socialRequests.length, 2);
		assert.equal(socialRequests[1]?.provider, "github");
		assert.equal(socialRequests[1]?.callbackURL, `${webUrl}/portfolio`);
		assert.equal(
			socialRequests[1]?.errorCallbackURL,
			`${webUrl}/signup?redirect=%2Fportfolio`
		);
		await signupButton
			.getByText("Continue with GitHub", { exact: true })
			.waitFor();
		assert.equal(await signupButton.isDisabled(), false);
	});

	flow(
		"verifies device codes and completes approve or deny actions",
		async () => {
			const page = await pageForRole("user");
			const deviceCalls = [];
			await page.route("**/api/auth/device**", async (route) => {
				const request = route.request();
				if (request.method() === "OPTIONS") {
					await route.fulfill({
						headers: {
							"Access-Control-Allow-Credentials": "true",
							"Access-Control-Allow-Headers": "content-type",
							"Access-Control-Allow-Methods": "GET,POST,OPTIONS",
							"Access-Control-Allow-Origin": webUrl,
						},
						status: 204,
					});
					return;
				}
				const requestUrl = new URL(request.url());
				const body = request.postDataJSON();
				deviceCalls.push({
					body,
					method: request.method(),
					pathname: requestUrl.pathname,
					userCode: requestUrl.searchParams.get("user_code"),
				});
				const isInvalidCode =
					requestUrl.searchParams.get("user_code") === "BADCODE";
				await route.fulfill({
					body: JSON.stringify(
						isInvalidCode
							? {
									code: "INVALID_USER_CODE",
									message: "Invalid or expired code",
								}
							: { ok: true }
					),
					headers: {
						"Access-Control-Allow-Credentials": "true",
						"Access-Control-Allow-Origin": webUrl,
						"Content-Type": "application/json",
					},
					status: isInvalidCode ? 400 : 200,
				});
			});

			await page.goto(`${webUrl}/device`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: "Device Authorization" })
				.waitFor();
			const codeInput = page.getByPlaceholder("ABCD-1234");
			await codeInput.fill("bad-code");
			await page.getByRole("button", { name: "Continue" }).click();
			await page.getByText("Invalid or expired code").waitFor();
			assert.equal(deviceCalls[0]?.userCode, "BADCODE");

			await codeInput.fill("abcd-1234");
			await page.getByRole("button", { name: "Continue" }).click();
			await page.waitForURL(`${webUrl}/device/approve?user_code=ABCD1234`);
			await page.getByRole("heading", { name: "Authorize Device" }).waitFor();
			assert.equal(deviceCalls[1]?.userCode, "ABCD1234");

			await page.getByRole("button", { name: "Deny" }).click();
			await page.waitForURL(`${webUrl}/`);
			assert.equal(deviceCalls[2]?.pathname.endsWith("/deny"), true);
			assert.equal(deviceCalls[2]?.body?.userCode, "ABCD1234");

			await page.goto(`${webUrl}/device/approve?user_code=ABCD1234`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Authorize Device" }).waitFor();
			await page.getByRole("button", { name: "Approve" }).click();
			await page.waitForURL(`${webUrl}/`);
			assert.equal(deviceCalls[3]?.pathname.endsWith("/approve"), true);
			assert.equal(deviceCalls[3]?.body?.userCode, "ABCD1234");
		}
	);

	flow(
		"sends an AI chat message, records completion, and clears local activity",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("navigation", { name: "Catalog" })
				.getByRole("link", { name: "AI chat" })
				.click();
			await page.waitForURL(`${webUrl}/ai`);
			await page.getByRole("heading", { name: "AI chat" }).waitFor();
			const composer = page.getByPlaceholder("Send a message...");
			await composer.fill("Find a tool with vector search");
			await composer.press("Enter");
			await waitForMockState(
				"the AI chat request to reach the server",
				() => state.aiRequests.length === 1
			);
			await page
				.getByText("The Vector Atlas recommendation is available.", {
					exact: true,
				})
				.waitFor();
			const submittedMessages = state.aiRequests[0]?.messages;
			assert.equal(
				submittedMessages?.at(-1)?.parts?.[0]?.text,
				"Find a tool with vector search"
			);

			const activityKey = "updatenight:agent-activity:v1:updatenight-ai";
			const activity = await page.evaluate((key) => {
				const raw = localStorage.getItem(key);
				return raw ? JSON.parse(raw) : [];
			}, activityKey);
			assert.equal(activity[0]?.title, "Find a tool with vector search");
			assert.equal(activity[0]?.outcome.kind, "completed");

			await page.getByRole("tab", { name: "Data" }).click();
			await page.getByRole("button", { name: "Clear agent activity" }).click();
			await page.getByRole("tab", { name: "Activity" }).click();
			await page.getByText("No activity yet", { exact: true }).waitFor();
			assert.equal(
				await page.evaluate((key) => localStorage.getItem(key), activityKey),
				"[]"
			);
		}
	);

	flow(
		"returns event guests after sign-in and persists join and leave actions",
		async () => {
			const page = await pageForRole(undefined);
			const eventUrl = `${webUrl}/events/${seedCommunityEvent.id}`;
			await page.goto(eventUrl, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: seedCommunityEvent.title })
				.waitFor();
			const signInLink = page.getByRole("link", {
				name: "Sign in to join",
			});
			assert.equal(
				await signInLink.getAttribute("href"),
				`/login?redirect=%2Fevents%2F${seedCommunityEvent.id}`
			);
			await signInLink.click();
			await page.getByRole("heading", { name: "Welcome Back" }).waitFor();
			await page.getByPlaceholder("Email").fill("returning@example.test");
			await page.getByPlaceholder("Password").fill("valid-password-123");
			await page
				.getByRole("main")
				.getByRole("button", { name: "Sign In", exact: true })
				.click();
			await page.waitForURL(eventUrl);
			await page.getByRole("button", { name: "Join this event" }).waitFor();

			await page.getByRole("button", { name: "Join this event" }).click();
			await waitForMockState(
				"the event registration to persist",
				() => state.communityEvents[0]?.joined === true
			);
			await page.getByRole("button", { name: "You're going" }).waitFor();
			await page.getByText("5 builders joined", { exact: true }).waitFor();
			assert.equal(
				state.apiCalls.includes(
					`POST /api/community/events/${seedCommunityEvent.id}/join`
				),
				true
			);

			await page.getByRole("button", { name: "You're going" }).click();
			await waitForMockState(
				"the event cancellation to persist",
				() => state.communityEvents[0]?.joined === false
			);
			await page.getByRole("button", { name: "Join this event" }).waitFor();
			await page.getByText("4 builders joined", { exact: true }).waitFor();
			assert.equal(
				state.apiCalls.includes(
					`POST /api/community/events/${seedCommunityEvent.id}/leave`
				),
				true
			);

			await page.goto(`${webUrl}/events`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("link", { name: "Hackathons" }).click();
			await page.waitForURL((currentUrl) => {
				const parsedUrl = new URL(currentUrl.href);
				return (
					parsedUrl.pathname === "/events" &&
					parsedUrl.searchParams.get("type") === "hackathon"
				);
			});
			await page
				.getByRole("link", { name: seedCommunityEvent.title })
				.waitFor();
			await page.getByLabel("Search challenges and events").fill("Regression");
			await page
				.locator('form[action="/events"]')
				.getByRole("button", { name: "Search", exact: true })
				.click();
			await page.waitForURL((currentUrl) => {
				const parsedUrl = new URL(currentUrl.href);
				return (
					parsedUrl.pathname === "/events" &&
					parsedUrl.searchParams.get("q") === "Regression" &&
					parsedUrl.searchParams.get("type") === "hackathon"
				);
			});
			await page
				.getByRole("link", { name: seedCommunityEvent.title })
				.waitFor();
			assert.equal(
				state.apiCalls.some(
					(call) =>
						call.includes("/api/community/events?window=upcoming") &&
						call.includes("type=hackathon") &&
						call.includes("q=Regression")
				),
				true
			);
		}
	);

	flow(
		"loads the public news archive and preserves the source referral link",
		async () => {
			const page = await pageForRole(undefined);
			await page.goto(`${webUrl}/news`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { exact: true, name: "News" }).waitFor();
			await page
				.getByText("Public E2E news headline", { exact: true })
				.waitFor();
			await page
				.getByText("A verified public update from the archive fixture.", {
					exact: true,
				})
				.waitFor();
			const sourceLink = page.getByRole("link", {
				name: "Public E2E news headline",
			});
			assert.equal(
				await sourceLink.getAttribute("href"),
				"https://example.test/story?ref=updatenight"
			);
			const sourceRel = await sourceLink.getAttribute("rel");
			assert.equal(sourceRel?.includes("noopener"), true);
			assert.equal(
				state.apiCalls.includes("GET /api/news?limit=200&days=365"),
				true
			);
		}
	);

	flow(
		"opens skill and MCP detail pages and returns to each catalog",
		async () => {
			const page = await pageForRole("user");
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("navigation", { name: "Main navigation" })
				.getByRole("link", { name: "Skills", exact: true })
				.click();
			await page.waitForURL(`${webUrl}/skills`);
			await page
				.getByRole("heading", { exact: true, name: "Skills" })
				.waitFor();
			await page.goto(`${webUrl}/skills/example-skill`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Example skill" }).waitFor();
			await page.getByRole("heading", { name: "Install" }).waitFor();
			assert.equal(
				await page
					.getByRole("link", { name: "Visit site" })
					.getAttribute("href"),
				"https://example.test/?ref=updatenight"
			);
			await page.getByRole("button", { name: "Back" }).click();
			await page.waitForURL(`${webUrl}/skills`);
			await page
				.getByRole("heading", { exact: true, name: "Skills" })
				.waitFor();

			await page
				.getByRole("navigation", { name: "Main navigation" })
				.getByRole("link", { name: "MCP servers", exact: true })
				.click();
			await page.waitForURL(`${webUrl}/mcp`);
			await page
				.getByRole("heading", { exact: true, name: "MCP servers" })
				.waitFor();
			await page.goto(`${webUrl}/mcp/example-mcp`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Example MCP" }).waitFor();
			await page
				.getByText("npx mcp install example-mcp", { exact: true })
				.waitFor();
			await page.getByRole("button", { name: "Back" }).click();
			await page.waitForURL(`${webUrl}/mcp`);
			await page
				.getByRole("heading", { exact: true, name: "MCP servers" })
				.waitFor();
		}
	);

	flow(
		"subscribes to the directory digest and shows a retryable server error",
		async () => {
			const page = await pageForRole(undefined);
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("banner")
				.getByRole("link", { name: "Update Night home" })
				.click();
			await page.waitForURL(`${webUrl}/directory`);
			await page
				.getByRole("heading", {
					name: "Tools, skills, MCP servers and components",
				})
				.waitFor();
			const email = page.getByPlaceholder("your@email.com");
			await email.fill("subscriber@example.test");
			await page.getByRole("button", { name: "Subscribe" }).click();
			await waitForMockState(
				"the newsletter address to persist",
				() => state.waitlistSignups.length === 1
			);
			await page
				.getByRole("status")
				.getByText("You're on the list. We'll send the weekly digest.")
				.waitFor();
			assert.deepEqual(state.waitlistSignups[0], {
				email: "subscriber@example.test",
				source: "directory",
			});

			state.waitlistFailure = true;
			await email.fill("retry@example.test");
			await page.getByRole("button", { name: "Subscribe" }).click();
			await page
				.getByRole("alert")
				.getByText("Could not subscribe right now. Please try again.")
				.waitFor();
			assert.equal(state.waitlistSignups.length, 1);
		}
	);

	flow(
		"searches results, builds a cart prompt, and persists cart changes",
		async () => {
			const page = await pageForRole("user");
			await page
				.context()
				.grantPermissions(["clipboard-read", "clipboard-write"], {
					origin: webUrl,
				});
			await page.goto(`${webUrl}/search?q=First%20query`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("link", { name: "Regression Search Tool" })
				.first()
				.waitFor();
			assert.equal(state.searchRequests[0], "First query");

			const search = page.getByPlaceholder(
				"Search tools, skills, MCP servers, components..."
			);
			await search.fill("Second query");
			await search
				.locator("xpath=..")
				.getByRole("button", { name: "Search", exact: true })
				.click();
			await page.waitForURL(
				(url) =>
					url.pathname === "/search" &&
					url.searchParams.get("q") === "Second query"
			);
			await page
				.getByRole("link", { name: "Second Search Result" })
				.first()
				.waitFor();
			assert.equal(state.searchRequests[1], "Second query");

			await page.getByRole("button", { name: "Add to cart" }).click();
			await page.getByRole("link", { name: "Stack, 1 item" }).click();
			await page.getByRole("heading", { exact: true, name: "Stack" }).waitFor();
			await page
				.getByRole("link", { name: "Second Search Result" })
				.first()
				.waitFor();

			await page.getByRole("button", { name: "Add instructions" }).click();
			await page
				.getByLabel("Instructions for Second Search Result")
				.fill("Keep the integration small.");
			await page.getByLabel("Add instructions for the whole cart").check();
			await page
				.getByRole("textbox", { name: "Instructions for the whole cart" })
				.fill("Use the existing design system.");
			await page.getByRole("button", { name: "Deselect all" }).click();
			assert.equal(
				await page.getByRole("button", { name: "Copy prompt" }).isDisabled(),
				true
			);
			await page.getByRole("button", { name: "Select all" }).click();

			await page.getByRole("button", { name: "Copy prompt" }).click();
			await page.getByRole("button", { name: "Copied" }).waitFor();
			const copiedPrompt = await page.evaluate(() =>
				navigator.clipboard.readText()
			);
			assert.equal(copiedPrompt.includes("Second Search Result"), true);
			assert.equal(copiedPrompt.includes("Keep the integration small"), true);
			assert.equal(
				copiedPrompt.includes("Use the existing design system"),
				true
			);

			const savedCart = await page.evaluate(() =>
				JSON.parse(
					localStorage.getItem("updatenight:catalog-cart:v1") ?? "null"
				)
			);
			assert.equal(savedCart.items[0]?.selected, true);
			assert.equal(
				savedCart.items[0]?.instructions,
				"Keep the integration small."
			);
			assert.equal(savedCart.projectInstructionsEnabled, true);
			assert.equal(
				savedCart.projectInstructions,
				"Use the existing design system."
			);

			await page.getByRole("button", { name: "Remove from stack" }).click();
			await page.getByText("Your stack is empty").waitFor();
			await page.reload({ waitUntil: "domcontentloaded" });
			await page.getByText("Your stack is empty").waitFor();
		}
	);

	flow(
		"switches billing periods and starts the selected checkout",
		async () => {
			const page = await pageForRole("user");
			await page.route("https://checkout.example.test/**", (route) =>
				route.fulfill({
					body: "<title>Checkout fixture</title>",
					contentType: "text/html",
					status: 200,
				})
			);
			await page.goto(`${webUrl}/pricing`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: "Start free. Upgrade when it clicks." })
				.waitFor();
			const proCard = page
				.getByText("Pro", { exact: true })
				.locator("xpath=../..");

			await page.getByRole("button", { name: "Monthly" }).click();
			await page
				.getByRole("button", { name: "Monthly", pressed: true })
				.waitFor();
			await proCard.getByText("/mo", { exact: true }).waitFor();

			await page.getByRole("button", { name: "Yearly" }).click();
			await page
				.getByRole("button", { name: "Yearly", pressed: true })
				.waitFor();
			await proCard.getByText("/yr", { exact: true }).waitFor();

			await page.getByRole("button", { name: "Monthly" }).click();
			await proCard.getByRole("button", { name: "Upgrade" }).click();
			await page.waitForURL("https://checkout.example.test/session-1");
			assert.deepEqual(state.billingCheckouts, [
				{ period: "monthly", tier: "pro" },
			]);
		}
	);

	flow(
		"submits sponsorship onboarding and enforces the ad-copy limit",
		async () => {
			const page = await pageForRole(undefined);
			await page.goto(`${webUrl}/sponsorships/onboard`, {
				waitUntil: "domcontentloaded",
			});
			await page.getByText("Invalid link").waitFor();

			await page.goto(`${webUrl}/sponsorships/onboard?token=invalid-token`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Sponsorship setup" }).waitFor();
			await page.getByPlaceholder("Acme Inc.").fill("E2E Sponsor");
			await page
				.getByRole("textbox", { name: "Website URL *", exact: true })
				.fill("https://sponsor.example.test");
			await page.getByRole("button", { name: "Submit" }).click();
			await waitForMockState("the invalid onboarding token request", () =>
				state.apiCalls.includes("POST /api/sponsorships/onboard")
			);
			await page
				.getByRole("alert")
				.getByText("Onboarding token is invalid.", { exact: true })
				.waitFor();
			assert.equal(state.sponsorshipOnboardings.length, 0);

			await page.goto(
				`${webUrl}/sponsorships/onboard?token=valid-onboarding-token`,
				{ waitUntil: "domcontentloaded" }
			);
			await page.waitForLoadState("networkidle");
			await page.getByPlaceholder("Acme Inc.").fill("E2E Sponsor");
			await page
				.getByRole("textbox", { name: "Website URL *", exact: true })
				.fill("https://sponsor.example.test");
			await page
				.getByPlaceholder("https://acme.com/logo.png")
				.fill("https://sponsor.example.test/logo.png");
			await page.getByPlaceholder("Try Free").fill("Try the demo");
			await page
				.getByPlaceholder("https://acme.com/try")
				.fill("https://sponsor.example.test/demo");
			const adCopy = page.getByPlaceholder(
				"For newsletter sponsors: provide your ad copy (max 150 chars)"
			);
			await adCopy.fill("S".repeat(160));
			assert.equal((await adCopy.inputValue()).length, 150);
			await page.getByText("150/150 characters", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Submit" }).click();
			await waitForMockState(
				"the sponsorship onboarding data to persist",
				() => state.sponsorshipOnboardings.length === 1
			);
			await waitForText(page, "You're set!");
			assert.deepEqual(state.sponsorshipOnboardings[0], {
				adCopy: "S".repeat(150),
				companyName: "E2E Sponsor",
				ctaText: "Try the demo",
				ctaUrl: "https://sponsor.example.test/demo",
				logoUrl: "https://sponsor.example.test/logo.png",
				token: "valid-onboarding-token",
				websiteUrl: "https://sponsor.example.test",
			});
			assert.equal(
				state.apiCalls.includes("POST /api/sponsorships/onboard"),
				true
			);
		}
	);

	flow("redirects legacy brand URLs to the publisher pages", async () => {
		const page = await pageForRole(undefined);
		await page.goto(`${webUrl}/brands`, { waitUntil: "domcontentloaded" });
		await page.waitForURL(`${webUrl}/publishers`);
		await page.getByRole("heading", { name: "Publishers" }).waitFor();

		await page.goto(`${webUrl}/brands/example-publisher`, {
			waitUntil: "domcontentloaded",
		});
		await page.waitForURL(`${webUrl}/publishers/example-publisher`);
		await page.getByRole("heading", { name: "Example Publisher" }).waitFor();
	});

	flow("loads the profile page and opens account editing", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/profile`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.getByRole("heading", { name: "E2E User" }).waitFor();
		await page
			.getByRole("link", { exact: true, name: "Example tool" })
			.waitFor();
		await page.getByRole("link", { name: "Edit profile" }).click();
		await page.waitForURL(`${webUrl}/account`);
		await page.getByRole("heading", { name: "Account", exact: true }).waitFor();
	});

	flow("signs out from the account menu and clears the session", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/tools`, { waitUntil: "domcontentloaded" });
		await page.getByRole("heading", { name: "Tools" }).waitFor();
		await page.getByRole("button", { exact: true, name: "E2E User" }).click();
		await page.getByRole("menuitem", { name: "Sign out" }).click();
		await page.waitForURL(`${webUrl}/`);
		await page.getByRole("link", { name: "Sign in", exact: true }).waitFor();
		assert.deepEqual(state.authCalls, [{ path: "/api/auth/sign-out" }]);
		const cookies = await page.context().cookies(webUrl);
		assert.equal(
			cookies.some((cookie) => cookie.name === "e2e-role"),
			false
		);
		await page.goto(`${webUrl}/account`, { waitUntil: "domcontentloaded" });
		await page.waitForURL(`${webUrl}/login`);
		await page.getByRole("heading", { name: "Welcome Back" }).waitFor();
	});

	flow(
		"opens the MCP server and skill resources from the account menu",
		async () => {
			const page = await pageForRole("user");
			await page.context().route("https://github.com/**", (route) =>
				route.fulfill({
					body: "<title>GitHub resource fixture</title>",
					contentType: "text/html",
					status: 200,
				})
			);
			await page.goto(`${webUrl}/tools`, { waitUntil: "domcontentloaded" });
			const accountMenu = page.getByRole("button", {
				exact: true,
				name: "E2E User",
			});

			await accountMenu.click();
			const mcpPagePromise = page.waitForEvent("popup");
			await page.getByRole("menuitem", { name: "MCP Server" }).click();
			const mcpPage = await mcpPagePromise;
			await mcpPage.waitForURL("https://github.com/amajorai/updatenight-mcp");
			assert.equal(
				mcpPage.url(),
				"https://github.com/amajorai/updatenight-mcp"
			);
			await mcpPage.close();

			await accountMenu.click();
			const skillPagePromise = page.waitForEvent("popup");
			await page.getByRole("menuitem", { name: "Skill", exact: true }).click();
			const skillPage = await skillPagePromise;
			await skillPage.waitForURL(
				"https://github.com/amajorai/updatenight-skill"
			);
			assert.equal(
				skillPage.url(),
				"https://github.com/amajorai/updatenight-skill"
			);
			await skillPage.close();
		}
	);

	flow("mobile navigation opens every primary route", async () => {
		const page = await pageForRole(undefined);
		await page.setViewportSize({ height: 844, width: 390 });
		await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.addStyleTag({
			content: "nextjs-portal { display: none !important; }",
		});
		const navigation = page.getByRole("navigation", {
			name: "Mobile navigation",
		});
		await navigation.getByRole("link", { name: "Home" }).waitFor();
		await navigation.getByRole("link", { name: "Sign in" }).waitFor();

		await navigation.getByRole("button", { name: "Browse" }).click();
		const browse = page.getByRole("dialog", { name: "Browse" });
		await browse.getByRole("link", { name: BROWSE_TOOLS_LINK }).click();
		await page.waitForURL(`${webUrl}/tools`);
		await page.getByRole("heading", { name: "Tools" }).waitFor();
		await page.screenshot({
			fullPage: true,
			path: resolve(repositoryRoot, "verification/mobile-bottom-nav-proof.png"),
		});

		await navigation.getByRole("button", { name: "Browse" }).click();
		await page
			.getByRole("dialog", { name: "Browse" })
			.getByRole("link", { name: BROWSE_PUBLISHERS_LINK })
			.click();
		await page.waitForURL(`${webUrl}/publishers`);

		await navigation.getByRole("link", { name: "News" }).click();
		await page.waitForURL(`${webUrl}/news`);

		await navigation.getByRole("button", { name: "Search" }).click();
		await page
			.getByPlaceholder("Search tools, skills, MCP servers, components...")
			.waitFor();
		await page.keyboard.press("Escape");

		await navigation.getByRole("link", { name: "Home" }).click();
		await page.waitForURL(`${webUrl}/directory`);
		await navigation.getByRole("link", { name: "Sign in" }).click();
		await page.waitForURL(`${webUrl}/login`);
		await page.getByRole("heading", { name: "Welcome Back" }).waitFor();
	});

	flow("loads the personalized dashboard and its catalog action", async () => {
		const page = await pageForRole("user");
		await page.goto(`${webUrl}/dashboard`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		await page.locator("main").getByText("E2E User", { exact: true }).waitFor();
		await page.getByText("Free plan", { exact: true }).waitFor();
		await page
			.getByText("Your feed will personalize as you explore", { exact: true })
			.waitFor();
		const catalogLink = page.getByRole("link", {
			name: "Browse the catalog",
		});
		assert.equal(await catalogLink.getAttribute("href"), "/tools");
		await catalogLink.click();
		await page.waitForURL(`${webUrl}/tools`);
		await page.getByRole("heading", { name: "Tools", exact: true }).waitFor();
	});

	flow("shows pending and active purchase confirmation states", async () => {
		const guestPage = await pageForRole(undefined);
		await guestPage.goto(`${webUrl}/success`, {
			waitUntil: "domcontentloaded",
		});
		await guestPage
			.getByRole("heading", { name: "Payment received." })
			.waitFor();
		await guestPage.getByText("Pending activation", { exact: true }).waitFor();
		await guestPage.getByRole("link", { name: "Go" }).first().waitFor();

		state.subscriptionTier = "lifetime";
		const memberPage = await pageForRole("user");
		await memberPage.goto(`${webUrl}/success`, {
			waitUntil: "domcontentloaded",
		});
		await memberPage.getByRole("heading", { name: "You're in." }).waitFor();
		await memberPage.getByText("Lifetime", { exact: true }).waitFor();
		await memberPage
			.getByText("Founding Member", { exact: true })
			.first()
			.waitFor();
		await memberPage
			.getByText(
				"Your lifetime access is active. Welcome to the founding cohort.",
				{
					exact: true,
				}
			)
			.waitFor();
	});

	flow(
		"checks sponsor slot availability and starts the selected checkout",
		async () => {
			const page = await pageForRole("user");
			await page.route("https://checkout.example.test/**", (route) =>
				route.fulfill({
					body: "<title>Sponsorship checkout fixture</title>",
					contentType: "text/html",
					status: 200,
				})
			);
			await page.goto(`${webUrl}/advertise`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page
				.getByRole("heading", { name: "Reach 10,000+ AI developers" })
				.waitFor();
			assert.equal(
				await page.getByText("1 slot available", { exact: true }).count(),
				2
			);
			await page.getByRole("button", { name: "Sold out" }).waitFor();
			assert.equal(
				await page.getByRole("button", { name: "Sold out" }).isDisabled(),
				true
			);
			await page.getByText("Unlimited slots", { exact: true }).waitFor();
			await page.getByRole("button", { name: "Get started" }).nth(1).click();
			await page.waitForURL(
				"https://checkout.example.test/sponsorship-newsletter"
			);
			assert.deepEqual(state.sponsorshipCheckouts, [{ slot: "newsletter" }]);
		}
	);

	flow("shows a retryable error when an ad tier sells out", async () => {
		const page = await pageForRole("user");
		state.sponsorshipCheckoutFailure = true;
		await page.goto(`${webUrl}/advertise`, { waitUntil: "domcontentloaded" });
		await page.waitForLoadState("networkidle");
		const checkoutButton = page
			.getByRole("button", { name: "Get started" })
			.first();
		await checkoutButton.click();
		await waitForMockState(
			"the ad-tier checkout request to reach the API fixture",
			() => state.sponsorshipCheckouts.length === 1
		);
		await waitForText(page, "No slots available for this tier");
		await page.getByRole("button", { name: "Get started" }).first().waitFor();
		assert.deepEqual(state.sponsorshipCheckouts, [{ slot: "starter" }]);
	});

	flow(
		"validates sign-up input and shows duplicate account errors",
		async () => {
			const page = await pageForRole(undefined);
			await page.goto(`${webUrl}/signup`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByRole("heading", { name: "Create Account" }).waitFor();
			await page.getByPlaceholder("Full name").fill("A");
			await page.getByPlaceholder("yourhandle").fill("bad-handle");
			await page.getByPlaceholder("Email").fill("valid@example.test");
			await page.getByPlaceholder("Password").fill("short");
			const submitButton = page.getByRole("button", { name: "Create Account" });
			assert.equal(await submitButton.isDisabled(), false);
			await submitButton.click();
			await waitForText(page, "Name must be at least 2 characters");
			await page
				.getByText("Only lowercase letters, numbers, and underscores")
				.waitFor();
			await page.getByText("Password must be at least 8 characters").waitFor();
			assert.equal(state.authCalls.length, 0);

			const emailField = page.getByPlaceholder("Email");
			await emailField.fill("not-an-email");
			assert.equal(
				await emailField.evaluate((input) => input.validity.typeMismatch),
				true
			);
			await submitButton.click();
			assert.equal(state.authCalls.length, 0);

			await page.getByPlaceholder("Full name").fill("Taken Account");
			await page.getByPlaceholder("yourhandle").fill("taken_account");
			await emailField.fill("taken@example.test");
			await page.getByPlaceholder("Password").fill("valid-password-123");
			await page.getByRole("button", { name: "Create Account" }).click();
			const duplicateAccountNotice = page
				.locator("[data-sonner-toast]")
				.filter({ hasText: "Email is already registered" });
			await duplicateAccountNotice.waitFor();
			assert.equal(await duplicateAccountNotice.count(), 1);
			assert.deepEqual(state.authCalls, [
				{ email: "taken@example.test", path: "/api/auth/sign-up/email" },
			]);
		}
	);

	if (onlyFlows.length > 0 && selectedFlowCount === 0) {
		it("rejects unmatched WEB_E2E_ONLY values", () => {
			throw new Error(
				`No browser flow title matched WEB_E2E_ONLY=${onlyFlows.join(",")}`
			);
		});
	}
});
