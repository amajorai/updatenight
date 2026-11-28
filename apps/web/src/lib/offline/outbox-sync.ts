/**
 * Sends the outbox from the page, with the normal API helper, so the cookies
 * and the Origin check of the API work as for any other save.
 */
import { apiDelete, apiPost } from "../api";
import { reportSession } from "./messages";
import { isOfflineNow } from "./online";
import {
	browserOutboxStore,
	classifySendError,
	hashUserId,
	notifyOutboxChanged,
	type OutboxAction,
	type ReplayReport,
	readUserHash,
	replayOutboxWith,
	type SendResult,
} from "./outbox";

export async function sendOutboxAction(
	action: OutboxAction
): Promise<SendResult> {
	try {
		if (action.action === "save") {
			// The API answers with the existing save when it is saved already.
			await apiPost("/api/library/saves", {
				collectionIds: [],
				entryId: action.entryId,
			});
		} else {
			await apiDelete(
				`/api/library/saves/by-entry/${encodeURIComponent(action.entryId)}`
			);
		}
		return { type: "done" };
	} catch (error) {
		return classifySendError(action.action, error);
	}
}

let running: Promise<ReplayReport | null> | null = null;

/**
 * Sends what waits in the outbox of the visitor who is signed in now
 * (`userId` is the id of the session the page holds). One run at a time: a
 * second call gets the result of the run that is under way. Resolves to null
 * when there is no connection, nothing waits, or it is not certain that the
 * waiting actions belong to this visitor. Never rejects.
 *
 * Nothing is sent for another user: the worker is told first who is signed in
 * (it purges the outbox when that is not the user it knew), then the hash the
 * worker holds must be the hash of this session's user, and that is checked
 * again before every single send.
 */
export function replayOutbox(userId: string): Promise<ReplayReport | null> {
	if (running) {
		return running;
	}
	if (!userId || typeof indexedDB === "undefined" || isOfflineNow()) {
		return Promise.resolve(null);
	}
	running = (async () => {
		try {
			const waiting = await browserOutboxStore.all();
			if (waiting.length === 0) {
				return null;
			}
			// Goes through the same queue as a purge in the worker, so a purge
			// that this session calls for has run before the hash is read.
			await reportSession(userId);
			const own = await hashUserId(userId);
			if ((await readUserHash()) !== own) {
				return null;
			}
			const report = await replayOutboxWith({
				isCurrentUser: async () => (await readUserHash()) === own,
				now: Date.now(),
				send: sendOutboxAction,
				store: browserOutboxStore,
				userHash: own,
			});
			notifyOutboxChanged();
			return report;
		} catch {
			return null;
		} finally {
			running = null;
		}
	})();
	return running;
}
