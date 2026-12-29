import {
	type CreatedEventWebhook,
	EVENT_WEBHOOK_DELIVERY_STATUSES,
	EVENT_WEBHOOK_TEST_EVENT,
	type EventWebhookDeliveryStatus,
	type EventWebhookDeliveryView,
	type EventWebhookEvent,
	type EventWebhookSentEvent,
	isEventWebhookEvent,
	type MyEventWebhook,
	type MyEventWebhooks,
} from "@updatenight/types/event-webhooks";
import { apiBase } from "./api-base";
import { isRecord } from "./is-record";

const REQUEST_TIMEOUT_MS = 15_000;
/** A test waits up to 10 seconds for the member's own server. */
const TEST_TIMEOUT_MS = 20_000;

/** Shown when the API gave no reason of its own. */
export const EVENT_WEBHOOK_FAILED = "That did not work. Please try again.";

const isText = (value: unknown): value is string => typeof value === "string";

function readWebhook(value: unknown): MyEventWebhook | null {
	if (
		!(
			isRecord(value) &&
			isText(value.id) &&
			isText(value.url) &&
			isText(value.createdAt) &&
			typeof value.active === "boolean" &&
			Array.isArray(value.events)
		)
	) {
		return null;
	}
	return {
		active: value.active,
		createdAt: value.createdAt,
		events: value.events.filter(isEventWebhookEvent),
		id: value.id,
		url: value.url,
	};
}

/** The answer of GET /api/event-webhooks; null when it is not one. */
export function readMyEventWebhooks(value: unknown): MyEventWebhooks | null {
	if (
		!(
			isRecord(value) &&
			typeof value.limit === "number" &&
			Array.isArray(value.webhooks)
		)
	) {
		return null;
	}
	const webhooks = value.webhooks
		.map(readWebhook)
		.filter((webhook) => webhook !== null);
	return { limit: value.limit, webhooks };
}

function isStatus(value: unknown): value is EventWebhookDeliveryStatus {
	return EVENT_WEBHOOK_DELIVERY_STATUSES.some((status) => status === value);
}

function isSentEvent(value: unknown): value is EventWebhookSentEvent {
	return value === EVENT_WEBHOOK_TEST_EVENT || isEventWebhookEvent(value);
}

function readDelivery(value: unknown): EventWebhookDeliveryView | null {
	if (
		!(
			isRecord(value) &&
			isText(value.id) &&
			isText(value.eventId) &&
			isText(value.createdAt) &&
			typeof value.attempts === "number" &&
			isSentEvent(value.event) &&
			isStatus(value.status)
		)
	) {
		return null;
	}
	return {
		attempts: value.attempts,
		createdAt: value.createdAt,
		event: value.event,
		eventId: value.eventId,
		id: value.id,
		nextTryAt: isText(value.nextTryAt) ? value.nextTryAt : null,
		responseCode:
			typeof value.responseCode === "number" ? value.responseCode : null,
		status: value.status,
	};
}

/** The body of an answer, or its status when it is not a good one. */
type Answer = { body: unknown; ok: true } | { error: string; ok: false };

async function call(
	path: string,
	init: { body?: unknown; method: string; timeoutMs?: number }
): Promise<Answer & { status: number }> {
	try {
		const response = await fetch(`${apiBase()}/api/event-webhooks${path}`, {
			body: init.body === undefined ? undefined : JSON.stringify(init.body),
			cache: "no-store",
			credentials: "include",
			headers:
				init.body === undefined
					? undefined
					: { "Content-Type": "application/json" },
			method: init.method,
			signal: AbortSignal.timeout(init.timeoutMs ?? REQUEST_TIMEOUT_MS),
		});
		const body: unknown = await response.json().catch(() => null);
		if (response.ok) {
			return { body, ok: true, status: response.status };
		}
		// 400 and 409 say in plain words what to change; the rest does not.
		const error =
			(response.status === 400 || response.status === 409) &&
			isRecord(body) &&
			isText(body.error)
				? body.error
				: EVENT_WEBHOOK_FAILED;
		return { error, ok: false, status: response.status };
	} catch {
		return { error: EVENT_WEBHOOK_FAILED, ok: false, status: 0 };
	}
}

/** Telling "off" apart from a failed read: the API answers 404 while it is off. */
export async function loadMyEventWebhooks(): Promise<
	MyEventWebhooks | "off" | null
> {
	const answer = await call("", { method: "GET" });
	if (answer.status === 404) {
		return "off";
	}
	return answer.ok ? readMyEventWebhooks(answer.body) : null;
}

/** The new webhook with its secret, or the reason it was not made. */
export async function createEventWebhook(input: {
	events: EventWebhookEvent[];
	url: string;
}): Promise<CreatedEventWebhook | { error: string }> {
	const answer = await call("", { body: input, method: "POST" });
	if (!answer.ok) {
		return { error: answer.error };
	}
	const webhook = isRecord(answer.body)
		? readWebhook(answer.body.webhook)
		: null;
	if (!(webhook && isRecord(answer.body) && isText(answer.body.secret))) {
		return { error: EVENT_WEBHOOK_FAILED };
	}
	return { secret: answer.body.secret, webhook };
}

/** True once it is gone, also when another tab removed it first. */
export async function deleteEventWebhook(id: string): Promise<boolean> {
	const answer = await call(`/${encodeURIComponent(id)}`, { method: "DELETE" });
	return answer.ok || answer.status === 404;
}

export async function loadEventWebhookDeliveries(
	id: string
): Promise<EventWebhookDeliveryView[] | null> {
	const answer = await call(`/${encodeURIComponent(id)}/deliveries`, {
		method: "GET",
	});
	if (
		!(
			answer.ok &&
			isRecord(answer.body) &&
			Array.isArray(answer.body.deliveries)
		)
	) {
		return null;
	}
	return answer.body.deliveries
		.map(readDelivery)
		.filter((delivery) => delivery !== null);
}

/** Sends one test event now; null when the test itself could not be made. */
export async function testEventWebhook(
	id: string
): Promise<EventWebhookDeliveryView | null> {
	const answer = await call(`/${encodeURIComponent(id)}/test`, {
		body: {},
		method: "POST",
		timeoutMs: TEST_TIMEOUT_MS,
	});
	return answer.ok && isRecord(answer.body)
		? readDelivery(answer.body.delivery)
		: null;
}

/** What the last answer of the member's server was, in a few words. */
export function deliveryAnswer(
	delivery: Pick<EventWebhookDeliveryView, "attempts" | "responseCode">
): string {
	if (delivery.responseCode !== null) {
		return `Answer ${delivery.responseCode}`;
	}
	return delivery.attempts === 0 ? "Not sent yet" : "No answer";
}
