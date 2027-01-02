import { createHash } from "node:crypto";
import type {
	ActionLevel,
	TwoStepAction,
} from "@updatenight/auth/two-step/gate";

// Which admin requests ask for a second step again. Everything that changes
// something is critical unless it is listed here as routine, so a new route
// asks until somebody decides otherwise. ":x" stands for one path segment.

// Work on one item that another admin can undo, and reads that are sent as
// a POST. No publishing to social accounts, bulk change, permanent delete,
// mail, money, site setting, key or export belongs here.
export const ROUTINE = [
	"POST /admin/entries",
	"PATCH /admin/entries/:id",
	"DELETE /admin/entries/:id",
	"POST /admin/entries/:id/process",
	"PATCH /admin/entries/:id/update-requests/:request",
	"POST /admin/events",
	"PATCH /admin/events/:id",
	"POST /admin/candidates/:id/approve",
	"POST /admin/candidates/:id/reject",
	"POST /admin/news",
	"PATCH /admin/news/:id",
	"POST /admin/news/:id/process",
	"PATCH /admin/brands/:id",
	"POST /admin/brand-claims/:id/approve",
	"POST /admin/brand-claims/:id/reject",
	"POST /admin/campaigns",
	"PATCH /admin/campaigns/:id",
	"POST /admin/deals",
	"PATCH /admin/deals/:id",
	"PATCH /admin/merchant-contacts/:id",
	"POST /admin/reports/resolve",
	"PATCH /admin/posts/:id",
	"PATCH /admin/posts/:id/history/:version",
	"POST /admin/post-check/:id",
	"POST /admin/users/:id/ban",
	"POST /admin/users/:id/unban",
	"POST /admin/users/:id/revoke-sessions",
	"DELETE /admin/users/:id/sessions/:session",
	"POST /admin/scrape/github-test",
	"POST /admin/scrape/component-library",
	"POST /admin/scrape/github-import",
	"POST /admin/scrape/github-trigger",
	"POST /admin/scrape/discord-import",
	"POST /admin/scrape/discord-trigger",
	"POST /admin/scrape/telegram-import",
	"POST /admin/scrape/telegram-trigger",
	"POST /admin/scrape/text-paste",
	"POST /admin/scrape/auto/run",
	// Stopping mail must never wait for a code.
	"POST /admin/newsletter/issues/:id/halt",
	"POST /admin/outreach/kill-switch",
	"POST /admin/outreach/suppress",
	"POST /admin/newsletter/issues/draft",
	"POST /admin/newsletter/issues/:id/banner",
	"POST /admin/outreach/replies/:id/preview",
	"POST /admin/outreach/replies/:id/handled",
	"POST /auth/admin/has-permission",
	"POST /auth/admin/ban-user",
	"POST /auth/admin/unban-user",
	"POST /auth/admin/revoke-user-session",
	"POST /auth/admin/revoke-user-sessions",
	"POST /brands",
	"PATCH /brands/:slug",
	"POST /brands/:slug/logo",
	"POST /ingest/url",
	"POST /tool-requests/admin/:id/draft",
	"POST /tool-requests/admin/:id/approve",
	"POST /tool-requests/admin/:id/reject",
	"POST /tool-requests/admin/:id/reopen",
	"POST /tool-requests/admin/:id/ai-review",
	"POST /tool-requests/admin/:id/reviewed",
] as const;

// Who has which role, and who may skip their second step.
export const ALWAYS = [
	"POST /admin/users",
	"PATCH /admin/users/:id/role",
	"POST /admin/two-step/:id/reset",
	"POST /auth/admin/set-role",
	"POST /auth/admin/create-user",
	"POST /auth/admin/update-user",
	"POST /auth/admin/set-user-password",
	"POST /auth/admin/impersonate-user",
] as const;

// Reads that hand out personal data in bulk.
export const CRITICAL_READS = [
	"GET /admin/newsletter/subscribers.csv",
] as const;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const API_PREFIX = /^\/api(?=\/)/;
const REGEXP_CHARACTERS = /[.*+?^${}()|[\]\\]/g;
const PARAMETER = /:[a-z]+/g;

function matcher(patterns: readonly string[]): RegExp {
	const sources = patterns.map((pattern) =>
		pattern.replace(REGEXP_CHARACTERS, "\\$&").replace(PARAMETER, "[^/]+")
	);
	return new RegExp(`^(?:${sources.join("|")})$`);
}

const routine = matcher(ROUTINE);
const always = matcher(ALWAYS);
const criticalReads = matcher(CRITICAL_READS);

function levelOf(method: string, key: string): ActionLevel {
	if (always.test(key)) {
		return "always";
	}
	if (criticalReads.test(key)) {
		return "critical";
	}
	return SAFE_METHODS.has(method) || routine.test(key) ? "routine" : "critical";
}

/** The action of an admin request, as the two-step rules see it. */
export function adminAction(method: string, path: string): TwoStepAction {
	const verb = method.toUpperCase();
	const key = `${verb} ${path.replace(API_PREFIX, "")}`;
	// A HEAD request runs the GET route, so it is judged as one.
	return {
		key,
		level: levelOf(verb, verb === "HEAD" ? key.replace("HEAD", "GET") : key),
	};
}

const BODY_HASH_LENGTH = 32;

/**
 * The action of a request about to run. One that asks every time carries a
 * hash of its body, so the answer is good for that account and role only.
 */
export async function adminActionOf(
	request: Request,
	path: string
): Promise<TwoStepAction> {
	const action = adminAction(request.method, path);
	if (action.level !== "always") {
		return action;
	}
	const hash = createHash("sha256")
		.update(await request.clone().text())
		.digest("hex")
		.slice(0, BODY_HASH_LENGTH);
	return { ...action, key: `${action.key}#${hash}` };
}
