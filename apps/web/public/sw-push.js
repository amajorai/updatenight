/*
 * Update Night alerts in the service worker. Plain JavaScript, loaded by
 * sw.js with importScripts, so it shares the worker's global scope: all of
 * it sits in one function and only `self.__unPush` (for the tests) leaks.
 *
 * push                    shows the alert the server sent (JSON: title, body, url, tag)
 * notificationclick       opens the alert's page, on this site only
 * pushsubscriptionchange  hands the browser's new subscription to the server
 *
 * Loaded in `bun test` with a fake `self` (src/lib/offline/sw-push.test.ts).
 */
(() => {
	const ICON = "/web-app-manifest-192x192.png";
	const BADGE = "/favicon-96x96.png";
	const TITLE_MAX = 120;
	const BODY_MAX = 300;
	const TAG_MAX = 120;
	const FALLBACK = {
		body: "",
		tag: "update-night",
		title: "Update Night",
		url: "/",
	};

	function text(value, max) {
		return typeof value === "string" ? value.trim().slice(0, max) : "";
	}

	/** The alert in a push message; the fallback when it can not be read. */
	function readPushPayload(raw) {
		let value = null;
		try {
			value = typeof raw === "string" ? JSON.parse(raw) : null;
		} catch {
			value = null;
		}
		if (!value || typeof value !== "object") {
			return { ...FALLBACK };
		}
		return {
			body: text(value.body, BODY_MAX),
			tag: text(value.tag, TAG_MAX) || FALLBACK.tag,
			title: text(value.title, TITLE_MAX) || FALLBACK.title,
			url: typeof value.url === "string" ? value.url : "/",
		};
	}

	/** An address on this site; anything else becomes its home page. */
	function safeAlertUrl(value, origin) {
		try {
			const url = new URL(typeof value === "string" ? value : "/", origin);
			if (url.origin === origin) {
				return url.href;
			}
		} catch {
			// Not an address: the home page below.
		}
		return new URL("/", origin).href;
	}

	function showAlert(raw) {
		const payload = readPushPayload(raw);
		return self.registration.showNotification(payload.title, {
			badge: BADGE,
			body: payload.body,
			data: { url: payload.url },
			icon: ICON,
			tag: payload.tag,
		});
	}

	async function openAlert(url) {
		const windows = await self.clients.matchAll({
			includeUncontrolled: true,
			type: "window",
		});
		const open = windows.find((client) => client.url === url);
		if (open) {
			return open.focus();
		}
		return self.clients.openWindow(url);
	}

	/** The old subscription's key, as bytes for PushManager.subscribe. */
	function keyBytes(buffer) {
		return buffer ? new Uint8Array(buffer) : null;
	}

	async function renewSubscription(event) {
		const options = event.oldSubscription?.options;
		const key = keyBytes(options?.applicationServerKey);
		const next =
			event.newSubscription ??
			(key
				? await self.registration.pushManager.subscribe({
						applicationServerKey: key,
						userVisibleOnly: true,
					})
				: null);
		if (!next) {
			return;
		}
		await fetch("/api/alerts/push/subscriptions", {
			body: JSON.stringify(next.toJSON()),
			credentials: "include",
			headers: { "Content-Type": "application/json" },
			method: "POST",
		});
	}

	self.addEventListener("push", (event) => {
		const raw = event.data ? event.data.text() : null;
		event.waitUntil(showAlert(raw));
	});

	self.addEventListener("notificationclick", (event) => {
		event.notification.close();
		const origin = self.location.origin;
		const url = safeAlertUrl(event.notification.data?.url, origin);
		event.waitUntil(openAlert(url));
	});

	self.addEventListener("pushsubscriptionchange", (event) => {
		event.waitUntil(renewSubscription(event).catch(() => undefined));
	});

	// Read by the unit tests only.
	self.__unPush = { readPushPayload, safeAlertUrl };
})();
