"use client";

import { READING_TABS, type ReadingTab } from "@updatenight/types";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { setReadingOffer } from "@/src/lib/feed-reading/offer-store";
import { itemMarks, lineRow, rowsBelow } from "@/src/lib/feed-reading/rows";
import { feedPart, keepFeedPart, returnToFeed } from "@/src/lib/feed-spot";
import { useOwnHandle } from "@/src/lib/own-handle";
import type { FeedStatus } from "../feed-live/feed-rows";
import type { MixedItem } from "../mixed-items";
import {
	type ReadingGap,
	ReadingGapContext,
	type ReadingRows,
	ReadingRowsContext,
} from "./reading-context";
import { ReadingTail, type TailState } from "./reading-tail";
import { useHoldTail } from "./use-hold-tail";
import { useReadRows } from "./use-read-rows";
import { useReadingJump } from "./use-reading-jump";
import { useReadingVisit } from "./use-reading-visit";

interface ListProps {
	authenticated: boolean;
	/** The rows of the tab and their end. */
	children: ReactNode;
	done: boolean;
	/** The rows that are loaded, top first; null before the first page. */
	items: MixedItem[] | null;
	loadMore: () => void;
	status: FeedStatus;
}

const isReadingTab = (tab: string): tab is ReadingTab =>
	READING_TABS.some((name) => name === tab);

const NO_ITEMS: MixedItem[] = [];
const NO_TAIL: TailState = {
	done: false,
	items: null,
	loadMore: () => undefined,
	status: "loading",
};

/**
 * The rows of a tab, and in a tab in time order where the reader is in it:
 * it keeps the place as they read, offers the way back to it on the next
 * visit, and says where the new rows end. Any other tab shows as it is.
 */
export function ReadingList({ tab, ...list }: ListProps & { tab: string }) {
	return isReadingTab(tab) ? (
		<TimedList key={tab} tab={tab} {...list} />
	) : (
		list.children
	);
}

function TimedList({
	authenticated,
	children,
	done,
	items,
	loadMore,
	status,
	tab,
}: ListProps & { tab: ReadingTab }) {
	const root = useRef<HTMLDivElement>(null);
	const own = useOwnHandle();
	const gapPart = `reading-gap-${tab}`;
	// The time a second list starts at, for a place too far down. Back brings
	// it again, with the rows it had.
	const [from, setFrom] = useState<string | null>(() =>
		items ? (feedPart<string>(returnToFeed(), gapPart) ?? null) : null
	);
	const [tail, setTail] = useState(NO_TAIL);

	const head = useMemo(() => itemMarks(items ?? NO_ITEMS, own), [items, own]);
	const below = useMemo(
		() => itemMarks(tail.items ?? NO_ITEMS, own),
		[own, tail.items]
	);
	const hidden = useMemo(() => rowsBelow(head, below), [below, head]);
	const { close, read, visit } = useReadingVisit({
		list: root,
		rows: head,
		tab,
	});

	const byKey = useMemo(
		() => new Map([...head, ...below].map((row) => [row.key, row])),
		[below, head]
	);
	const onRead = useCallback(
		(key: string) => {
			const row = byKey.get(key);
			if (row && !row.skip) {
				read(row);
			}
		},
		[byKey, read]
	);
	const watch = useReadRows({ list: root, onRead });

	const openAt = useCallback(
		(time: string) => {
			keepFeedPart(gapPart, time);
			setFrom(time);
		},
		[gapPart]
	);
	const shown = useMemo(
		() => (hidden ? head.filter((row) => !hidden.has(row.key)) : head),
		[head, hidden]
	);
	const { busy, go } = useReadingJump({
		far: from === null && (visit?.far ?? false),
		list:
			from === null
				? { done, loadMore, rows: head, status }
				: { ...tail, rows: [...shown, ...below] },
		onFar: from === null ? openAt : null,
		onLand: close,
		root,
		stopped: visit?.base?.stopped ?? null,
	});

	const offered = visit?.button ?? false;
	useEffect(() => {
		if (offered) {
			setReadingOffer({ busy, onClose: close, onGo: go });
			return () => setReadingOffer(null);
		}
	}, [busy, close, go, offered]);

	const line = visit?.line ?? null;
	const lineKey = useMemo(() => {
		const inTop = lineRow(shown, line);
		// Under an open gap nobody can say where the new rows end.
		const row =
			inTop ??
			(hidden
				? lineRow(
						below,
						line,
						shown.some(({ skip }) => !skip)
					)
				: null);
		return row?.key ?? null;
	}, [below, hidden, line, shown]);
	const rows = useMemo<ReadingRows>(
		() => ({ hidden, lineKey, watch }),
		[hidden, lineKey, watch]
	);
	const tailRows = useMemo<ReadingRows>(
		() => ({ hidden: null, lineKey, watch }),
		[lineKey, watch]
	);
	const { hold, tail: tailBox } = useHoldTail(status === "loading");
	const inBetween = from !== null;
	const open = !(hidden || done);
	const gap = useMemo<ReadingGap | null>(
		() => (inBetween ? { hold, open } : null),
		[hold, inBetween, open]
	);

	return (
		<div ref={root}>
			<ReadingRowsContext value={rows}>
				<ReadingGapContext value={gap}>{children}</ReadingGapContext>
			</ReadingRowsContext>
			{from !== null && (
				<ReadingRowsContext value={tailRows}>
					<div className="mt-1" ref={tailBox}>
						<ReadingTail
							authenticated={authenticated}
							from={from}
							key={from}
							onChange={setTail}
							tab={tab}
						/>
					</div>
				</ReadingRowsContext>
			)}
		</div>
	);
}
