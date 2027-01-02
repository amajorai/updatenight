import { afterEach, describe, expect, it } from "bun:test";
import {
	applicationServerKey,
	loadMyAlerts,
	needsHomeScreen,
	readMyAlerts,
	serverKnowsBrowser,
	shownPushStatus,
	turnOnPush,
} from "./alerts";

const ALL_ON = {
	digest: true,
	follow: true,
	following: true,
	job: true,
	reaction: true,
	reply: true,
	request: true,
	topic: true,
};
const TELEGRAM = {
	bot: "UpdateNightBot",
	linked: true,
	linkedName: "@ada",
	types: { ...ALL_ON, follow: false },
};
const EMAIL = { types: { follow: true, reply: false }, verified: true };
const PUSH = { devices: 2, publicKey: "BKey", types: ALL_ON };

describe("readMyAlerts", () => {
	it("reads every channel", () => {
		const value = {
			email: EMAIL,
			push: PUSH,
			telegram: TELEGRAM,
			types: ["reply", "follow"],
		};
		expect(readMyAlerts(value)).toEqual(value);
	});

	it("reads one channel and keeps known kinds only", () => {
		expect(
			readMyAlerts({ push: null, telegram: TELEGRAM, types: ["reply", "x"] })
		).toEqual({
			email: null,
			push: null,
			telegram: TELEGRAM,
			types: ["reply"],
		});
	});

	it("reads the mails as the only channel", () => {
		const value = { email: EMAIL, push: null, telegram: null, types: [] };
		expect(readMyAlerts(value)).toEqual(value);
		expect(
			readMyAlerts({ ...value, email: { ...EMAIL, types: { follow: true } } })
		).toBeNull();
	});

	it("reads the job mails when the server sends them", () => {
		const types = { follow: true, job: false, reply: true };
		const value = {
			email: { types, verified: true },
			push: null,
			telegram: null,
			types: ["job"],
		};
		expect(readMyAlerts(value)).toEqual(value);
	});

	it("reads a kind the API does not know yet as on", () => {
		const { topic: _, ...older } = ALL_ON;
		const value = {
			email: null,
			push: { ...PUSH, types: older },
			telegram: null,
			types: ["reply"],
		};
		expect(readMyAlerts(value)?.push?.types).toEqual(ALL_ON);
	});

	it("refuses an answer in another shape", () => {
		expect(readMyAlerts(null)).toBeNull();
		expect(readMyAlerts({ push: null, telegram: null, types: [] })).toBeNull();
		expect(readMyAlerts({ push: PUSH, telegram: TELEGRAM })).toBeNull();
		expect(
			readMyAlerts({
				push: { ...PUSH, devices: -1 },
				telegram: null,
				types: [],
			})
		).toBeNull();
		expect(
			readMyAlerts({
				push: null,
				telegram: { ...TELEGRAM, types: { reply: "yes" } },
				types: [],
			})
		).toBeNull();
		expect(
			readMyAlerts({
				push: null,
				telegram: { ...TELEGRAM, linkedName: 3 },
				types: [],
			})
		).toBeNull();
	});
});

describe("applicationServerKey", () => {
	it("decodes a base64url key", () => {
		expect([...applicationServerKey("AQID-_8")]).toEqual([1, 2, 3, 251, 255]);
		expect([...applicationServerKey("AQIDBA")]).toEqual([1, 2, 3, 4]);
	});
});

describe("needsHomeScreen", () => {
	const IPHONE =
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15";
	const MAC =
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
	const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36";

	it("asks for the home screen in a tab on an iPhone or iPad", () => {
		const tab = { maxTouchPoints: 5, standalone: false };
		expect(needsHomeScreen({ ...tab, userAgent: IPHONE })).toBe(true);
		expect(needsHomeScreen({ ...tab, userAgent: MAC })).toBe(true);
	});

	it("does not ask in the opened app, on a Mac or on Android", () => {
		expect(
			needsHomeScreen({
				maxTouchPoints: 5,
				standalone: true,
				userAgent: IPHONE,
			})
		).toBe(false);
		expect(
			needsHomeScreen({ maxTouchPoints: 0, standalone: false, userAgent: MAC })
		).toBe(false);
		expect(
			needsHomeScreen({
				maxTouchPoints: 5,
				standalone: false,
				userAgent: ANDROID,
			})
		).toBe(false);
	});
});

describe("turnOnPush", () => {
	const realFetch = globalThis.fetch;
	const worker = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
	const notification = Object.getOwnPropertyDescriptor(
		globalThis,
		"Notification"
	);

	function putBack(
		target: object,
		name: string,
		before: PropertyDescriptor | undefined
	) {
		if (before) {
			Object.defineProperty(target, name, before);
		} else {
			Reflect.deleteProperty(target, name);
		}
	}

	afterEach(() => {
		globalThis.fetch = realFetch;
		putBack(navigator, "serviceWorker", worker);
		putBack(globalThis, "Notification", notification);
	});

	/** A browser that allows alerts, and an API that gives this answer. */
	function browser(response: Response) {
		const state = { subscribed: false };
		const subscription = {
			toJSON: () => ({ endpoint: "https://push.example/1" }),
			unsubscribe: () => {
				state.subscribed = false;
				return Promise.resolve(true);
			},
		};
		const pushManager = {
			getSubscription: () =>
				Promise.resolve(state.subscribed ? subscription : null),
			subscribe: () => {
				state.subscribed = true;
				return Promise.resolve(subscription);
			},
		};
		Object.defineProperty(navigator, "serviceWorker", {
			configurable: true,
			value: {
				getRegistration: () => Promise.resolve({ active: {}, pushManager }),
			},
		});
		Object.defineProperty(globalThis, "Notification", {
			configurable: true,
			value: { requestPermission: () => Promise.resolve("granted") },
		});
		globalThis.fetch = (() =>
			Promise.resolve(response)) as unknown as typeof fetch;
		return state;
	}

	it("keeps the subscription the server stored", async () => {
		const alerts = { email: null, push: PUSH, telegram: null, types: [] };
		const state = browser(Response.json(alerts));
		expect(await turnOnPush("AQID")).toEqual({ alerts, ok: true });
		expect(state.subscribed).toBe(true);
	});

	it("leaves the browser unsubscribed when the server did not", async () => {
		const state = browser(new Response("{}", { status: 500 }));
		expect(await turnOnPush("AQID")).toEqual({ ok: false, reason: "failed" });
		expect(state.subscribed).toBe(false);
	});
});

describe("shownPushStatus", () => {
	it("is on only while the server knows a browser", () => {
		expect(shownPushStatus("on", 0)).toBe("off");
		expect(shownPushStatus("on", 1)).toBe("on");
		expect(shownPushStatus("blocked", 0)).toBe("blocked");
	});
});

describe("serverKnowsBrowser", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	it("is false only when the server says so", async () => {
		const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
		const asked: [string, unknown][] = [];
		let response = Response.json({ known: false });
		globalThis.fetch = ((url: string, init: RequestInit) => {
			asked.push([url, init.body]);
			return Promise.resolve(response);
		}) as unknown as typeof fetch;

		expect(await serverKnowsBrowser(endpoint)).toBe(false);
		// The endpoint is a secret address and stays out of the URL.
		expect(asked[0]?.[0]).toEndWith("/api/alerts/push/subscriptions/check");
		expect(asked[0]?.[1]).toBe(JSON.stringify({ endpoint }));

		response = Response.json({ known: true });
		expect(await serverKnowsBrowser(endpoint)).toBe(true);
		response = new Response("{}", { status: 404 });
		expect(await serverKnowsBrowser(endpoint)).toBe(true);
	});
});

describe("loadMyAlerts", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	function answer(status: number, body: unknown = {}) {
		globalThis.fetch = (() =>
			Promise.resolve(
				new Response(JSON.stringify(body), { status })
			)) as unknown as typeof fetch;
	}

	it("tells alerts switched off (404) apart from a failed read", async () => {
		answer(404, { error: "Not found" });
		expect(await loadMyAlerts()).toBe("off");
		answer(500);
		expect(await loadMyAlerts()).toBeNull();
		globalThis.fetch = (() =>
			Promise.reject(new Error("network"))) as unknown as typeof fetch;
		expect(await loadMyAlerts()).toBeNull();
	});

	it("reads the settings when alerts are on", async () => {
		const value = {
			email: null,
			push: PUSH,
			telegram: null,
			types: ["reply"],
		};
		answer(200, value);
		expect(await loadMyAlerts()).toEqual(value);
	});
});
