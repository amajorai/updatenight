// Response, body and session helpers shared by the admin workflow mock API handlers.

import { cookieValue } from "@updatenight/config/e2e/http-fixtures";
import { state } from "./admin-workflows.state.mjs";

export { readJsonBody as readJson } from "@updatenight/config/e2e/http-fixtures";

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
		"Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
		"Access-Control-Allow-Origin": origin ?? "*",
		"Content-Type": "application/json",
		Vary: "Origin",
		...extraHeaders,
	});
	response.end(JSON.stringify(payload));
}

export function mockSession(request) {
	const role = cookieValue(request.headers.cookie, "e2e-role");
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
		"Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
		"Access-Control-Allow-Origin": request.headers.origin ?? "*",
		Vary: "Origin",
	});
	response.end();
}
