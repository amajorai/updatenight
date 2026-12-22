import { afterEach, describe, expect, it } from "bun:test";
import {
	applicationServerKey,
	loadMyAlerts,
	needsHomeScreen,
	readMyAlerts,
} from "./alerts";

const ALL_ON = { digest: true, follow: true, following: true, reply: true };
const TELEGRAM = {
	bot: "UpdateNightBot",
	linked: true,
	linkedName: "@ada",
	types: { ...ALL_ON, follow: false },
};
const PUSH = { devices: 2, publicKey: "BKey", types: ALL_ON };

describe("readMyAlerts", () => {
	it("reads both channels", () => {
		const value = {
			push: PUSH,
			telegram: TELEGRAM,
			types: ["reply", "follow"],
		};
		expect(readMyAlerts(value)).toEqual(value);
	});

	it("reads one channel and keeps known kinds only", () => {
		expect(
			readMyAlerts({ push: null, telegram: TELEGRAM, types: ["reply", "x"] })
		).toEqual({ push: null, telegram: TELEGRAM, types: ["reply"] });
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
				telegram: { ...TELEGRAM, types: { reply: true } },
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
		const value = { push: PUSH, telegram: null, types: ["reply"] };
		answer(200, value);
		expect(await loadMyAlerts()).toEqual(value);
	});
});
