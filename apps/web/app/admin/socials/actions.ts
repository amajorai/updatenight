"use server";

import { adminSocialsSwitchOn } from "@/src/lib/admin-socials/switch";
import { apiErrorText, referralApi } from "@/src/lib/referral/server";
import {
	isSocialPlatform,
	POST_UNKNOWN,
	type SocialAccount,
	type SocialPlatform,
	type SocialPost,
	type SocialsLoad,
	type SocialsResult,
	toSocialPost,
	toSocialsStatus,
} from "./socials-types";

// Every action calls the API as the visitor; the API checks the admin role
// on each request. With the switch off nothing is sent at all.

const BASE = "/api/admin/socials";
const OFF: SocialsResult = { ok: false, error: "Socials is off on this site." };
const ACCOUNT_ID = /^[A-Za-z0-9_-]{1,80}$/;
const LOGIN_ID = /^[A-Za-z0-9_.:-]{4,200}$/;

// The code the API gives a fault of its own; it says nothing to a person.
const SERVER_FAULT = "internal_error";

/** True when an answer does not tell whether the API did what was asked. */
function isLost(status: number, body: unknown): boolean {
	const reason = apiErrorText(body);
	return (
		(status === 0 || status >= 500) && (!reason || reason === SERVER_FAULT)
	);
}

async function send(
	path: string,
	method: "DELETE" | "PATCH" | "POST",
	body: unknown,
	fallback: string
): Promise<{ body: unknown; lost: boolean; result: SocialsResult }> {
	if (!adminSocialsSwitchOn()) {
		return { body: null, lost: false, result: OFF };
	}
	const answer = await referralApi(`${BASE}${path}`, {
		method,
		headers: { "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	if (answer.status >= 200 && answer.status < 300) {
		return { body: answer.body, lost: false, result: { ok: true } };
	}
	return {
		body: answer.body,
		lost: isLost(answer.status, answer.body),
		result: { ok: false, error: apiErrorText(answer.body) ?? fallback },
	};
}

/** True when the switch is on, the API serves the page and the viewer is an admin. */
export async function adminSocialsEnabledAction(): Promise<boolean> {
	if (!adminSocialsSwitchOn()) {
		return false;
	}
	const answer = await referralApi(BASE);
	return answer.status === 200 && toSocialsStatus(answer.body) !== null;
}

export async function fetchAdminSocialsAction(): Promise<SocialsLoad> {
	if (!adminSocialsSwitchOn()) {
		return { state: "off" };
	}
	const answer = await referralApi(BASE);
	// An API without the Socials routes answers 404; one with them switched off 503.
	if (answer.status === 404 || answer.status === 503) {
		return { state: "off" };
	}
	const status = answer.status === 200 ? toSocialsStatus(answer.body) : null;
	return status ? { state: "ready", status } : { state: "error" };
}

export type PairingStart =
	| { code: string; loginId: string; ok: true; url: string }
	| { error: string; ok: false };

/** Starts a Treg sign-in that the admin approves on Treg's site. */
export async function startTregPairingAction(): Promise<PairingStart> {
	const { body, result } = await send(
		"/auth/pairing/start",
		"POST",
		{},
		"Treg did not start the sign-in."
	);
	const raw = (body ?? {}) as Record<string, unknown>;
	if (
		result.ok &&
		typeof raw.code === "string" &&
		typeof raw.loginId === "string" &&
		typeof raw.url === "string" &&
		raw.url.startsWith("https://")
	) {
		return { ok: true, code: raw.code, loginId: raw.loginId, url: raw.url };
	}
	return {
		ok: false,
		error: result.error ?? "Treg did not start the sign-in.",
	};
}

export type PairingPoll = "approved" | "expired" | "failed" | "pending";

export async function pollTregPairingAction(
	loginId: string
): Promise<PairingPoll> {
	if (typeof loginId !== "string" || !LOGIN_ID.test(loginId)) {
		return "expired";
	}
	const { body, result } = await send(
		"/auth/pairing/complete",
		"POST",
		{ loginId },
		"The sign-in failed."
	);
	if (!result.ok) {
		return "failed";
	}
	const status = (body as { status?: unknown } | null)?.status;
	return status === "approved" || status === "expired" ? status : "pending";
}

export async function startTregEmailAction(
	email: string
): Promise<SocialsResult> {
	const { result } = await send(
		"/auth/email/start",
		"POST",
		{ email: String(email ?? "").trim() },
		"The code was not sent."
	);
	return result;
}

export async function verifyTregEmailAction(
	email: string,
	code: string
): Promise<SocialsResult> {
	const { result } = await send(
		"/auth/email/verify",
		"POST",
		{ email: String(email ?? "").trim(), code: String(code ?? "").trim() },
		"That code did not work."
	);
	return result;
}

export async function saveTregTokenAction(
	token: string,
	teamSlug: string
): Promise<SocialsResult> {
	const slug = String(teamSlug ?? "").trim();
	const { result } = await send(
		"/auth/token",
		"POST",
		{ token: String(token ?? "").trim(), ...(slug ? { orgSlug: slug } : {}) },
		"The token was not saved."
	);
	return result;
}

export async function selectTregTeamAction(
	slug: string,
	name: string
): Promise<SocialsResult> {
	const { result } = await send(
		"/org",
		"PATCH",
		{ orgSlug: String(slug ?? "").trim(), orgName: String(name ?? "").trim() },
		"The team was not changed."
	);
	return result;
}

export async function disconnectTregAction(): Promise<SocialsResult> {
	const { result } = await send(
		"/auth",
		"DELETE",
		undefined,
		"Treg was not signed out."
	);
	return result;
}

export type LinkStart =
	| { error: string; ok: false }
	| { ok: true; url: string };

/** Asks Treg for the page where the admin lets Treg post to an account. */
export async function startSocialLinkAction(
	platform: SocialPlatform
): Promise<LinkStart> {
	if (!isSocialPlatform(platform)) {
		return { ok: false, error: "Choose a network." };
	}
	const { body, result } = await send(
		"/oauth/start",
		"POST",
		{ platform },
		"Treg did not open the sign-in."
	);
	const url = (body as { consentUrl?: unknown } | null)?.consentUrl;
	if (result.ok && typeof url === "string" && url.startsWith("https://")) {
		return { ok: true, url };
	}
	return { ok: false, error: result.error ?? "Treg did not open the sign-in." };
}

export type AccountInput = Omit<SocialAccount, "id">;

export async function saveSocialAccountAction(
	input: AccountInput,
	accountId: string | null
): Promise<SocialsResult> {
	if (!isSocialPlatform(input?.platform)) {
		return { ok: false, error: "Choose a network." };
	}
	if (accountId !== null && !ACCOUNT_ID.test(String(accountId))) {
		return { ok: false, error: "That account was not found." };
	}
	const payload = {
		platform: input.platform,
		label: String(input.label ?? "").trim(),
		handle: String(input.handle ?? "").trim(),
		resourceRef: String(input.resourceRef ?? "").trim(),
		tregConnectionId:
			typeof input.tregConnectionId === "number"
				? input.tregConnectionId
				: null,
		enabled: input.enabled !== false,
		defaultSuffix: String(input.defaultSuffix ?? "").trim(),
		maxLength: Math.round(Number(input.maxLength)),
	};
	const { result } = await send(
		accountId === null ? "/accounts" : `/accounts/${accountId}`,
		accountId === null ? "POST" : "PATCH",
		payload,
		"The account was not saved."
	);
	return result;
}

export async function removeSocialAccountAction(
	accountId: string
): Promise<SocialsResult> {
	if (typeof accountId !== "string" || !ACCOUNT_ID.test(accountId)) {
		return { ok: false, error: "That account was not found." };
	}
	const { result } = await send(
		`/accounts/${accountId}`,
		"DELETE",
		undefined,
		"The account was not removed."
	);
	return result;
}

export type PostAnswer =
	| { error: string; ok: false }
	| { ok: true; post: SocialPost };

export async function postToSocialsAction(input: {
	accountIds: string[];
	imageUrl: string;
	linkUrl: string;
	text: string;
}): Promise<PostAnswer> {
	const accountIds = Array.isArray(input?.accountIds)
		? input.accountIds.filter(
				(id) => typeof id === "string" && ACCOUNT_ID.test(id)
			)
		: [];
	const words = String(input?.text ?? "").trim();
	if (!words || accountIds.length === 0) {
		return { ok: false, error: "Write a post and choose an account." };
	}
	const { body, lost, result } = await send(
		"/post",
		"POST",
		{
			text: words,
			accountIds,
			linkUrl: String(input.linkUrl ?? "").trim(),
			mediaUrl: String(input.imageUrl ?? "").trim(),
		},
		"Nothing was posted."
	);
	const post = result.ok
		? toSocialPost((body as { dispatch?: unknown } | null)?.dispatch)
		: null;
	if (post) {
		return { ok: true, post };
	}
	// The API said yes without a readable post, or did not say anything.
	if (lost || result.ok) {
		return { ok: false, error: POST_UNKNOWN };
	}
	return { ok: false, error: result.error ?? "Nothing was posted." };
}
