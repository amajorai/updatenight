// Response, body and session helpers shared by the admin workflow mock API handlers.

import { state } from "./admin-workflows.state.mjs";

export function sendJson(
	request,
	response,
	payload,
	status = 200,
	extraHeaders = {}
) {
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

export async function readJson(request) {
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

export function mockSession(request) {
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

export function sendOptions(request, response) {
	response.writeHead(204, {
		"Access-Control-Allow-Credentials": "true",
		"Access-Control-Allow-Headers": "content-type",
		"Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
		"Access-Control-Allow-Origin": request.headers.origin ?? "*",
		Vary: "Origin",
	});
	response.end();
}
