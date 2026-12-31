import { describe, expect, it, mock } from "bun:test";
import type { MyPhoneAlerts } from "@updatenight/types/alerts";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import {
	createPhoneAlertRoutes,
	type PhoneAlertRouteDeps,
} from "./phone-alerts.ts";

const TOKEN = "ExponentPushToken[abcdefghijklmnopqrstuv]";
const AS_ADA = { "x-test-user": "ada" };

function setup(overrides: Partial<PhoneAlertRouteDeps> = {}) {
	const deps: PhoneAlertRouteDeps = {
		config: () => ({ accessToken: null }),
		countPhones: mock(async () => 1),
		deletePhone: mock(async () => undefined),
		kinds: () => ["reply", "follow"],
		readTypes: mock(async () => undefined),
		savePhone: mock(async () => undefined),
		saveTypes: mock(async () => undefined),
		...overrides,
	};
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		const user = c.req.header("x-test-user");
		c.set(
			"user",
			user ? ({ email: "", id: user } as AppEnv["Variables"]["user"]) : null
		);
		c.set("session", null);
		await next();
	});
	app.route("/alerts/phone", createPhoneAlertRoutes(deps));
	return { app, deps };
}

function send(
	method: string,
	body: unknown,
	headers: Record<string, string> = AS_ADA
): RequestInit {
	return {
		body: JSON.stringify(body),
		headers: { ...headers, "Content-Type": "application/json" },
		method,
	};
}

describe("/alerts/phone", () => {
	it("is a 404 while the switch is off", async () => {
		const { app, deps } = setup({ config: () => null });
		const device = { platform: "ios", token: TOKEN };
		const answers = await Promise.all([
			app.request("/alerts/phone/me", { headers: AS_ADA }),
			app.request("/alerts/phone/devices", send("POST", device)),
			app.request(
				"/alerts/phone/types",
				send("PUT", { types: { reply: false } })
			),
		]);
		expect(answers.map((res) => res.status)).toEqual([404, 404, 404]);
		expect(deps.savePhone).not.toHaveBeenCalled();
		expect(deps.saveTypes).not.toHaveBeenCalled();
	});

	it("needs a signed-in member", async () => {
		const { app, deps } = setup();
		const body = { platform: "ios", token: TOKEN };
		const answers = await Promise.all([
			app.request("/alerts/phone/me"),
			app.request("/alerts/phone/devices", send("POST", body, {})),
			app.request("/alerts/phone/devices", send("DELETE", body, {})),
		]);
		expect(answers.map((res) => res.status)).toEqual([401, 401, 401]);
		expect(deps.deletePhone).not.toHaveBeenCalled();
	});

	it("registers a phone for the member", async () => {
		const { app, deps } = setup();
		const device = { platform: "android", token: TOKEN };
		const res = await app.request(
			"/alerts/phone/devices",
			send("POST", { ...device, userId: "someone-else" })
		);
		expect(res.status).toBe(200);
		expect(deps.savePhone).toHaveBeenCalledWith("ada", device);
		const mine = (await res.json()) as MyPhoneAlerts;
		expect(mine.devices).toBe(1);
		expect(mine.kinds).toEqual(["reply", "follow"]);
		expect(mine.types.reply).toBe(true);
	});

	it("refuses a token that is not Expo's", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/alerts/phone/devices",
			send("POST", { platform: "ios", token: "https://example.com" })
		);
		expect(res.status).toBe(400);
		expect(deps.savePhone).not.toHaveBeenCalled();
	});

	it("drops a phone at sign-out, also while the switch is off", async () => {
		const { app, deps } = setup({ config: () => null });
		const res = await app.request(
			"/alerts/phone/devices",
			send("DELETE", { token: TOKEN })
		);
		expect(res.status).toBe(204);
		expect(deps.deletePhone).toHaveBeenCalledWith(TOKEN);
	});

	it("saves the kinds the member wants", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/alerts/phone/types",
			send("PUT", { types: { digest: false, job: false } })
		);
		expect(res.status).toBe(200);
		expect(deps.saveTypes).toHaveBeenCalledWith("ada", "phoneTypes", {
			digest: false,
			job: false,
		});
		const bad = await app.request(
			"/alerts/phone/types",
			send("PUT", { types: { nope: true } })
		);
		expect(bad.status).toBe(400);
	});
});
