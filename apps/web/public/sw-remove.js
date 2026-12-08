// A service worker that removes itself. It is not registered by the app.
//
// After the app moves to a new address, the old address (app.updatenight.com)
// answers every page with a redirect, but browsers that installed the offline
// worker (public/sw.js) still ask the old address for /sw.js to look for an
// update. The old address answers that one request with this file instead
// (DEPLOYMENT.md, "Moving the site address"). The browser installs it as an
// update of the offline worker; it takes over at once, deletes every cache
// and the offline databases of the old address, unregisters itself, and
// reloads the open pages of the old address, which then follow the redirect.
//
// It has no fetch handler, so while it runs every request goes to the network.

/* The offline worker's IndexedDB databases (OUTBOX_DATABASE and
   CATALOG_DATABASE in src/lib/offline/config.ts). */
const OFFLINE_DATABASES = ["un-outbox", "un-catalog"];

function deleteDatabase(name) {
	return new Promise((resolve) => {
		try {
			const request = indexedDB.deleteDatabase(name);
			request.onsuccess = () => resolve();
			request.onerror = () => resolve();
			request.onblocked = () => resolve();
		} catch {
			resolve();
		}
	});
}

async function removeEverything() {
	const names = await caches.keys();
	await Promise.all(names.map((name) => caches.delete(name)));
	if (typeof indexedDB !== "undefined") {
		await Promise.all(OFFLINE_DATABASES.map(deleteDatabase));
	}
	await self.registration.unregister();
	const windows = await self.clients.matchAll({ type: "window" });
	await Promise.all(
		windows.map((client) => client.navigate(client.url).catch(() => null))
	);
}

self.addEventListener("install", (event) => {
	// Replace the offline worker now, without waiting for its pages to close.
	event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
	event.waitUntil(removeEverything().catch(() => undefined));
});
