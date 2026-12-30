"use server";

import { apiErrorText, referralApi } from "@/src/lib/referral/server";

// Every action calls the API as the visitor; the API checks the admin role
// on each request. Sending itself is never started from here: the server's
// scheduler sends, and only once the first send is approved and the kill
// switch is off.

export interface OutreachSend {
	id: string;
	kind: string;
	segment: string;
	sentAt: string;
	status: string;
	subject: string;
	templateId: string;
	toMasked: string;
}

export interface OutreachReply {
	actions: string[];
	category: string;
	fromMasked: string;
	handled: boolean;
	/** Follow-ups that wait until this reply is handled. */
	held: number;
	id: string;
	needsPerson: boolean;
	receivedAt: string;
	subject: string;
	text: string;
}

export interface OutreachSuppression {
	at: string;
	kind: string;
	masked: string;
	reason: string;
}

export interface OutreachEvent {
	actorId: string | null;
	at: string;
	detail: string;
	type: string;
}

export interface OutreachRejected {
	domain: string;
	emailMasked: string;
	id: string;
	project: string;
	rejectReason: string | null;
}

export interface OutreachPlanItem {
	blockedBy: string | null;
	body: string | null;
	domain: string;
	emailMasked: string;
	emailSourceUrl: string;
	id: string;
	problem: string | null;
	project: string;
	segment: string;
	subject: string | null;
	templateId: string;
}

export interface OutreachView {
	caps: {
		dailyCap: number;
		last24h: number;
		last30d: number;
		per24h: number;
		per30d: number;
		perYear: number;
		segmentDayLimit: number;
		today: number;
		year: number;
	};
	finderRunning: boolean;
	health: {
		angryRepliesToday: number;
		bouncesInWindow: number;
		complaintsSinceResume: number;
		sendsInWindow: number;
	};
	lists: {
		events: OutreachEvent[];
		rejected: OutreachRejected[];
		replies: OutreachReply[];
		sends: OutreachSend[];
		suppressions: OutreachSuppression[];
		suppressionTotal: number;
	};
	plan: OutreachPlanItem[];
	queuedTotal: number;
	sender: string;
	setup: {
		inboundMail: boolean;
		inbox: boolean;
		optOutLink: boolean;
		scheduler: boolean;
		sendingApproved: boolean;
		snsTopics: number;
		usesend: boolean;
		webhookSecret: boolean;
	};
	state: {
		pauseReason: string | null;
		paused: boolean;
		pausedAt: string | null;
		rampStep: number;
		sendingEnabled: boolean;
	};
	stoppedBy: string[];
}

export type OutreachLoad =
	| { state: "ready"; view: OutreachView }
	| { state: "error" };

export interface OutreachResult {
	error?: string;
	ok: boolean;
}

export interface OutreachImportResult extends OutreachResult {
	queued?: number;
	rejected?: number;
	rows?: { reason: string | null; row: number; status: string }[];
}

export interface OutreachReplyPreview extends OutreachResult {
	body?: string;
	subject?: string;
}

const BASE = "/api/admin/outreach";
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const REPLY_TEMPLATE_IDS = new Set(["R1", "R2", "R3", "R4", "R5", "R6"]);
const SUPPRESS_REASONS = new Set(["manual", "legal", "opt-out"]);
const JSON_HEADERS = { "content-type": "application/json" };

async function post(
	path: string,
	body: unknown,
	fallback: string
): Promise<OutreachResult & { body: unknown }> {
	const answer = await referralApi(`${BASE}${path}`, {
		method: "POST",
		headers: JSON_HEADERS,
		body: JSON.stringify(body ?? {}),
	});
	if (answer.status >= 200 && answer.status < 300) {
		return { ok: true, body: answer.body };
	}
	return {
		ok: false,
		error: apiErrorText(answer.body) ?? fallback,
		body: answer.body,
	};
}

function isView(body: unknown): body is OutreachView {
	const view = body as Partial<OutreachView> | null;
	return Boolean(
		view?.caps &&
			view.lists &&
			Array.isArray(view.plan) &&
			Array.isArray(view.stoppedBy) &&
			view.setup &&
			view.state
	);
}

export async function fetchOutreachAction(): Promise<OutreachLoad> {
	const answer = await referralApi(BASE);
	if (answer.status !== 200 || !isView(answer.body)) {
		return { state: "error" };
	}
	return { state: "ready", view: answer.body };
}

/** Puts the kill switch on (engaged) or off. The API refuses "off" until the first send is approved. */
export async function setKillSwitchAction(
	engaged: boolean
): Promise<OutreachResult> {
	const { body: _body, ...result } = await post(
		"/kill-switch",
		{ engaged: engaged === true },
		"The kill switch was not changed."
	);
	return result;
}

export async function resumeOutreachAction(
	note: string
): Promise<OutreachResult> {
	const { body: _body, ...result } = await post(
		"/resume",
		{ note: String(note ?? "") },
		"Sending was not resumed."
	);
	return result;
}

export async function suppressOutreachAction(
	value: string,
	reason: string
): Promise<OutreachResult> {
	const { body: _body, ...result } = await post(
		"/suppress",
		{
			value: String(value ?? ""),
			reason: SUPPRESS_REASONS.has(reason) ? reason : "manual",
		},
		"That was not added to the opt-outs."
	);
	return result;
}

export async function importOutreachAction(
	csv: string
): Promise<OutreachImportResult> {
	const result = await post(
		"/import",
		{ csv: String(csv ?? "") },
		"The CSV was not imported."
	);
	if (!result.ok) {
		return { ok: false, error: result.error };
	}
	const report = result.body as OutreachImportResult | null;
	return {
		ok: true,
		queued: report?.queued ?? 0,
		rejected: report?.rejected ?? 0,
		rows: (report?.rows ?? []).map((row) => ({
			reason: row.reason,
			row: row.row,
			status: row.status,
		})),
	};
}

export async function startFinderAction(): Promise<OutreachResult> {
	const { body: _body, ...result } = await post(
		"/finder",
		{},
		"The finder did not start."
	);
	return result;
}

export async function markReplyHandledAction(
	replyId: string
): Promise<OutreachResult> {
	if (typeof replyId !== "string" || !OBJECT_ID.test(replyId)) {
		return { ok: false, error: "That reply was not found." };
	}
	const { body: _body, ...result } = await post(
		`/replies/${replyId}/handled`,
		{},
		"The reply was not marked as handled."
	);
	return result;
}

export async function previewReplyAction(
	replyId: string,
	templateId: string
): Promise<OutreachReplyPreview> {
	if (typeof replyId !== "string" || !OBJECT_ID.test(replyId)) {
		return { ok: false, error: "That reply was not found." };
	}
	if (!REPLY_TEMPLATE_IDS.has(templateId)) {
		return { ok: false, error: "Pick one of the approved replies." };
	}
	const result = await post(
		`/replies/${replyId}/preview`,
		{ templateId },
		"The reply could not be filled in."
	);
	if (!result.ok) {
		return { ok: false, error: result.error };
	}
	const preview = result.body as { body?: string; subject?: string } | null;
	return {
		ok: true,
		body: preview?.body ?? "",
		subject: preview?.subject ?? "",
	};
}

export async function sendReplyAction(
	replyId: string,
	templateId: string,
	body: string
): Promise<OutreachResult> {
	if (typeof replyId !== "string" || !OBJECT_ID.test(replyId)) {
		return { ok: false, error: "That reply was not found." };
	}
	if (!REPLY_TEMPLATE_IDS.has(templateId)) {
		return { ok: false, error: "Pick one of the approved replies." };
	}
	const text = String(body ?? "").trim();
	const { body: _body, ...result } = await post(
		`/replies/${replyId}/send`,
		{ templateId, body: text || null },
		"The reply was not sent."
	);
	return result;
}
