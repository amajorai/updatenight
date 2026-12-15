import { describe, expect, it, mock } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadServiceWorker } from "./sw-harness";

const ORIGIN = "https://updatenight.test";
const SOURCE = readFileSync(
	join(import.meta.dir, "../../../public/sw-push.js"),
	"utf8"
);

interface Payload {
	body: string;
	tag: string;
	title: string;
	url: string;
}

interface PushApi {
	readPushPayload(raw: string | null): Payload;
	safeAlertUrl(value: unknown, origin: string): string;
}

type Listener = (event: Record<string, unknown>) => void;

function loadWorker(windows: { focus: () => unknown; url: string }[] = []) {
	const listeners = new Map<string, Listener>();
	const fakeSelf = {
		__unPush: undefined as PushApi | undefined,
		addEventListener: (type: string, listener: Listener) => {
			listeners.set(type, listener);
		},
		clients: {
			matchAll: mock(async () => windows),
			openWindow: mock(async (_url: string) => null),
		},
		location: { origin: ORIGIN },
		registration: {
			showNotification: mock(
				async (_title: string, _options: Record<string, unknown>) => undefined
			),
		},
	};
	new Function("self", SOURCE)(fakeSelf);
	const api = fakeSelf.__unPush;
	if (!api) {
		throw new Error("sw-push.js did not load");
	}
	async function dispatch(type: string, event: Record<string, unknown>) {
		const waits: Promise<unknown>[] = [];
		listeners.get(type)?.({
			...event,
			waitUntil: (work: Promise<unknown>) => waits.push(work),
		});
		await Promise.all(waits);
	}
	return { api, dispatch, self: fakeSelf };
}

describe("sw-push readPushPayload", () => {
	const { api } = loadWorker();

	it("reads the alert the server sends", () => {
		expect(
			api.readPushPayload(
				JSON.stringify({
					body: "Nice post",
					tag: "reply-p1",
					title: "Ada replied to you",
					url: "/posts/p1",
				})
			)
		).toEqual({
			body: "Nice post",
			tag: "reply-p1",
			title: "Ada replied to you",
			url: "/posts/p1",
		});
	});

	it("falls back on a message it can not read", () => {
		const fallback = {
			body: "",
			tag: "update-night",
			title: "Update Night",
			url: "/",
		};
		expect(api.readPushPayload(null)).toEqual(fallback);
		expect(api.readPushPayload("{not json")).toEqual(fallback);
		expect(api.readPushPayload('"text"')).toEqual(fallback);
		expect(api.readPushPayload(JSON.stringify({ title: 5 }))).toEqual(fallback);
	});

	it("cuts long words", () => {
		const payload = api.readPushPayload(
			JSON.stringify({ body: "b".repeat(900), title: "t".repeat(900) })
		);
		expect(payload.title).toHaveLength(120);
		expect(payload.body).toHaveLength(300);
	});
});

describe("sw-push safeAlertUrl", () => {
	const { api } = loadWorker();

	it("keeps paths on the site and sends anything else home", () => {
		expect(api.safeAlertUrl("/posts/p1", ORIGIN)).toBe(`${ORIGIN}/posts/p1`);
		expect(api.safeAlertUrl(`${ORIGIN}/people/ada`, ORIGIN)).toBe(
			`${ORIGIN}/people/ada`
		);
		for (const bad of [
			"https://evil.example/x",
			"//evil.example/x",
			"javascript:alert(1)",
			42,
			undefined,
		]) {
			expect(api.safeAlertUrl(bad, ORIGIN)).toBe(`${ORIGIN}/`);
		}
	});
});

describe("sw-push events", () => {
	it("shows the alert of a push", async () => {
		const { dispatch, self } = loadWorker();
		await dispatch("push", {
			data: {
				text: () =>
					JSON.stringify({
						body: "Hi",
						tag: "reply-p1",
						title: "Ada replied to you",
						url: "/posts/p1",
					}),
			},
		});
		expect(self.registration.showNotification).toHaveBeenCalledWith(
			"Ada replied to you",
			{
				badge: "/favicon-96x96.png",
				body: "Hi",
				data: { url: "/posts/p1" },
				icon: "/web-app-manifest-192x192.png",
				tag: "reply-p1",
			}
		);
	});

	it("opens the page of a clicked alert, or focuses it when open", async () => {
		const close = mock(() => undefined);
		const fresh = loadWorker();
		await fresh.dispatch("notificationclick", {
			notification: { close, data: { url: "https://evil.example/" } },
		});
		expect(close).toHaveBeenCalled();
		expect(fresh.self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`);

		const focus = mock(() => undefined);
		const open = loadWorker([{ focus, url: `${ORIGIN}/posts/p1` }]);
		await open.dispatch("notificationclick", {
			notification: { close, data: { url: "/posts/p1" } },
		});
		expect(focus).toHaveBeenCalled();
		expect(open.self.clients.openWindow).not.toHaveBeenCalled();
	});
});

describe("sw.js and the alerts part", () => {
	it("loads public/sw-push.js", () => {
		const urls: string[] = [];
		loadServiceWorker({ importScripts: (url) => urls.push(url) });
		expect(urls).toEqual(["/sw-push.js"]);
	});

	it("still installs and serves offline when the alerts part fails to load", async () => {
		const worker = loadServiceWorker({
			importScripts: () => {
				throw new Error("NetworkError");
			},
		});
		await worker.dispatchLifecycle("install");
		await worker.dispatchLifecycle("activate");
		expect(worker.claimed()).toBe(true);
		expect(worker.api.VERSION).toBe("v1");
	});
});
