/**
 * Saves and unsaves made without a connection. They wait in the IndexedDB
 * database un-outbox and are sent, in order, when the connection is back.
 *
 * Every action carries the hash of the user it belongs to. The service worker
 * deletes the whole database when the signed-in user changes or signs out, and
 * the replay drops any action of another user it still finds. The replay also
 * asks before every send whether that user is still the one signed in, and
 * sends nothing more when not.
 *
 * The rules are pure functions (tested in outbox.test.ts). The storage and
 * the sender are passed in, so the same code runs in the browser and in tests.
 */
import { CACHE_PREFIX, OUTBOX_DATABASE, SW_VERSION } from "./config";

export type OutboxKind = "save" | "unsave";

export interface OutboxAction {
	action: OutboxKind;
	/** Milliseconds since 1970, when the visitor pressed the button. */
	createdAt: number;
	entryId: string;
	/** Set by the database. */
	id?: number;
	userHash: string;
}

/** What one send attempt came to. */
export type SendResult =
	| { type: "done" }
	/** The server said no (a 4xx answer). Trying again will not help. */
	| { status: number; type: "rejected" }
	/** No connection or a server fault. Keep the action and try later. */
	| { type: "retry" };

export interface ReplayReport {
	/** Given up on: too old. */
	expired: OutboxAction[];
	/** Dropped without sending: they belong to another user. */
	foreign: number;
	/** Given up on: the server said no. */
	rejected: { action: OutboxAction; status: number }[];
	/** Sent and accepted. */
	synced: OutboxAction[];
	/** Still waiting, because the connection failed again. */
	waiting: number;
}

/**
 * The hash the service worker keeps for a user id (hashUserId in
 * public/sw-purge.js; outbox.test.ts compares the two). The page uses it to check
 * that a waiting action belongs to the visitor who is signed in right now.
 */
export async function hashUserId(userId: string): Promise<string> {
	const bytes = new TextEncoder().encode(`un-user:${userId}`);
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

export interface OutboxStore {
	add(action: OutboxAction): Promise<void>;
	all(): Promise<OutboxAction[]>;
	remove(ids: number[]): Promise<void>;
}

export const OUTBOX_MAX_AGE_MS = 7 * 86_400_000;
export const OUTBOX_LIMIT = 500;
export const WILL_SYNC_NOTICE = "Will sync when you're back online";
const USER_HASH_PATTERN = /^[0-9a-f]{64}$/;
const API_STATUS_PATTERN = /API error (\d{3})/;
const STORE = "actions";

function byTime(a: OutboxAction, b: OutboxAction): number {
	return a.createdAt - b.createdAt || (a.id ?? 0) - (b.id ?? 0);
}

/**
 * Folds the list to at most one action per entry. A later action that undoes
 * an earlier one takes both out (save then unsave, or unsave then save, leaves
 * nothing to send). The same action twice counts once. The order of what is
 * left is the order in which the visitor did it.
 */
export function mergeOutbox(actions: readonly OutboxAction[]): OutboxAction[] {
	const kept = new Map<string, OutboxAction>();
	for (const action of actions.toSorted(byTime)) {
		const earlier = kept.get(action.entryId);
		if (!earlier) {
			kept.set(action.entryId, action);
		} else if (earlier.action !== action.action) {
			kept.delete(action.entryId);
		}
	}
	return [...kept.values()].sort(byTime);
}

/** The ids that mergeOutbox took out, so the database can drop them. */
export function mergedAwayIds(actions: readonly OutboxAction[]): number[] {
	const keep = new Set(mergeOutbox(actions).map((action) => action.id));
	return actions
		.filter((action) => action.id !== undefined && !keep.has(action.id))
		.map((action) => action.id as number);
}

export function isExpired(action: OutboxAction, now: number): boolean {
	return now - action.createdAt > OUTBOX_MAX_AGE_MS;
}

/** The action that waits for one entry, after merging. */
export function pendingFor(
	actions: readonly OutboxAction[],
	entryId: string,
	userHash: string | null
): OutboxKind | null {
	if (!userHash) {
		return null;
	}
	const own = actions.filter((action) => action.userHash === userHash);
	return (
		mergeOutbox(own).find((action) => action.entryId === entryId)?.action ??
		null
	);
}

/** Turns an error of the API helper into the result of a send attempt. */
export function classifySendError(
	action: OutboxKind,
	error: unknown
): SendResult {
	const message = error instanceof Error ? error.message : "";
	const status = Number(API_STATUS_PATTERN.exec(message)?.[1] ?? 0);
	if (status === 404 && action === "unsave") {
		// It is not saved any more, which is what the visitor wanted.
		return { type: "done" };
	}
	if (status === 409 && action === "save") {
		// It is saved already.
		return { type: "done" };
	}
	if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
		return { status, type: "rejected" };
	}
	return { type: "retry" };
}

/**
 * Sends what waits, oldest first. Stops at the first action that fails for
 * lack of a connection, so the order holds for the next try. Never rejects.
 */
export async function replayOutboxWith(deps: {
	/**
	 * Asked before every send. False means the signed-in user changed (or it
	 * can not be told): nothing more is sent and what waits is left alone, the
	 * purge of the worker takes it away.
	 */
	isCurrentUser?: () => Promise<boolean>;
	now: number;
	send: (action: OutboxAction) => Promise<SendResult>;
	store: OutboxStore;
	userHash: string | null;
}): Promise<ReplayReport> {
	const report: ReplayReport = {
		expired: [],
		foreign: 0,
		rejected: [],
		synced: [],
		waiting: 0,
	};
	let all: OutboxAction[];
	try {
		all = await deps.store.all();
	} catch {
		return report;
	}
	const idsOf = (list: readonly OutboxAction[]) =>
		list.flatMap((action) => (action.id === undefined ? [] : [action.id]));

	const foreign = all.filter((action) => action.userHash !== deps.userHash);
	report.foreign = foreign.length;
	const own = all.filter((action) => action.userHash === deps.userHash);
	const queue = mergeOutbox(own);
	const drop = [...idsOf(foreign), ...mergedAwayIds(own)];
	await deps.store.remove(drop).catch(() => undefined);
	if (!deps.userHash) {
		return report;
	}

	for (const [index, action] of queue.entries()) {
		if (isExpired(action, deps.now)) {
			report.expired.push(action);
			await deps.store.remove(idsOf([action])).catch(() => undefined);
			continue;
		}
		const current = deps.isCurrentUser
			? await deps.isCurrentUser().catch(() => false)
			: true;
		if (!current) {
			report.waiting = queue.length - index;
			break;
		}
		let result: SendResult;
		try {
			result = await deps.send(action);
		} catch {
			result = { type: "retry" };
		}
		if (result.type === "retry") {
			report.waiting = queue.length - index;
			break;
		}
		if (result.type === "done") {
			report.synced.push(action);
		} else {
			report.rejected.push({ action, status: result.status });
		}
		await deps.store.remove(idsOf([action])).catch(() => undefined);
	}
	return report;
}

/** One sentence for the visitor about what was not synced, or null. */
export function describeNotSynced(report: ReplayReport): string | null {
	const lost = report.expired.length + report.rejected.length;
	if (lost === 0) {
		return null;
	}
	const what = lost === 1 ? "1 change" : `${lost} changes`;
	const reasons: string[] = [];
	if (report.rejected.some((item) => item.status === 402)) {
		reasons.push("your plan has reached its save limit");
	}
	if (report.rejected.some((item) => item.status === 401)) {
		reasons.push("you are signed out");
	}
	if (report.rejected.some((item) => ![401, 402].includes(item.status))) {
		reasons.push("the server did not accept it");
	}
	if (report.expired.length > 0) {
		reasons.push("it waited longer than 7 days");
	}
	return `${what} to your saved items could not be synced: ${reasons.join(", ")}.`;
}

// ---------------------------------------------------------------------------
// Browser side: IndexedDB, the stored user hash, change listeners
// ---------------------------------------------------------------------------

function openDatabase(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(OUTBOX_DATABASE, 1);
		request.onupgradeneeded = () => {
			request.result.createObjectStore(STORE, {
				autoIncrement: true,
				keyPath: "id",
			});
		};
		request.onerror = () => reject(request.error);
		request.onblocked = () => reject(new Error("outbox is blocked"));
		request.onsuccess = () => {
			const db = request.result;
			// The worker deletes the database on a purge: never stand in its way.
			db.onversionchange = () => db.close();
			resolve(db);
		};
	});
}

async function withStore<T>(
	mode: IDBTransactionMode,
	run: (store: IDBObjectStore) => IDBRequest<T> | null
): Promise<T | undefined> {
	const db = await openDatabase();
	try {
		return await new Promise<T | undefined>((resolve, reject) => {
			const tx = db.transaction(STORE, mode);
			const request = run(tx.objectStore(STORE));
			tx.oncomplete = () => resolve(request?.result);
			tx.onerror = () => reject(tx.error);
			tx.onabort = () => reject(tx.error);
		});
	} finally {
		db.close();
	}
}

export const browserOutboxStore: OutboxStore = {
	async add(action) {
		await withStore("readwrite", (store) => store.add(action));
	},
	async all() {
		if (typeof indexedDB === "undefined") {
			return [];
		}
		const rows = await withStore<OutboxAction[]>("readonly", (store) =>
			store.getAll()
		);
		return rows ?? [];
	},
	async remove(ids) {
		if (ids.length === 0) {
			return;
		}
		await withStore("readwrite", (store) => {
			for (const id of ids) {
				store.delete(id);
			}
			return null;
		});
	},
};

/**
 * The hash of the signed-in user as the service worker stored it. Null when
 * nobody is signed in, when it is not known, or when there is no worker.
 */
export async function readUserHash(): Promise<string | null> {
	try {
		if (typeof caches === "undefined") {
			return null;
		}
		const cache = await caches.open(`${CACHE_PREFIX}meta-${SW_VERSION}`);
		const hit = await cache.match(`${location.origin}/__un/meta/user`);
		const value = hit ? await hit.text() : "";
		return USER_HASH_PATTERN.test(value) ? value : null;
	} catch {
		return null;
	}
}

const listeners = new Set<() => void>();
let snapshot: Promise<Map<string, OutboxKind>> | null = null;

async function loadSnapshot(): Promise<Map<string, OutboxKind>> {
	const map = new Map<string, OutboxKind>();
	try {
		if (typeof indexedDB === "undefined") {
			return map;
		}
		// Do not create the database only to find it empty.
		if (indexedDB.databases) {
			const list = await indexedDB.databases();
			if (!list.some((db) => db.name === OUTBOX_DATABASE)) {
				return map;
			}
		}
		const waiting = await browserOutboxStore.all();
		if (waiting.length === 0) {
			return map;
		}
		const userHash = await readUserHash();
		const own = waiting.filter((action) => action.userHash === userHash);
		for (const action of mergeOutbox(own)) {
			map.set(action.entryId, action.action);
		}
	} catch {
		// No storage: nothing waits.
	}
	return map;
}

/**
 * What waits per entry for the signed-in user. Read once and shared by all
 * save buttons of a page, read again after the outbox changed.
 */
export function pendingSnapshot(): Promise<Map<string, OutboxKind>> {
	snapshot ??= loadSnapshot();
	return snapshot;
}

/** Tells the save buttons that the outbox changed. */
export function notifyOutboxChanged(): void {
	snapshot = null;
	for (const listener of listeners) {
		listener();
	}
}

export function subscribeOutbox(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/**
 * Puts a save or unsave into the outbox. Returns false when it can not be
 * kept: nobody is signed in on this device, or the browser has no storage.
 */
export async function queueOffline(
	entryId: string,
	action: OutboxKind
): Promise<boolean> {
	try {
		const userHash = await readUserHash();
		if (!userHash) {
			return false;
		}
		const waiting = await browserOutboxStore.all();
		if (waiting.length >= OUTBOX_LIMIT) {
			return false;
		}
		await browserOutboxStore.add({
			action,
			createdAt: Date.now(),
			entryId,
			userHash,
		});
		notifyOutboxChanged();
		return true;
	} catch {
		return false;
	}
}

/** What waits for one entry of the signed-in user: "save", "unsave" or null. */
export async function readPending(entryId: string): Promise<OutboxKind | null> {
	return (await pendingSnapshot()).get(entryId) ?? null;
}
