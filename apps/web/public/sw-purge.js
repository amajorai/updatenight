/*
 * The offline worker's purge of everything bound to one visitor. Loaded by
 * sw.js.
 */
(() => {
	const {
		USER_CACHES,
		USER_DATABASES,
		DATABASE_DELETE_TIMEOUT_MS,
		isValidUserId,
		shared,
		enqueue,
		settle,
		readMeta,
		writeMeta,
		broadcast,
		refreshOfflineSoon,
	} = self.__un;

	function deleteDatabase(name) {
		return new Promise((resolve) => {
			if (typeof indexedDB === "undefined") {
				resolve(false);
				return;
			}
			const timer = setTimeout(
				() => resolve(false),
				DATABASE_DELETE_TIMEOUT_MS
			);
			const finish = (ok) => {
				clearTimeout(timer);
				resolve(ok);
			};
			try {
				const request = indexedDB.deleteDatabase(name);
				request.onsuccess = () => finish(true);
				request.onerror = () => finish(false);
			} catch {
				finish(false);
			}
		});
	}

	/**
	 * Deletes un-pages, un-data, the stored user hash and the outbox. The pages
	 * are told before the database is deleted, so they can close it.
	 */
	async function deleteUserData(reason) {
		shared.userEpoch += 1;
		await Promise.all(USER_CACHES.map((name) => caches.delete(name)));
		await writeMeta("user", null);
		await broadcast({ type: "un:purged", reason });
		await Promise.all(USER_DATABASES.map((name) => deleteDatabase(name)));
		refreshOfflineSoon();
		return true;
	}

	/**
	 * Asks for a purge. The epoch is raised here, at once, so that a running
	 * warm-up stops and no answer that is under way is stored. The deletion
	 * itself waits only for an earlier purge or session report.
	 */
	function requestPurge(reason) {
		shared.userEpoch += 1;
		return enqueue(() => deleteUserData(reason));
	}

	async function hashUserId(userId) {
		if (userId === null) {
			return "signed-out";
		}
		const bytes = new TextEncoder().encode(`un-user:${userId}`);
		const digest = await crypto.subtle.digest("SHA-256", bytes);
		return [...new Uint8Array(digest)]
			.map((byte) => byte.toString(16).padStart(2, "0"))
			.join("");
	}

	/**
	 * The page reports who is signed in. A different user than the stored one
	 * (or no stored one) purges first. Only the hash of the id is kept.
	 */
	async function applySession(userId) {
		if (!isValidUserId(userId)) {
			return false;
		}
		const hash = await hashUserId(userId);
		const stored = await readMeta("user");
		if (stored === hash) {
			return false;
		}
		await deleteUserData("session");
		await writeMeta("user", hash);
		return true;
	}

	/**
	 * An auth request passes: purge before it and again once it has answered,
	 * whatever the answer is.
	 */
	async function purgeAroundAuth(answer) {
		await requestPurge("auth-request");
		await settle(answer);
		await requestPurge("auth-request");
	}

	Object.assign(self.__un, {
		requestPurge,
		hashUserId,
		applySession,
		purgeAroundAuth,
	});
})();
