// Mock admin event handlers and the state reset that also restarts their event id sequence.

import { ADMIN_EVENT_PATH } from "./admin-workflows.constants.mjs";
import { readJson, sendJson } from "./admin-workflows.mock-core.mjs";
import {
	seedAccountUsage,
	seedBrand,
	seedCancelSponsorship,
	seedClaim,
	seedCommunityEvent,
	seedComponent,
	seedComponentLibrary,
	seedEntry,
	seedEvent,
	seedNews,
	seedOrganization,
	seedOtherUser,
	seedPublicMcp,
	seedPublicSkill,
	seedRejectClaim,
	seedSponsorship,
	seedSponsorshipSlots,
	seedTalentProfiles,
	seedToolRequest,
	seedUser,
} from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

let eventSequence = 0;

export function eventInputIsValid(value) {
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

export async function handleEventCollection(request, response, pathname) {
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

export async function handleEventUpdate(request, response, pathname) {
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

export function resetMockState() {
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
	state.communityReplies = [];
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
		candidates: { pending: 1 },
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
