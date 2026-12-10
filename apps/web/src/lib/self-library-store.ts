"use client";

import { useSyncExternalStore } from "react";
import { apiDelete, apiGet, apiPost, apiPut } from "@/src/lib/api";
import { authClient } from "@/src/lib/auth-client";
import {
	type CardFeedbackAction,
	type CardFeedbackRecord,
	type CardFeedbackSurface,
	type CardFeedbackTarget,
	candidateKey,
	EMPTY_SELF_LIBRARY,
	feedbackKey,
	type OnboardingCandidate,
	type OnboardingStepId,
	parseSelfLibrary,
	SELF_LIBRARY_API,
	type SelfLibraryPick,
	type SelfLibraryState,
	STORAGE_KEY,
} from "@/src/lib/self-library";

/**
 * The self library of this browser as a small store: every card and the
 * onboarding read it, and a change in one tab reaches the others. The API
 * gets each change too when the person is signed in; a call that fails
 * (the route is not there yet, or no connection) leaves the local copy,
 * which is what the screens show.
 */

let cache: SelfLibraryState | null = null;
const listeners = new Set<() => void>();

function read(): SelfLibraryState {
	if (cache) {
		return cache;
	}
	try {
		cache = parseSelfLibrary(window.localStorage.getItem(STORAGE_KEY));
	} catch {
		cache = EMPTY_SELF_LIBRARY;
	}
	return cache;
}

function write(update: (state: SelfLibraryState) => SelfLibraryState) {
	cache = update(read());
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
	} catch {
		// Private windows may refuse storage; the change still holds in memory.
	}
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	const onStorage = (event: StorageEvent) => {
		if (event.key === STORAGE_KEY) {
			cache = null;
			listener();
		}
	};
	window.addEventListener("storage", onStorage);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("storage", onStorage);
	};
}

const serverSnapshot = () => EMPTY_SELF_LIBRARY;

/**
 * Whether a person is signed in, asked at the moment of an action, so a page
 * of cards needs no session hook per card. A visitor's signals stay here.
 */
export async function signedInNow(): Promise<boolean> {
	try {
		const { data } = await authClient.getSession();
		return Boolean(data?.user);
	} catch {
		return false;
	}
}

/** The self library, empty on the server and until the browser has read it. */
export function useSelfLibrary(): SelfLibraryState {
	return useSyncExternalStore(subscribe, read, serverSnapshot);
}

/** The current state, for event handlers. */
export function selfLibraryNow(): SelfLibraryState {
	return read();
}

/* Picks */

export function togglePick(candidate: OnboardingCandidate) {
	const key = candidateKey(candidate);
	write((state) => {
		const picked = state.picks.some((pick) => candidateKey(pick) === key);
		return {
			...state,
			picks: picked
				? state.picks.filter((pick) => candidateKey(pick) !== key)
				: [
						...state.picks,
						{ ...candidate, pickedAt: new Date().toISOString() },
					],
		};
	});
}

/** Takes a candidate out of the grid for good, and out of the picks. */
export function dropCandidate(candidate: OnboardingCandidate) {
	const key = candidateKey(candidate);
	write((state) => ({
		...state,
		dropped: state.dropped.includes(key)
			? state.dropped
			: [...state.dropped, key],
		picks: state.picks.filter((pick) => candidateKey(pick) !== key),
	}));
}

export function markStepSkipped(step: OnboardingStepId) {
	write((state) => ({
		...state,
		skipped: state.skipped.includes(step)
			? state.skipped
			: [...state.skipped, step],
	}));
}

export function markStepDone(step: OnboardingStepId) {
	write((state) => ({
		...state,
		skipped: state.skipped.filter((id) => id !== step),
	}));
}

export function completeOnboarding() {
	write((state) => ({ ...state, completedAt: new Date().toISOString() }));
}

/** The body of PUT /api/me/picks. */
export function picksBody(state: SelfLibraryState) {
	return {
		completed: Boolean(state.completedAt),
		dropped: state.dropped,
		picks: state.picks.map((pick) => ({ id: pick.id, kind: pick.kind })),
		skipped: state.skipped,
	};
}

/** Saves the picks on the account. Quietly keeps the local copy on failure. */
export async function savePicks(): Promise<void> {
	if (!(await signedInNow())) {
		return;
	}
	try {
		await apiPut(SELF_LIBRARY_API.picks, picksBody(read()));
	} catch {
		// Not on the API yet, or offline: this browser keeps them.
	}
}

interface AccountPicks {
	completedAt: string | null;
	picks: SelfLibraryPick[];
}

/**
 * The picks of the account, when the API has them. They replace the local
 * copy, so a second device shows the same For you.
 */
export async function loadAccountPicks(): Promise<boolean> {
	if (!(await signedInNow())) {
		return false;
	}
	try {
		const account = await apiGet<AccountPicks>(SELF_LIBRARY_API.picks);
		if (!Array.isArray(account.picks)) {
			return false;
		}
		write((state) => ({
			...state,
			completedAt: account.completedAt ?? state.completedAt,
			picks: account.picks,
		}));
		return true;
	} catch {
		return false;
	}
}

/* Card signals */

/** Tells the API about a signal and keeps the id it gives, for an undo. */
async function sendFeedback(
	key: string,
	record: CardFeedbackRecord,
	surface: CardFeedbackSurface
) {
	if (!(await signedInNow())) {
		return;
	}
	try {
		const saved = await apiPost<{ id: string }>(SELF_LIBRARY_API.feedback, {
			action: record.action,
			surface,
			target: { id: record.target.id, type: record.target.type },
		});
		if (!saved?.id) {
			return;
		}
		write((state) => {
			const current = state.feedback[key];
			if (!current || current.at !== record.at) {
				return state;
			}
			return {
				...state,
				feedback: {
					...state.feedback,
					[key]: { ...current, serverId: saved.id },
				},
			};
		});
	} catch {
		// Kept in this browser until the API takes it.
	}
}

/** Keeps a card signal here at once and sends it to the account when signed in. */
export function recordFeedback(
	target: CardFeedbackTarget,
	action: CardFeedbackAction,
	surface: CardFeedbackSurface
) {
	const key = feedbackKey(target);
	const record: CardFeedbackRecord = {
		action,
		at: new Date().toISOString(),
		target,
	};
	write((state) => ({
		...state,
		feedback: { ...state.feedback, [key]: record },
	}));
	sendFeedback(key, record, surface);
}

/** Takes a card signal back, here and on the account. */
export function undoFeedback(target: Pick<CardFeedbackTarget, "id" | "type">) {
	const key = feedbackKey(target);
	const serverId = read().feedback[key]?.serverId;
	write((state) => {
		const { [key]: _removed, ...rest } = state.feedback;
		return { ...state, feedback: rest };
	});
	if (serverId) {
		apiDelete(
			`${SELF_LIBRARY_API.feedback}/${encodeURIComponent(serverId)}`
		).catch(() => {
			// The local copy is undone either way.
		});
	}
}
