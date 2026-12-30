import { afterEach, expect, test } from "bun:test";
import { registerServiceWorker } from "./register";

const kept = {
	document: Object.getOwnPropertyDescriptor(globalThis, "document"),
	navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
};

afterEach(() => {
	for (const [name, before] of Object.entries(kept)) {
		if (before) {
			Object.defineProperty(globalThis, name, before);
		} else {
			Reflect.deleteProperty(globalThis, name);
		}
	}
});

/** A worker that installs while the page already has a controller. */
async function offersAfterInstall(active: object | null): Promise<number> {
	const installing = Object.assign(new EventTarget(), { state: "installing" });
	const registration = Object.assign(new EventTarget(), {
		active,
		installing,
		waiting: null,
	});
	const serviceWorker = Object.assign(new EventTarget(), {
		controller: {},
		register: () => Promise.resolve(registration),
	});
	Object.defineProperty(globalThis, "navigator", {
		configurable: true,
		value: { onLine: true, serviceWorker },
	});
	Object.defineProperty(globalThis, "document", {
		configurable: true,
		value: new EventTarget(),
	});
	let offers = 0;
	await registerServiceWorker("http://localhost:3000", {
		onUpdateReady: () => {
			offers += 1;
		},
	});
	registration.dispatchEvent(new Event("updatefound"));
	installing.state = "installed";
	installing.dispatchEvent(new Event("statechange"));
	return offers;
}

test("a first visit is not told that a new version is ready", async () => {
	expect(await offersAfterInstall(null)).toBe(0);
});

test("a new worker beside an older one is offered", async () => {
	expect(await offersAfterInstall({ state: "activated" })).toBe(1);
});
