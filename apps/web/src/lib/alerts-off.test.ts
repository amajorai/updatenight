import { describe, expect, it } from "bun:test";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { subscribedBrowser } from "@/src/testing/subscribed-browser";
import { signOutWithAlerts, turnOffPush } from "./alerts";

// The ways alerts end in a browser: "Turn off here" and a sign-out.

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
const ALERTS = {
	email: null,
	push: { devices: 0, publicKey: "BKey", types: ALL_ON },
	telegram: null,
	types: [],
};
const api = fakeFetch();
const browser = subscribedBrowser();

const online = () => api.answer(() => Response.json(ALERTS));
const offline = () =>
	api.answer(() => {
		throw new TypeError("network");
	});
const methods = () => api.calls.map(({ init }) => init?.method);

describe("turnOffPush", () => {
	it("unsubscribes the browser and tells the server", async () => {
		online();
		expect(await turnOffPush()).toEqual({ alerts: ALERTS, off: true });
		expect(browser.subscribed).toBe(false);
		expect(methods()).toEqual(["DELETE"]);
	});

	it("worked without a connection, as the browser is unsubscribed", async () => {
		offline();
		expect(await turnOffPush()).toEqual({ alerts: null, off: true });
		expect(browser.subscribed).toBe(false);
	});

	it("failed when neither the browser nor the server ended them", async () => {
		browser.stuck = true;
		offline();
		expect(await turnOffPush()).toEqual({ alerts: null, off: false });
		online();
		expect(await turnOffPush()).toEqual({ alerts: ALERTS, off: true });
	});
});

describe("signOutWithAlerts", () => {
	it("tells the server while the member is still signed in", async () => {
		online();
		let before: unknown[] = [];
		const signedOut = await signOutWithAlerts(() => {
			before = methods();
			return Promise.resolve(true);
		});
		expect(signedOut).toBe(true);
		expect(before).toEqual(["DELETE"]);
		expect(methods()).toEqual(["DELETE"]);
		expect(browser.subscribed).toBe(false);
	});

	it("keeps the alerts on when the sign-out fails", async () => {
		online();
		expect(await signOutWithAlerts(() => Promise.resolve(false))).toBe(false);
		expect(browser.subscribed).toBe(true);
		expect(methods()).toEqual(["DELETE", "POST"]);

		const lost = signOutWithAlerts(() => Promise.reject(new Error("network")));
		await expect(lost).rejects.toThrow("network");
		expect(browser.subscribed).toBe(true);
	});

	it("ends the alerts in the browser when the server did not hear it", async () => {
		offline();
		expect(await signOutWithAlerts(() => Promise.resolve(true))).toBe(true);
		expect(browser.subscribed).toBe(false);
	});

	it("only signs out in a browser without alerts", async () => {
		browser.subscribed = false;
		online();
		expect(await signOutWithAlerts(() => Promise.resolve(true))).toBe(true);
		expect(methods()).toEqual([]);
	});
});
