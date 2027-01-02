import type {
	ReadingAnswer,
	ReadingInput,
	ReadingMarks,
	ReadingSince,
	ReadingTab,
} from "@updatenight/types";
import { apiGet, apiPut } from "@/src/lib/api";
import {
	forgetGuestPlace,
	GUEST,
	guestPlace,
	type KeptPlace,
	keepGuestPlace,
} from "./place-store";

/** The places wait this long, so a scroll is one request and not one a row. */
export const SAVE_MS = 3000;

const PLACE_API = "/api/feed/reading";

const marksOf = ({ newest, stopped }: ReadingMarks): ReadingMarks => ({
	newest,
	stopped,
});

async function send(tab: ReadingTab, place: KeptPlace, outlivesPage = false) {
	const input: ReadingInput = {
		...marksOf(place),
		ago: Math.max(0, Date.now() - place.readAt),
		tab,
	};
	const answer = await apiPut<ReadingAnswer>(PLACE_API, input, {
		outlivesPage,
	});
	return answer.place;
}

/**
 * The places a visit starts from: of the account, or of this browser for a
 * visitor. The first one after signing in sends what the browser kept, once;
 * the account answers with the later of the two.
 */
export async function openPlace(
	who: string,
	tab: ReadingTab
): Promise<ReadingMarks | null> {
	const kept = guestPlace(tab);
	if (who === GUEST) {
		return kept && marksOf(kept);
	}
	if (kept) {
		const place = await send(tab, kept);
		forgetGuestPlace(tab);
		return place;
	}
	return (await apiGet<ReadingAnswer>(`${PLACE_API}?tab=${tab}`)).place;
}

/** What is new in Recent and where its place is now. */
export async function sincePlace({
	newest,
	stopped,
}: ReadingMarks): Promise<ReadingSince> {
	const query = new URLSearchParams({
		newest: newest.at,
		stopped: stopped.at,
	});
	return await apiGet<ReadingSince>(`${PLACE_API}/since?${query}`);
}

export interface PlaceSaver {
	/** Sends what waits now: the reader leaves the tab or the page. */
	flush: () => void;
	keep: (marks: ReadingMarks) => void;
}

/** Keeps the places as they move: in this browser, or on the account. */
export function placeSaver(who: string, tab: ReadingTab): PlaceSaver {
	if (who === GUEST) {
		return {
			flush: () => undefined,
			keep: (marks) => keepGuestPlace(tab, { ...marks, readAt: Date.now() }),
		};
	}
	let waiting: KeptPlace | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const flush = () => {
		clearTimeout(timer);
		timer = undefined;
		const place = waiting;
		waiting = null;
		if (place) {
			send(tab, place, true).catch(() => {
				// Goes with the next row read, unless a later one waits already.
				waiting ??= place;
			});
		}
	};
	return {
		flush,
		keep: (marks) => {
			waiting = { ...marks, readAt: Date.now() };
			timer ??= setTimeout(flush, SAVE_MS);
		},
	};
}
