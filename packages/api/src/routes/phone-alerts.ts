import type { MyPhoneAlerts } from "@updatenight/types/alerts";
import { type Context, Hono } from "hono";
import {
	availableAlertTypes,
	type PhonePushConfig,
	phonePushConfig,
} from "../lib/alerts/config.ts";
import { readPhoneDevice, readPhoneToken } from "../lib/alerts/phone.ts";
import {
	countPhones,
	deletePhone,
	readPhoneTypes,
	savePhone,
	savePhoneTypes,
} from "../lib/alerts/phone-store.ts";
import {
	applyTypePatch,
	readTypePatch,
	typeChoice,
} from "../lib/alerts/prefs.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

export interface PhoneAlertRouteDeps {
	config: () => PhonePushConfig | null;
	countPhones: typeof countPhones;
	deletePhone: typeof deletePhone;
	kinds: typeof availableAlertTypes;
	readTypes: typeof readPhoneTypes;
	savePhone: typeof savePhone;
	saveTypes: typeof savePhoneTypes;
}

const defaultDeps: PhoneAlertRouteDeps = {
	config: () => phonePushConfig(),
	countPhones,
	deletePhone,
	kinds: () => availableAlertTypes(),
	readTypes: readPhoneTypes,
	savePhone,
	saveTypes: savePhoneTypes,
};

const NOT_FOUND = { error: "Not found" } as const;
const BAD_BODY = { error: "Invalid request" } as const;

async function jsonBody(c: Context<AppEnv>): Promise<unknown> {
	try {
		return await c.req.json();
	} catch {
		return null;
	}
}

/**
 * The alerts of the phone app, under /api/alerts/phone. Every route is a 404
 * while PHONE_PUSH_ENABLED is off, except the one that drops a phone: signing
 * out must work then too, or the phone would get alerts again once it is on.
 */
export function createPhoneAlertRoutes(
	deps: PhoneAlertRouteDeps = defaultDeps
) {
	const routes = new Hono<AppEnv>();
	routes.use("*", requireUserMiddleware());

	const answerMine = async (c: Context<AppEnv>, userId: string) => {
		const [devices, stored] = await Promise.all([
			deps.countPhones(userId),
			deps.readTypes(userId),
		]);
		const mine: MyPhoneAlerts = {
			devices,
			kinds: deps.kinds(),
			types: typeChoice(stored),
		};
		return c.json(mine);
	};

	routes.get("/me", async (c) => {
		const user = c.get("user");
		if (!(deps.config() && user)) {
			return c.json(NOT_FOUND, 404);
		}
		return await answerMine(c, user.id);
	});

	routes.put("/types", async (c) => {
		const user = c.get("user");
		if (!(deps.config() && user)) {
			return c.json(NOT_FOUND, 404);
		}
		const patch = readTypePatch(await jsonBody(c));
		if (!patch) {
			return c.json(BAD_BODY, 400);
		}
		const stored = await deps.readTypes(user.id);
		await deps.saveTypes(user.id, applyTypePatch(stored, patch));
		return await answerMine(c, user.id);
	});

	routes.post("/devices", async (c) => {
		const user = c.get("user");
		if (!(deps.config() && user)) {
			return c.json(NOT_FOUND, 404);
		}
		const device = readPhoneDevice(await jsonBody(c));
		if (!device) {
			return c.json(BAD_BODY, 400);
		}
		await deps.savePhone(user.id, device);
		return await answerMine(c, user.id);
	});

	routes.delete("/devices", async (c) => {
		const token = readPhoneToken(await jsonBody(c));
		if (!token) {
			return c.json(BAD_BODY, 400);
		}
		await deps.deletePhone(token);
		return c.body(null, 204);
	});

	return routes;
}

export const phoneAlerts = createPhoneAlertRoutes();
