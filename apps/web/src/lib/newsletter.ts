import {
	ISSUE_STATUSES,
	type IssueBanner,
	type IssueStatus,
	type IssueSummary,
	type MemberNewsletter,
	type MemberNewsletterSaved,
	NEWSLETTER_KINDS,
	type NewsletterKind,
	SUBSCRIBER_STATUSES,
	type SubscriberPreferences,
	type SubscriberStatus,
} from "@updatenight/types/newsletter";
import { apiBase } from "./api-base";
import { isRecord } from "./is-record";

/**
 * The browser client of the newsletter API (/api/newsletter). Every call
 * answers a result instead of throwing, because each page shows a different
 * text for each way a call can fail: a link that is not valid, a link that
 * expired, too many tries, a plan that does not include the daily digest.
 *
 * Calls that carry a token from an email go out without cookies and without
 * a referrer, so the token never reaches anything but the API. The one
 * exception is the confirm of a signed-in member, which takes the session
 * along (through the site's own /api) so the server can link the reader to
 * the account. Nothing here logs a token or an address.
 */

/** Why a call did not give an answer the page can use. */
export type NewsletterFailure =
	/** 400: a bad address, or a token that is broken or unknown. */
	| "invalid"
	/** 400 with reason "expired": a real token that is too old. */
	| "expired"
	/** 401: the call needs a signed-in member. */
	| "signed-out"
	/** 402: the daily digest needs a paid plan. */
	| "plan"
	| "not-found"
	/** 415: the request did not reach the server as JSON, the only form it takes. */
	| "unsupported"
	/** 429: too many tries from this place. */
	| "rate-limited"
	/** 503, or no answer at all: the newsletter cannot be reached now. */
	| "unavailable"
	/** Any other answer, or an answer in a shape the page cannot read. */
	| "error";

export type NewsletterResult<T> =
	| { data: T; ok: true }
	| { ok: false; reason: NewsletterFailure };

/** Which form a signup came from, so the admin pages can count them. */
export type SubscribeSource =
	| "home-rail"
	| "home-spotlight"
	| "footer"
	| "newsletter-page"
	| "issue-end"
	| "confirm-page";

export interface CadenceChoice {
	daily: boolean;
	/** Only there when the server offers the For You edition to this reader. */
	forYou?: boolean;
	weekly: boolean;
}

export interface UnsubscribeState {
	/** The masked address, "j***@example.com"; "" when nothing is stored for the link. */
	email: string;
	unsubscribed: boolean;
}

/**
 * The two answers of /me under the names the pages use. The shapes are the
 * server's own and live once, in the shared types.
 */
export type MyNewsletter = MemberNewsletter;
export type MyNewsletterSaved = MemberNewsletterSaved;

export interface IssuePage {
	issues: IssueSummary[];
	/** Pass as `before` for the next page; null on the last page. */
	nextBefore: string | null;
}

export interface IssueQuery {
	/** An ISO time: only issues sent before it. */
	before?: string | null;
	kind?: NewsletterKind;
	limit?: number;
}

/** Issues the archive shows per page. */
export const ISSUE_PAGE_SIZE = 20;
const MAX_ISSUE_LIMIT = 50;

const API_BASE = "/api/newsletter";

type Reader<T> = (value: unknown) => T | null;

/**
 * Who may see the request: a token call sends no cookie, a member call
 * does. A member's token call carries a token from an email and the session
 * cookie, and no referrer.
 */
type Audience = "token" | "member" | "member-token";

function requestInit(audience: Audience, init: RequestInit): RequestInit {
	if (audience === "member") {
		return { credentials: "include", cache: "no-store", ...init };
	}
	if (audience === "member-token") {
		return {
			credentials: "include",
			referrerPolicy: "no-referrer",
			cache: "no-store",
			...init,
		};
	}
	return {
		credentials: "omit",
		referrerPolicy: "no-referrer",
		cache: "no-store",
		...init,
	};
}

/**
 * Where a call goes. A member call needs the session cookie, which lives on
 * the web host only, so in the browser it goes through the web app's own /api
 * (apiBase). A token call goes straight to the API host without cookies.
 */
function baseFor(audience: Audience): string {
	if (audience !== "token") {
		return apiBase();
	}
	return process.env.NEXT_PUBLIC_SERVER_URL ?? "";
}

function jsonBody(method: "POST" | "PUT", body: unknown): RequestInit {
	return {
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	};
}

async function errorReason(response: Response): Promise<unknown> {
	try {
		const body: unknown = await response.json();
		return isRecord(body) ? body.reason : undefined;
	} catch {
		return;
	}
}

/** The failure an answer that is not ok stands for. */
export async function failureOf(
	response: Response
): Promise<NewsletterFailure> {
	switch (response.status) {
		case 400:
			return (await errorReason(response)) === "expired"
				? "expired"
				: "invalid";
		case 401:
			return "signed-out";
		case 402:
			return "plan";
		case 404:
			return "not-found";
		case 415:
			return "unsupported";
		case 429:
			return "rate-limited";
		case 503:
			return "unavailable";
		default:
			return "error";
	}
}

async function request<T>(
	path: string,
	audience: Audience,
	init: RequestInit,
	read: Reader<T>
): Promise<NewsletterResult<T>> {
	let response: Response;
	try {
		response = await fetch(
			`${baseFor(audience)}${API_BASE}${path}`,
			requestInit(audience, init)
		);
	} catch {
		return { ok: false, reason: "unavailable" };
	}
	if (!response.ok) {
		return { ok: false, reason: await failureOf(response) };
	}
	let body: unknown;
	try {
		body = await response.json();
	} catch {
		return { ok: false, reason: "error" };
	}
	const data = read(body);
	return data === null ? { ok: false, reason: "error" } : { ok: true, data };
}

function tokenQuery(token: string): string {
	return `?token=${encodeURIComponent(token)}`;
}

function oneOf<T extends string>(
	values: readonly T[],
	value: unknown
): T | null {
	return values.find((item) => item === value) ?? null;
}

const readOk: Reader<true> = (value) =>
	isRecord(value) && value.ok === true ? true : null;

/** The preferences of a reader, or null when the answer is not that shape. */
export function readPreferences(value: unknown): SubscriberPreferences | null {
	if (!isRecord(value)) {
		return null;
	}
	const status: SubscriberStatus | null = oneOf(
		SUBSCRIBER_STATUSES,
		value.status
	);
	if (
		status === null ||
		typeof value.email !== "string" ||
		typeof value.weekly !== "boolean" ||
		typeof value.daily !== "boolean" ||
		typeof value.dailyAvailable !== "boolean"
	) {
		return null;
	}
	return {
		email: value.email,
		status,
		weekly: value.weekly,
		daily: value.daily,
		dailyAvailable: value.dailyAvailable,
		...(typeof value.forYou === "boolean" ? { forYou: value.forYou } : {}),
	};
}

/** The banner of an issue; one in another shape is left out. */
function readBanner(value: unknown): IssueBanner | null {
	if (
		!isRecord(value) ||
		typeof value.alt !== "string" ||
		typeof value.url !== "string" ||
		!value.url.startsWith("https://") ||
		typeof value.height !== "number" ||
		typeof value.width !== "number"
	) {
		return null;
	}
	return {
		alt: value.alt,
		height: value.height,
		url: value.url,
		width: value.width,
	};
}

/** One issue of the archive list, or null when the answer is not that shape. */
export function readIssueSummary(value: unknown): IssueSummary | null {
	if (!isRecord(value)) {
		return null;
	}
	const kind = oneOf(NEWSLETTER_KINDS, value.kind);
	const status: IssueStatus | null = oneOf(ISSUE_STATUSES, value.status);
	const sentAt = typeof value.sentAt === "string" ? value.sentAt : null;
	if (
		kind === null ||
		status === null ||
		typeof value.id !== "string" ||
		typeof value.slug !== "string" ||
		typeof value.subject !== "string" ||
		typeof value.periodKey !== "string"
	) {
		return null;
	}
	const banner = readBanner(value.banner);
	return {
		...(banner ? { banner } : {}),
		id: value.id,
		kind,
		periodKey: value.periodKey,
		preheader: typeof value.preheader === "string" ? value.preheader : "",
		sentAt,
		slug: value.slug,
		status,
		subject: value.subject,
	};
}

/** A page of the archive; issues in a shape the page cannot read are left out. */
export function readIssuePage(value: unknown): IssuePage | null {
	if (!(isRecord(value) && Array.isArray(value.issues))) {
		return null;
	}
	const issues: IssueSummary[] = [];
	for (const item of value.issues) {
		const issue = readIssueSummary(item);
		if (issue) {
			issues.push(issue);
		}
	}
	return {
		issues,
		nextBefore: typeof value.nextBefore === "string" ? value.nextBefore : null,
	};
}

/** The settings of the signed-in member, or null when the answer is not that shape. */
export function readMyNewsletter(value: unknown): MyNewsletter | null {
	if (!isRecord(value) || typeof value.dailyAvailable !== "boolean") {
		return null;
	}
	const preferences =
		value.preferences === null ? null : readPreferences(value.preferences);
	if (value.preferences !== null && preferences === null) {
		return null;
	}
	return { dailyAvailable: value.dailyAvailable, preferences };
}

function readMyNewsletterSaved(value: unknown): MyNewsletterSaved | null {
	if (!isRecord(value)) {
		return null;
	}
	const preferences =
		value.preferences === null ? null : readPreferences(value.preferences);
	if (value.preferences !== null && preferences === null) {
		return null;
	}
	return { preferences, confirmationSent: value.confirmationSent === true };
}

function readUnsubscribeState(value: unknown): UnsubscribeState | null {
	if (!isRecord(value)) {
		return null;
	}
	// The server answers a null address when nothing is stored for the link.
	if (value.email === null) {
		return { email: "", unsubscribed: true };
	}
	if (typeof value.email !== "string") {
		return null;
	}
	return { email: value.email, unsubscribed: value.unsubscribed === true };
}

function readConfirmed(value: unknown): { email: string } | null {
	if (!(isRecord(value) && value.ok === true)) {
		return null;
	}
	return { email: typeof value.email === "string" ? value.email : "" };
}

/** The query of an archive page: only the parts that are set, limit kept to 1 to 50. */
export function issuesPath(query: IssueQuery = {}): string {
	const params = new URLSearchParams();
	if (query.kind) {
		params.set("kind", query.kind);
	}
	if (query.before) {
		params.set("before", query.before);
	}
	if (query.limit !== undefined) {
		const limit = Math.min(
			MAX_ISSUE_LIMIT,
			Math.max(1, Math.trunc(query.limit))
		);
		params.set("limit", String(limit));
	}
	const text = params.toString();
	return text ? `/issues?${text}` : "/issues";
}

/**
 * Asks for the double opt-in email. The answer is the same for a known
 * address, and it comes before the email is handed over: "ok" means the
 * request was taken, not that an email went out.
 */
export function subscribe(
	email: string,
	source: SubscribeSource
): Promise<NewsletterResult<true>> {
	return request(
		"/subscribe",
		"token",
		jsonBody("POST", { email, source }),
		readOk
	);
}

/**
 * Confirms an address from the link of the opt-in email. A signed-in member
 * sends the session along: the link was mailed to the address of their
 * account, so the server links the reader to it and the site shows them as
 * subscribed. A visitor's confirm goes out without cookies, as before.
 */
export function confirmSubscription(
	token: string,
	signedIn = false
): Promise<NewsletterResult<{ email: string }>> {
	return request(
		"/confirm",
		signedIn ? "member-token" : "token",
		jsonBody("POST", { token }),
		readConfirmed
	);
}

export function getPreferences(
	token: string
): Promise<NewsletterResult<SubscriberPreferences>> {
	return request(
		`/preferences${tokenQuery(token)}`,
		"token",
		{},
		readPreferences
	);
}

/** The cadences as a save sends them; For You only when it was offered. */
function choiceBody({ daily, forYou, weekly }: CadenceChoice): CadenceChoice {
	return { weekly, daily, ...(forYou === undefined ? {} : { forYou }) };
}

/** Saves the cadences; turning one on again subscribes an unsubscribed reader. */
export function savePreferences(
	token: string,
	choice: CadenceChoice
): Promise<NewsletterResult<SubscriberPreferences>> {
	return request(
		"/preferences",
		"token",
		jsonBody("POST", { token, ...choiceBody(choice) }),
		readPreferences
	);
}

/** Who an unsubscribe link is for. Opening it changes nothing. */
export function getUnsubscribe(
	token: string
): Promise<NewsletterResult<UnsubscribeState>> {
	return request(
		`/unsubscribe${tokenQuery(token)}`,
		"token",
		{},
		readUnsubscribeState
	);
}

export function unsubscribe(token: string): Promise<NewsletterResult<true>> {
	return request("/unsubscribe", "token", jsonBody("POST", { token }), readOk);
}

/** The newsletter settings of the signed-in member. */
export function getMyNewsletter(): Promise<NewsletterResult<MyNewsletter>> {
	return request("/me", "member", {}, readMyNewsletter);
}

export function saveMyNewsletter(
	choice: CadenceChoice
): Promise<NewsletterResult<MyNewsletterSaved>> {
	return request(
		"/me",
		"member",
		jsonBody("PUT", choiceBody(choice)),
		readMyNewsletterSaved
	);
}

/** One page of sent issues, newest first. */
export function listIssues(
	query: IssueQuery = {}
): Promise<NewsletterResult<IssuePage>> {
	return request(
		issuesPath({ limit: ISSUE_PAGE_SIZE, ...query }),
		"member",
		{},
		readIssuePage
	);
}
