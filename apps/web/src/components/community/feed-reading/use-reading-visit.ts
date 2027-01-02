"use client";

import {
	CONTINUE_SCREENS,
	type ReadingMark,
	type ReadingMarks,
	type ReadingSince,
	type ReadingTab,
} from "@updatenight/types";
import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { authClient } from "@/src/lib/auth-client";
import {
	GUEST,
	keepVisit,
	keptVisit,
} from "@/src/lib/feed-reading/place-store";
import {
	openPlace,
	type PlaceSaver,
	placeSaver,
	sincePlace,
} from "@/src/lib/feed-reading/place-sync";
import { countNew, type RowMark } from "@/src/lib/feed-reading/rows";
import {
	startVisit,
	type Visit,
	visitMarks,
	visitOver,
	withRead,
	withReads,
} from "@/src/lib/feed-reading/visit";
import { sessionUnread } from "@/src/lib/viewer-state";
import { scroller } from "../feed-live/use-feed-spot";

/** How often an open tab says the reader is still on it. */
const BEAT_MS = 60_000;

/** The account that reads, GUEST for a visitor, null until that is known. */
function useReader(): string | null {
	const session = authClient.useSession();
	if (session.isPending || sessionUnread(session)) {
		return null;
	}
	return session.data?.user?.id ?? GUEST;
}

/** What is known before the visit starts. */
interface Opening {
	base: ReadingMarks | null;
	/** Counted by the server; null where the rows themselves tell. */
	since: ReadingSince | null;
}

async function openingOf(who: string, tab: ReadingTab): Promise<Opening> {
	const base = await openPlace(who, tab);
	return {
		base,
		since: base && tab === "recent" ? await sincePlace(base) : null,
	};
}

/**
 * The visit of this reader to the tab: it goes on after Back or a reload and
 * starts anew after a while away. What is read moves the kept places.
 */
export function useReadingVisit({
	list,
	rows,
	tab,
}: {
	list: RefObject<HTMLElement | null>;
	rows: readonly RowMark[];
	tab: ReadingTab;
}) {
	const who = useReader();
	const [opening, setOpening] = useState<Opening | null>(null);
	// What shows of the visit. The rows read change nothing on screen.
	const [shown, setShown] = useState<Visit | null>(null);
	const visit = useRef<Visit | null>(null);
	const saver = useRef<PlaceSaver | null>(null);
	// Rows read while the kept place is still on its way.
	const early = useRef<ReadingMark[]>([]);

	const keep = useCallback(
		(next: Visit) => {
			visit.current = next;
			if (who) {
				keepVisit(who, tab, next);
			}
			setShown((current) =>
				current &&
				current.base === next.base &&
				current.button === next.button &&
				current.line === next.line
					? current
					: next
			);
		},
		[tab, who]
	);

	/** The visit goes on, or starts, with what was read while it was asked for. */
	const enter = useCallback(
		(start: Visit) => {
			const next = withReads(start, early.current);
			early.current = [];
			keep(next);
			const marks = next === start ? null : visitMarks(next);
			if (marks) {
				saver.current?.keep(marks);
			}
		},
		[keep]
	);

	useEffect(() => {
		if (!who) {
			return;
		}
		let live = true;
		const save = placeSaver(who, tab);
		saver.current = save;
		const begin = async () => {
			const going = keptVisit(who, tab);
			if (going) {
				enter({ ...going, seenAt: Date.now() });
				return;
			}
			visit.current = null;
			setShown(null);
			try {
				const found = await openingOf(who, tab);
				if (live) {
					setOpening(found);
				}
			} catch {
				// Without the kept place nothing is offered, and nothing is kept
				// over it. The next visit asks again.
			}
		};
		const seen = () => {
			if (visit.current) {
				keep({ ...visit.current, seenAt: Date.now() });
			}
		};
		// In front again, or still: after too long away it is a new visit.
		const beat = () => {
			if (document.hidden) {
				return;
			}
			if (visit.current && visitOver(visit.current, Date.now())) {
				begin();
			} else {
				seen();
			}
		};
		const turn = () => {
			if (document.hidden) {
				seen();
				save.flush();
			} else {
				beat();
			}
		};
		begin();
		const timer = window.setInterval(beat, BEAT_MS);
		document.addEventListener("visibilitychange", turn);
		return () => {
			live = false;
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", turn);
			seen();
			save.flush();
			visit.current = null;
			early.current = [];
		};
	}, [enter, keep, tab, who]);

	useEffect(() => {
		if (!opening) {
			return;
		}
		const { base, since } = opening;
		// Where the server did not count, the first page tells what is new.
		if (!since && rows.length === 0) {
			return;
		}
		setOpening(null);
		enter(
			startVisit({
				above: since?.above ?? 0,
				base,
				count: since?.count ?? (base ? countNew(rows, base.newest) : 0),
				now: Date.now(),
				reachable: since ? since.stopped !== null : true,
			})
		);
	}, [enter, opening, rows]);

	const close = useCallback(() => {
		if (visit.current?.button) {
			keep({ ...visit.current, button: false });
		}
	}, [keep]);

	// The button goes once the reader scrolls on without it.
	const offered = Boolean(shown?.button);
	useEffect(() => {
		if (!(offered && list.current)) {
			return;
		}
		const area = scroller(list.current);
		const target = area === document.scrollingElement ? window : area;
		const from = area.scrollTop;
		const scrolled = () => {
			if (
				Math.abs(area.scrollTop - from) >
				area.clientHeight * CONTINUE_SCREENS
			) {
				close();
			}
		};
		target.addEventListener("scroll", scrolled, { passive: true });
		return () => target.removeEventListener("scroll", scrolled);
	}, [close, list, offered]);

	const read = useCallback(
		(mark: ReadingMark) => {
			const before = visit.current;
			if (!before) {
				early.current.push(mark);
				return;
			}
			const after = withRead(before, mark);
			if (after === before) {
				return;
			}
			keep({ ...after, seenAt: Date.now() });
			const marks = visitMarks(after);
			if (marks) {
				saver.current?.keep(marks);
			}
		},
		[keep]
	);

	return { close, read, visit: shown };
}
