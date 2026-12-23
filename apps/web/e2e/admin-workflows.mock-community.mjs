// Mock community event, feed, portfolio and talent API handlers.

import {
	COMMUNITY_POST_LIKE_PATH,
	COMMUNITY_POST_THREAD_PATH,
	COMMUNITY_PROJECT_PATH,
	PUBLIC_EVENT_DETAIL_PATH,
	PUBLIC_EVENT_PARTICIPATION_PATH,
	PUBLIC_PERSON_PATH,
} from "./admin-workflows.constants.mjs";
import {
	mockSession,
	readJson,
	sendJson,
} from "./admin-workflows.mock-core.mjs";
import { eventInputIsValid } from "./admin-workflows.mock-events.mjs";
import { state } from "./admin-workflows.state.mjs";

// The gate of community posts and events: a signed-in user with a public
// profile. Answers 401 or 409 and gives true when the request is refused.
function refusedWithoutPublicProfile(request, response) {
	if (!mockSession(request)) {
		sendJson(request, response, { error: "unauthorized" }, 401);
		return true;
	}
	if (!state.publicProfile) {
		sendJson(request, response, { error: "Public profile required" }, 409);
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
		if (refusedWithoutPublicProfile(request, response)) {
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

export async function handleCommunityEventApi(request, response, url) {
	if (await handleCommunityEventCollectionApi(request, response, url)) {
		return true;
	}
	return (
		handleCommunityEventDetailApi(request, response, url) ||
		handleCommunityEventParticipationApi(request, response, url)
	);
}

/** A post id the web app takes for a real one: 24 hex digits. */
function mockPostId() {
	const n = state.communityPosts.length + state.communityReplies.length + 1;
	return `c0ffee${String(n).padStart(18, "0")}`;
}

function newMockPost(payload) {
	return {
		author: {
			handle: state.publicProfile?.handle ?? "e2e-user",
			name: state.publicProfile?.displayName ?? "E2E User",
		},
		body: payload?.body,
		createdAt: new Date().toISOString(),
		id: mockPostId(),
		likeCount: 0,
		liked: false,
		replyCount: 0,
		replyToId: null,
		rootId: null,
		tags: Array.isArray(payload?.tags) ? payload.tags : [],
		target: null,
	};
}

function findMockPost(id) {
	return [...state.communityPosts, ...state.communityReplies].find(
		(item) => item.id === id
	);
}

/** A reply is a post that answers another; it stays out of the feed. */
function sendMockReply(request, response, payload) {
	const parent = findMockPost(payload.replyToId);
	if (!parent) {
		sendJson(request, response, { error: "Post not found." }, 404);
		return true;
	}
	const reply = {
		...newMockPost(payload),
		replyToId: parent.id,
		rootId: parent.rootId ?? parent.id,
		type: "reply",
	};
	state.communityReplies.push(reply);
	parent.replyCount += 1;
	sendJson(request, response, { id: reply.id, post: reply }, 201);
	return true;
}

/** A post's page: the posts above it, the post, its direct replies. */
function sendMockThread(request, response, id) {
	const post = findMockPost(id);
	if (!post) {
		sendJson(request, response, { error: "Post not found." }, 404);
		return true;
	}
	const ancestors = [];
	for (
		let above = findMockPost(post.replyToId);
		above;
		above = findMockPost(above.replyToId)
	) {
		ancestors.unshift(above);
	}
	const replies = state.communityReplies.filter(
		(item) => item.replyToId === post.id
	);
	sendJson(request, response, {
		ancestors,
		item: null,
		post,
		replies: {
			items: replies.map((item) => ({
				moreReplies: item.replyCount,
				post: item,
				preview: [],
			})),
			limit: 20,
			page: 1,
			total: replies.length,
		},
	});
	return true;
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
		if (refusedWithoutPublicProfile(request, response)) {
			return true;
		}
		const payload = await readJson(request);
		if (payload?.replyToId) {
			return sendMockReply(request, response, payload);
		}
		const post = {
			...newMockPost(payload),
			projectId: payload?.projectId,
			type: payload?.type ?? "build-update",
		};
		state.communityPosts.unshift(post);
		// The draft a post was written from goes with it.
		state.postDrafts = state.postDrafts.filter(
			(draft) => draft.key !== payload?.draftKey
		);
		sendJson(request, response, { id: post.id, post }, 201);
		return true;
	}
	return false;
}

function handleCommunityPostInteractionApi(request, response, url) {
	const likeMatch = url.pathname.match(COMMUNITY_POST_LIKE_PATH);
	if (likeMatch && request.method === "POST") {
		const post = findMockPost(likeMatch[1]);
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
	const threadMatch = url.pathname.match(COMMUNITY_POST_THREAD_PATH);
	if (threadMatch && request.method === "GET") {
		return sendMockThread(request, response, threadMatch[1]);
	}
	return false;
}

export async function handleCommunityFeedApi(request, response, url) {
	if (await handleCommunityFeedCollectionApi(request, response, url)) {
		return true;
	}
	return handleCommunityPostInteractionApi(request, response, url);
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

export async function handlePortfolioApi(request, response, url) {
	if (await handlePortfolioProfileApi(request, response, url)) {
		return true;
	}
	if (await handlePortfolioProjectsApi(request, response, url)) {
		return true;
	}
	return handlePortfolioPersonApi(request, response, url);
}

export function handleTalentApi(request, response, url) {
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
