// A browser that gets push alerts, for the unit tests of apps/web.
//
// Call subscribedBrowser() once at the top of a test file: every test starts
// with a browser that is subscribed, and the real globals are put back after.

import { afterEach, beforeEach } from "bun:test";

const ENDPOINT = "https://push.example/1";

export function subscribedBrowser() {
	const state = {
		/** Where the page was sent, in order. */
		opened: [] as string[],
		/** The browser refuses to unsubscribe. */
		stuck: false,
		subscribed: true,
	};
	const subscription = {
		endpoint: ENDPOINT,
		toJSON: () => ({ endpoint: ENDPOINT }),
		unsubscribe: () => {
			if (state.stuck) {
				return Promise.reject(new Error("stuck"));
			}
			state.subscribed = false;
			return Promise.resolve(true);
		},
	};
	const registration = {
		pushManager: {
			getSubscription: () =>
				Promise.resolve(state.subscribed ? subscription : null),
		},
	};
	const page = {
		location: {
			assign: (url: string) => state.opened.push(url),
			origin: "https://example.test",
		},
		Notification: {},
		PushManager: {},
	};
	const stubs = [
		{ name: "window", target: globalThis, value: page },
		{
			name: "serviceWorker",
			target: navigator,
			value: { getRegistration: () => Promise.resolve(registration) },
		},
	].map((stub) => ({
		...stub,
		before: Object.getOwnPropertyDescriptor(stub.target, stub.name),
	}));

	beforeEach(() => {
		Object.assign(state, { opened: [], stuck: false, subscribed: true });
		for (const { name, target, value } of stubs) {
			Object.defineProperty(target, name, { configurable: true, value });
		}
	});
	afterEach(() => {
		for (const { before, name, target } of stubs) {
			if (before) {
				Object.defineProperty(target, name, before);
			} else {
				Reflect.deleteProperty(target, name);
			}
		}
	});
	return state;
}
