import { OUTBOX_DATABASE, USER_CACHES } from "./config";

/** One URL the worker should fetch and keep. The worker checks every item. */
export interface WarmItem {
	kind: "page" | "saved" | "data" | "asset";
	url: string;
}

export type WorkerMessage =
	| { type: "un:purge-user" }
	| { type: "un:session"; userId: string | null }
	| { type: "un:skip-waiting" }
	| { type: "un:status" }
	| { type: "un:warm"; items: WarmItem[] };

/** What the worker tells the pages. */
export type WorkerEvent =
	| { type: "un:network"; ok: boolean }
	| { type: "un:purged"; reason: string };

export interface WorkerReply {
	ok: boolean;
	result?: unknown;
}

const REPLY_TIMEOUT_MS = 3000;
const PURGE_TIMEOUT_MS = 2500;
const DATABASE_TIMEOUT_MS = 2000;

function hasServiceWorker(): boolean {
	return typeof navigator !== "undefined" && "serviceWorker" in navigator;
}

async function activeWorker(): Promise<ServiceWorker | null> {
	if (!hasServiceWorker()) {
		return null;
	}
	if (navigator.serviceWorker.controller) {
		return navigator.serviceWorker.controller;
	}
	const registration = await navigator.serviceWorker.getRegistration("/");
	return registration?.active ?? null;
}

/**
 * Sends one message to the worker and waits for its reply. Resolves to null
 * when there is no worker or it does not answer in time. Never rejects.
 */
export async function sendToWorker(
	message: WorkerMessage,
	timeoutMs = REPLY_TIMEOUT_MS
): Promise<WorkerReply | null> {
	try {
		const worker = await activeWorker();
		if (!worker) {
			return null;
		}
		return await new Promise<WorkerReply | null>((resolve) => {
			const channel = new MessageChannel();
			const timer = setTimeout(() => resolve(null), timeoutMs);
			channel.port1.onmessage = (event: MessageEvent<WorkerReply>) => {
				clearTimeout(timer);
				resolve(event.data ?? null);
			};
			worker.postMessage(message, [channel.port2]);
		});
	} catch {
		return null;
	}
}

function isWorkerEvent(data: unknown): data is WorkerEvent {
	if (!data || typeof data !== "object") {
		return false;
	}
	const type = (data as { type?: unknown }).type;
	return type === "un:network" || type === "un:purged";
}

/** Listens to what the worker tells the pages. Returns the unsubscribe function. */
export function subscribeWorkerEvents(
	listener: (event: WorkerEvent) => void
): () => void {
	if (!hasServiceWorker()) {
		return () => undefined;
	}
	const handler = (event: MessageEvent) => {
		if (isWorkerEvent(event.data)) {
			listener(event.data);
		}
	};
	navigator.serviceWorker.addEventListener("message", handler);
	return () => navigator.serviceWorker.removeEventListener("message", handler);
}

export interface PurgeDeps {
	deleteCaches: (names: readonly string[]) => Promise<void>;
	deleteDatabase: (name: string) => Promise<void>;
	send: (
		message: WorkerMessage,
		timeoutMs: number
	) => Promise<WorkerReply | null>;
}

async function deleteCachesInPage(names: readonly string[]): Promise<void> {
	if (typeof caches === "undefined") {
		return;
	}
	await Promise.all(names.map((name) => caches.delete(name)));
}

function deleteDatabaseInPage(name: string): Promise<void> {
	return new Promise((resolve) => {
		if (typeof indexedDB === "undefined") {
			resolve();
			return;
		}
		const timer = setTimeout(resolve, DATABASE_TIMEOUT_MS);
		const done = () => {
			clearTimeout(timer);
			resolve();
		};
		try {
			const request = indexedDB.deleteDatabase(name);
			request.onsuccess = done;
			request.onerror = done;
		} catch {
			done();
		}
	});
}

const browserDeps: PurgeDeps = {
	deleteCaches: deleteCachesInPage,
	deleteDatabase: deleteDatabaseInPage,
	send: sendToWorker,
};

/**
 * Deletes everything that is bound to the signed-in visitor: the un-pages and
 * un-data caches and the save outbox. The worker does it (and stops storing
 * answers that are under way). When no worker answers, the page deletes the
 * same things itself. Never rejects. Returns who did the purge.
 */
export async function purgeUserDataWith(
	deps: PurgeDeps
): Promise<"page" | "worker"> {
	let reply: WorkerReply | null = null;
	try {
		reply = await deps.send({ type: "un:purge-user" }, PURGE_TIMEOUT_MS);
	} catch {
		reply = null;
	}
	if (reply?.ok) {
		return "worker";
	}
	await deps.deleteCaches(USER_CACHES).catch(() => undefined);
	await deps.deleteDatabase(OUTBOX_DATABASE).catch(() => undefined);
	return "page";
}

/** Call before and after sign-out, and after a successful sign-in or sign-up. */
export function purgeUserData(): Promise<"page" | "worker"> {
	return purgeUserDataWith(browserDeps);
}

/**
 * Tells the worker who is signed in (null for signed out). Resolves to true
 * when the worker purged the user scoped data because the user changed.
 */
export async function reportSession(userId: string | null): Promise<boolean> {
	const reply = await sendToWorker({ type: "un:session", userId });
	return reply?.ok === true && reply.result === true;
}
