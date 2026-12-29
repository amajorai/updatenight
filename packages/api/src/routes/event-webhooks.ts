import { isObjectId } from "@updatenight/db/object-id";
import {
	type CreatedEventWebhook,
	EVENT_WEBHOOK_EVENTS,
	MAX_EVENT_WEBHOOK_URL_LENGTH,
	MAX_EVENT_WEBHOOKS,
	type MyEventWebhooks,
} from "@updatenight/types/event-webhooks";
import { type Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import {
	type EventWebhooksConfig,
	eventWebhooksConfig,
} from "../lib/event-webhooks/config.ts";
import {
	isDelivered,
	type PostWebhook,
	sendDelivery,
} from "../lib/event-webhooks/deliver.ts";
import { testEvent } from "../lib/event-webhooks/events.ts";
import {
	addTestDelivery,
	createWebhook,
	deleteWebhook,
	finishTestDelivery,
	listDeliveries,
	listWebhooks,
	webhookTarget,
} from "../lib/event-webhooks/member-store.ts";
import {
	newWebhookSecret,
	sealWebhookSecret,
} from "../lib/event-webhooks/signing.ts";
import {
	admission,
	hash,
	PublicWriteLimitError,
} from "../lib/write-budgets.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

// Event webhooks of the signed-in member, at /api/event-webhooks. Every
// route is a 404 while the server has them off. Not to be mixed up with the
// webhooks other services call here (payments, email, Telegram).

export interface EventWebhookRouteDeps {
	addTestDelivery: typeof addTestDelivery;
	config: () => EventWebhooksConfig | null;
	createWebhook: typeof createWebhook;
	deleteWebhook: typeof deleteWebhook;
	finishTestDelivery: typeof finishTestDelivery;
	/** Whether the address is public https as DNS answers now. */
	isUrlAllowed: (url: string) => Promise<boolean>;
	listDeliveries: typeof listDeliveries;
	listWebhooks: typeof listWebhooks;
	now: () => Date;
	/** True when the member's hourly budget is used up. */
	overBudget: (userId: string) => Promise<boolean>;
	post: PostWebhook;
	webhookTarget: typeof webhookTarget;
}

async function overBudget(userId: string): Promise<boolean> {
	try {
		await admission("event-webhook", hash(`user:${userId}`));
		return false;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return true;
		}
		throw error;
	}
}

const defaultDeps: EventWebhookRouteDeps = {
	addTestDelivery,
	config: () => eventWebhooksConfig(),
	createWebhook,
	deleteWebhook,
	finishTestDelivery,
	isUrlAllowed: async (url) => {
		const { isWebhookUrlAllowed } = await import(
			"@updatenight/scraper/webhook-post"
		);
		return await isWebhookUrlAllowed(url);
	},
	listDeliveries,
	listWebhooks,
	now: () => new Date(),
	overBudget,
	post: async (post) => {
		const { postWebhook } = await import("@updatenight/scraper/webhook-post");
		return await postWebhook(post);
	},
	webhookTarget,
};

const NOT_FOUND = { error: "Not found" } as const;
const BAD_BODY = { error: "Invalid request" } as const;
const TOO_MANY = { error: "Too many requests" } as const;
const BAD_ADDRESS = {
	error: "Use a public https address on the standard port.",
} as const;
const LIMIT_REACHED = {
	error: `You can have ${MAX_EVENT_WEBHOOKS} webhooks. Remove one first.`,
} as const;

const RECENT_DELIVERIES = 20;

const createBody = z.object({
	events: z.array(z.enum(EVENT_WEBHOOK_EVENTS)).min(1),
	url: z.string().trim().url().max(MAX_EVENT_WEBHOOK_URL_LENGTH),
});

const userIdOf = (c: Context<AppEnv>) => (c.get("user") as { id: string }).id;

export function createEventWebhookRoutes(
	deps: EventWebhookRouteDeps = defaultDeps
) {
	const routes = new Hono<AppEnv>();

	// First, so nobody can tell a server with webhooks off from one without.
	routes.use(
		"*",
		createMiddleware<AppEnv>(async (c, next) => {
			if (!deps.config()) {
				return c.json(NOT_FOUND, 404);
			}
			await next();
		})
	);
	routes.use("*", requireUserMiddleware());

	routes.get("/", async (c) => {
		const answer: MyEventWebhooks = {
			limit: MAX_EVENT_WEBHOOKS,
			webhooks: await deps.listWebhooks(userIdOf(c)),
		};
		return c.json(answer);
	});

	routes.post("/", async (c) => {
		const config = deps.config();
		if (!config) {
			return c.json(NOT_FOUND, 404);
		}
		const parsed = createBody.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success) {
			return c.json(BAD_BODY, 400);
		}
		const userId = userIdOf(c);
		if (await deps.overBudget(userId)) {
			return c.json(TOO_MANY, 429);
		}
		const { events, url } = parsed.data;
		if (!(await deps.isUrlAllowed(url))) {
			return c.json(BAD_ADDRESS, 400);
		}
		const secret = newWebhookSecret();
		const webhook = await deps.createWebhook({
			events: [...new Set(events)],
			secret: sealWebhookSecret(secret, config.secretKey),
			url,
			userId,
		});
		if (!webhook) {
			return c.json(LIMIT_REACHED, 409);
		}
		const answer: CreatedEventWebhook = { secret, webhook };
		return c.json(answer, 201);
	});

	routes.delete("/:id", async (c) => {
		const id = c.req.param("id");
		if (!(isObjectId(id) && (await deps.deleteWebhook(userIdOf(c), id)))) {
			return c.json(NOT_FOUND, 404);
		}
		return c.json({ deleted: true });
	});

	routes.get("/:id/deliveries", async (c) => {
		const id = c.req.param("id");
		const deliveries = isObjectId(id)
			? await deps.listDeliveries(userIdOf(c), id, RECENT_DELIVERIES)
			: null;
		return deliveries ? c.json({ deliveries }) : c.json(NOT_FOUND, 404);
	});

	routes.post("/:id/test", async (c) => {
		const config = deps.config();
		const id = c.req.param("id");
		const userId = userIdOf(c);
		const target =
			config && isObjectId(id) ? await deps.webhookTarget(userId, id) : null;
		if (!(config && target)) {
			return c.json(NOT_FOUND, 404);
		}
		if (await deps.overBudget(userId)) {
			return c.json(TOO_MANY, 429);
		}
		const event = testEvent(crypto.randomUUID(), deps.now());
		const deliveryId = await deps.addTestDelivery(id, event);
		const responseCode = await sendDelivery(
			{ body: event.body, event: event.event, id: deliveryId },
			target,
			{ now: deps.now, post: deps.post, secretKey: config.secretKey }
		);
		const delivery = await deps.finishTestDelivery(id, deliveryId, {
			nextTryAt: null,
			responseCode,
			status: isDelivered(responseCode) ? "delivered" : "failed",
		});
		return delivery ? c.json({ delivery }) : c.json(NOT_FOUND, 404);
	});

	return routes;
}

export const eventWebhooks = createEventWebhookRoutes();
