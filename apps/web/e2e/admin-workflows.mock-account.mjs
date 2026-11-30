// Mock auth, organization, profile and organization tool API handlers.

import {
	ORGANIZATION_LOGO_PATH,
	ORGANIZATION_TOOL_PATH,
	ORGANIZATION_TOOL_SUBMIT_PATH,
	ORGANIZATION_TOOLS_PATH,
} from "./admin-workflows.constants.mjs";
import {
	mockSession,
	readJson,
	sendJson,
} from "./admin-workflows.mock-core.mjs";
import { seedBrand } from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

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

export async function handleAuthApi(request, response, url) {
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

export async function handleProfileApi(request, response, url) {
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

export async function handleOrganizationToolsApi(request, response, url) {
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

export async function handleOrganizationLogoApi(request, response, url) {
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
