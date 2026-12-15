import { assertPublicHttpsUrl } from "../secret-box.ts";
import {
	asRecord,
	errorMessageFrom,
	stringField,
	TregApiError,
	type TregClient,
	type TregConnection,
	type TregEndUserConnection,
	type TregOrg,
} from "./types.ts";

export {
	TregApiError,
	type TregCallResult,
	type TregClient,
	type TregConnection,
	type TregEndUserConnection,
	type TregOrg,
	type TregPairingPoll,
	type TregPairingStart,
} from "./types.ts";

export const DEFAULT_TREG_BASE_URL = "https://treg.to";
const REQUEST_TIMEOUT_MS = 15_000;

function normalizeBaseUrl(raw?: string): string {
	const candidate = (raw?.trim() || DEFAULT_TREG_BASE_URL).replace(/\/+$/, "");
	return assertPublicHttpsUrl(candidate).origin;
}

function tregHeaders(
	token: string,
	orgSlug?: string | null,
	extra?: Record<string, string>
): Record<string, string> {
	const headers: Record<string, string> = {
		Accept: "application/json",
		"X-Treg-Token": token,
		...extra,
	};
	if (orgSlug?.trim()) {
		headers["X-Treg-Org"] = orgSlug.trim();
	}
	return headers;
}

export function createTregClient(
	rawBaseUrl?: string,
	fetchImpl: typeof fetch = fetch
): TregClient {
	const baseUrl = normalizeBaseUrl(rawBaseUrl);

	async function requestJson(
		path: string,
		init: RequestInit
	): Promise<{ body: unknown; headers: Headers; ok: boolean; status: number }> {
		const res = await fetchImpl(`${baseUrl}${path}`, {
			...init,
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		const text = await res.text();
		let body: unknown = null;
		if (text) {
			try {
				body = JSON.parse(text);
			} catch {
				body = { message: text.slice(0, 300) };
			}
		}
		return { ok: res.ok, status: res.status, body, headers: res.headers };
	}

	return {
		baseUrl,

		async startCliPairing() {
			const res = await requestJson("/auth/cli/start", {
				method: "POST",
				headers: { Accept: "application/json" },
			});
			if (!res.ok) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(res.body, "Could not start Treg sign-in.")
				);
			}
			const obj = asRecord(res.body);
			const loginId = stringField(obj, "login_id", "loginId");
			const code = stringField(obj, "code", "pairing_code", "user_code");
			const rawUrl = stringField(obj, "url", "verification_url", "login_url");
			const url = rawUrl || `${baseUrl}/login?cli=${encodeURIComponent(loginId)}`;
			if (!(loginId && code)) {
				throw new TregApiError(502, "Unexpected Treg sign-in response.");
			}
			return { loginId, code, url };
		},

		async pollCliPairing(loginId) {
			const res = await requestJson(
				`/auth/cli/poll?login_id=${encodeURIComponent(loginId)}`,
				{ method: "GET", headers: { Accept: "application/json" } }
			);
			const obj = asRecord(res.body);
			if (res.status === 404 || res.status === 410) {
				return { status: "expired" };
			}
			if (!res.ok) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(res.body, "Could not check Treg sign-in status.")
				);
			}
			const token = stringField(obj, "token", "access_token");
			if (token) {
				return {
					status: "approved",
					token,
					email: stringField(obj, "email") || undefined,
				};
			}
			const rawStatus = stringField(obj, "status");
			if (rawStatus === "expired" || rawStatus === "denied") {
				return { status: "expired" };
			}
			return { status: "pending" };
		},

		async startEmailLogin(email) {
			const res = await requestJson("/auth/email/start", {
				method: "POST",
				headers: {
					Accept: "application/json",
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ email }),
			});
			if (!res.ok) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(res.body, "Could not send Treg sign-in code.")
				);
			}
			return { sent: true };
		},

		async verifyEmailLogin(email, code) {
			const res = await requestJson("/auth/email/verify", {
				method: "POST",
				headers: {
					Accept: "application/json",
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ email, code }),
			});
			if (!res.ok) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(res.body, "Invalid or expired Treg code.")
				);
			}
			const obj = asRecord(res.body);
			const token = stringField(obj, "token");
			if (!token) {
				throw new TregApiError(502, "Treg did not return an identity token.");
			}
			return { token, email: stringField(obj, "email") || email };
		},

		async getMe(token) {
			const res = await requestJson("/auth/me", {
				method: "GET",
				headers: tregHeaders(token),
			});
			if (!res.ok) {
				return { email: null };
			}
			const obj = asRecord(res.body);
			return { email: stringField(obj, "email") || null };
		},

		async listOrgs(token) {
			const res = await requestJson("/orgs", {
				method: "GET",
				headers: tregHeaders(token),
			});
			if (!res.ok) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(res.body, "Treg rejected this token.")
				);
			}
			const list = Array.isArray(res.body)
				? res.body
				: Array.isArray(asRecord(res.body).orgs)
					? (asRecord(res.body).orgs as unknown[])
					: [];
			return list
				.map((item) => {
					const obj = asRecord(item);
					const slug = stringField(obj, "slug", "id");
					const name = stringField(obj, "name") || slug;
					const role = stringField(obj, "role") || undefined;
					return slug ? { slug, name, role } : null;
				})
				.filter((item): item is TregOrg => item !== null);
		},

		async listConnections(token, orgSlug) {
			const res = await requestJson("/connections", {
				method: "GET",
				headers: tregHeaders(token, orgSlug),
			});
			if (!res.ok) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(res.body, "Could not load Treg connections.")
				);
			}
			const list = Array.isArray(res.body)
				? res.body
				: Array.isArray(asRecord(res.body).connections)
					? (asRecord(res.body).connections as unknown[])
					: [];
			return list
				.map((item) => {
					const obj = asRecord(item);
					const id = Number(obj.id ?? obj.secret_id);
					const provider = stringField(obj, "provider", "service");
					if (!(Number.isFinite(id) && provider)) {
						return null;
					}
					return {
						id,
						provider,
						name: stringField(obj, "name") || provider,
						status: stringField(obj, "status", "health") || "active",
						capability: stringField(obj, "capability") || undefined,
						expiresAt: stringField(obj, "expires_at", "expiresAt") || null,
						resourceRef:
							stringField(obj, "resource_ref", "resourceRef") || null,
						resourceName:
							stringField(obj, "resource_name", "resourceName") || null,
					};
				})
				.filter((item): item is TregConnection => item !== null);
		},

		async startOAuthConnection(input) {
			const res = await requestJson("/oauth/start", {
				method: "POST",
				headers: tregHeaders(input.token, input.orgSlug, {
					"Content-Type": "application/json",
				}),
				body: JSON.stringify({
					provider: input.provider,
					...(input.capability ? { capability: input.capability } : {}),
					...(input.name ? { name: input.name } : {}),
				}),
			});
			if (!res.ok) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(res.body, "Could not start Treg account connect.")
				);
			}
			const obj = asRecord(res.body);
			const consentUrl = stringField(obj, "consent_url", "auth_url", "url");
			const state = stringField(obj, "state");
			if (!consentUrl) {
				throw new TregApiError(502, "Treg did not return an OAuth consent URL.");
			}
			return { consentUrl, state };
		},

		async startEndUserConnect(input) {
			const res = await requestJson(
				`/end-users/${encodeURIComponent(input.externalId)}/connect`,
				{
					method: "POST",
					headers: tregHeaders(input.token, input.orgSlug, {
						"Content-Type": "application/json",
					}),
					body: JSON.stringify({
						provider: input.provider,
						...(input.capability ? { capability: input.capability } : {}),
						return_url: input.returnUrl,
						...(input.label ? { label: input.label } : {}),
					}),
				}
			);
			if (!res.ok) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(
						res.body,
						"Managed social linking is not enabled on this Treg team."
					)
				);
			}
			const obj = asRecord(res.body);
			const consentUrl = stringField(obj, "consent_url", "auth_url", "url");
			const state = stringField(obj, "state");
			if (!consentUrl) {
				throw new TregApiError(502, "Treg did not return an OAuth consent URL.");
			}
			return { consentUrl, state };
		},

		async getEndUser(token, orgSlug, externalId) {
			const res = await requestJson(
				`/end-users/${encodeURIComponent(externalId)}`,
				{
					method: "GET",
					headers: tregHeaders(token, orgSlug),
				}
			);
			if (res.status === 404) {
				return { externalId, connections: [] };
			}
			if (!res.ok) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(res.body, "Could not inspect Treg linked accounts.")
				);
			}
			const obj = asRecord(res.body);
			const rows = Array.isArray(obj.connections) ? obj.connections : [];
			const connections: TregEndUserConnection[] = rows
				.map((item) => {
					const row = asRecord(item);
					const provider = stringField(row, "provider", "service");
					if (!provider) {
						return null;
					}
					return {
						provider,
						status: stringField(row, "status", "health") || "active",
						handle:
							stringField(row, "handle", "username", "name", "resource_name") ||
							null,
						resourceRef:
							stringField(row, "resource_ref", "resourceRef") || null,
						expiresAt: stringField(row, "expires_at", "expiresAt") || null,
					};
				})
				.filter((row): row is TregEndUserConnection => row !== null);
			return { externalId, connections };
		},

		async removeEndUserConnection(token, orgSlug, externalId, provider) {
			const res = await requestJson(
				`/end-users/${encodeURIComponent(externalId)}/connections/${encodeURIComponent(provider)}`,
				{
					method: "DELETE",
					headers: tregHeaders(token, orgSlug),
				}
			);
			if (!res.ok && res.status !== 404) {
				throw new TregApiError(
					res.status,
					errorMessageFrom(res.body, "Could not disconnect Treg social account.")
				);
			}
		},

		async callTool(input) {
			const extra: Record<string, string> = {
				"Content-Type": "application/json",
			};
			if (input.endUserId) {
				extra["X-Treg-End-User"] = input.endUserId;
			}
			if (typeof input.maxCostUsd === "number" && input.maxCostUsd > 0) {
				extra["X-Treg-Route-Max-Cost"] = String(input.maxCostUsd);
			}
			const res = await requestJson(`/call/${input.endpointId}`, {
				method: "POST",
				headers: tregHeaders(input.token, input.orgSlug, extra),
				body: JSON.stringify(input.body),
			});
			const costHeader = res.headers.get("X-Treg-Cost-Micro");
			const costMicro = costHeader ? Number(costHeader) : Number.NaN;
			return {
				ok: res.ok,
				status: res.status,
				data: res.body,
				costUsd: Number.isFinite(costMicro) ? costMicro / 1_000_000 : null,
			};
		},
	};
}
