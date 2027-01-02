import { PHONE_QUERY } from "@updatenight/ui/hooks/use-media-query";
import { type StillCopy, stillCopy } from "./copy";
import { isActive, type Mark, openMark, showActiveTab, tabsIn } from "./mark";
import {
	between,
	dragShift,
	type MarkPlace,
	roomAt,
	type Side,
	SLIDE_EASE,
	SLIDE_MS,
	turnOf,
} from "./numbers";
import {
	footMoves,
	heightsOf,
	hold,
	keepRow,
	narrow,
	placeCopy,
	rowIn,
	rowTopOf,
	sidesOf,
	trackOf,
	wayUp,
	widen,
} from "./place";

/**
 * Tabs that slide on a phone (#702). A page says where: `data-swipe-tabs` on
 * a box, `data-tab-row` and `data-tab` on its tabs, and a `TabSlide` around
 * what they show. With a finger the tab and the one beside it move along; a
 * tap moves them the same way. The tab itself is pressed as soon as it is
 * clear which one it is, so nothing loads later because of the movement: what
 * the page then shows slides in, and a still copy of what it showed slides
 * out. The page of a tab with its own address may come later, or come twice
 * (first its loading screen). Each takes the slide on from where it is.
 */

/** The tab beside the one on the page, as `TabSlide` has to show it. */
export interface Beside {
	/** The tab it stands beside. */
	from: string;
	left: number;
	/** How far down, for a page that will scroll up when the tab turns. */
	top: number;
	value: string;
}

/** One `TabSlide` on the page. */
export interface Host {
	name: string;
	show: (beside: Beside | null) => void;
	value: string;
}

interface Slide {
	animation: Animation | null;
	/** The page shows the new tab. */
	arrived: boolean;
	copy: StillCopy | null;
	frame: HTMLElement;
	/** Where the page was when it began, in px to the right. */
	from: number;
	mark: Mark | null;
	markFrom: MarkPlace | null;
	name: string;
	/** How high the page was when it began. */
	room: number;
	/** Where the row of tabs was on the screen, null when it was out of view. */
	rowTop: number | null;
	show: Host["show"];
	side: Side;
	/** No movement: only the page goes up to its tabs. */
	still: boolean;
	timer: number;
	value: string;
	width: number;
}

/** A page that did not come by now: the old tab stays. */
const GIVE_UP_MS = 8000;

const hosts = new WeakMap<Element, Host>();
let slide: Slide | null = null;
/** The tap the page is getting comes from here. */
let pressing = false;

const wantsStill = () =>
	window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Moves the page, its foot and the mark together. */
function run(
	now: Slide,
	{
		at = 0,
		markTo = now.mark?.placeOf(now.value) ?? null,
		room,
		to,
	}: {
		/** How long it has been on its way already. */
		at?: number;
		markTo?: MarkPlace | null;
		/** How high the page will be. */
		room: number;
		to: number;
	}
) {
	const track = trackOf(now.frame);
	const from = now.arrived ? now.from + now.side * now.width : now.from;
	const animation = track.animate(
		[
			{ transform: `translateX(${from}px)` },
			{ transform: `translateX(${to}px)` },
		],
		{ duration: SLIDE_MS, easing: SLIDE_EASE, fill: "both" }
	);
	if (at > 0) {
		animation.currentTime = at;
	}
	now.animation = animation;
	const { frame, mark, markFrom } = now;
	const roomFrom = footMoves(frame, now.room, room) ? now.room : null;
	if (roomFrom === null) {
		hold(frame, null);
	}
	const follow = () => {
		if (now.animation !== animation || slide !== now) {
			return;
		}
		const part = animation.effect?.getComputedTiming().progress ?? 1;
		if (roomFrom !== null) {
			hold(frame, roomAt(roomFrom, room, part));
		}
		if (mark && markFrom && markTo) {
			mark.place(between(markFrom, markTo, part));
		}
		if (animation.playState !== "finished") {
			requestAnimationFrame(follow);
		}
	};
	follow();
	return animation;
}

/** Ends what moves, with everything where it belongs. */
function finish(tellPage = true) {
	const now = slide;
	if (!now) {
		return;
	}
	slide = null;
	window.clearTimeout(now.timer);
	now.animation?.cancel();
	now.copy?.box.remove();
	if (tellPage && now.frame.isConnected) {
		now.show(null);
	}
	narrow(now.frame);
	now.mark?.close();
}

/** The page of the new tab is not there yet: its loading look slides in. */
function slideAhead(now: Slide) {
	if (slide !== now || now.arrived || !now.frame.isConnected) {
		return;
	}
	const row = rowIn(now.frame.closest("[data-swipe-tabs]"));
	now.show({
		from: hosts.get(now.frame)?.value ?? "",
		left: now.side * now.width,
		top: row ? wayUp(row) : 0,
		value: now.value,
	});
	widen(now.frame);
	const { beside, own } = heightsOf(now.frame);
	run(now, { room: Math.max(beside, own), to: -now.side * now.width });
}

/** Takes the slide to a tab that is about to be pressed. */
function begin({
	frame,
	host,
	mark,
	shift,
	side,
	still,
	value,
	width,
}: {
	frame: HTMLElement;
	host: Host;
	mark: Mark | null;
	shift: number;
	side: Side;
	still: boolean;
	value: string;
	width: number;
}) {
	const now: Slide = {
		animation: null,
		arrived: false,
		copy: still ? null : stillCopy(trackOf(frame)),
		frame,
		from: shift,
		mark,
		markFrom: mark?.now() ?? null,
		name: host.name,
		room: frame.offsetHeight,
		rowTop: rowTopOf(rowIn(frame.closest("[data-swipe-tabs]"))),
		show: host.show,
		side,
		still,
		timer: window.setTimeout(() => finish(), GIVE_UP_MS),
		value,
		width,
	};
	slide = now;
	if (!still) {
		requestAnimationFrame(() => slideAhead(now));
	}
}

/** A `TabSlide` shows this tab now: the slide to it goes on here. */
export function tabShown(frame: HTMLElement, host: Host) {
	hosts.set(frame, host);
	const row = rowIn(frame.closest("[data-swipe-tabs]"));
	const now = slide;
	if (!now) {
		if (row && window.matchMedia(PHONE_QUERY).matches) {
			showActiveTab(row);
		}
		return;
	}
	if (now.name !== host.name || now.value !== host.value) {
		if (now.frame === frame) {
			finish(false);
		}
		return;
	}
	const at = Number(now.animation?.currentTime ?? 0);
	now.animation?.cancel();
	now.animation = null;
	if (now.frame !== frame) {
		narrow(now.frame);
		now.frame = frame;
		now.show = host.show;
	}
	now.arrived = true;
	if (!now.still) {
		// A shorter page would scroll up at once.
		hold(frame, now.room);
	}
	if (row) {
		keepRow(row, now.rowTop);
	}
	if (now.still || at >= SLIDE_MS) {
		finish(false);
		if (row) {
			showActiveTab(row);
		}
		return;
	}
	if (row && row !== now.mark?.row) {
		now.mark?.close();
		now.mark = openMark(row, now.mark?.look);
	}
	widen(frame);
	if (now.copy) {
		placeCopy(now.copy, trackOf(frame), -now.side * now.width);
	}
	run(now, { at, room: heightsOf(frame).own, to: 0 }).onfinish = () => finish();
}

/** The tabs of a box and the frame that shows them. */
function partsOf(area: Element) {
	const row = rowIn(area);
	const tabs = row ? tabsIn(row) : [];
	const frame = area.querySelector<HTMLElement>("[data-tab-slide]");
	return {
		active: tabs.findIndex(isActive),
		frame,
		host: frame ? hosts.get(frame) : undefined,
		row,
		tabs,
	};
}

function press(tab: HTMLElement) {
	pressing = true;
	tab.click();
	pressing = false;
}

/** A finger that pulls the tabs of a box sideways. */
export interface Drag {
	/** Back to where it was. */
	cancel: () => void;
	/** Lets go at this speed, in px per ms. */
	end: (speed: number) => void;
	move: (moved: number) => void;
}

/** Null while a slide still waits for its page, or with no tabs to turn. */
export function startDrag(area: Element): Drag | null {
	if (slide && !slide.arrived && slide.frame.isConnected) {
		return null;
	}
	finish();
	const { active, frame, host, row, tabs } = partsOf(area);
	if (!row || active < 0) {
		return null;
	}
	const around = { next: !!tabs[active + 1], previous: !!tabs[active - 1] };
	const width = frame ? sidesOf(frame).width : window.innerWidth;
	const still = wantsStill() || !(frame && host);
	const mark = still ? null : openMark(row);
	const markFrom = mark?.now();
	let room = { beside: 0, own: 0 };
	let shift = 0;
	let shown: Side | 0 = 0;
	if (frame && !still) {
		widen(frame);
	}

	const move = (moved: number) => {
		shift = dragShift(moved, around, width);
		if (still || !frame || !host) {
			return;
		}
		const side: Side = shift < 0 ? 1 : -1;
		const value = tabs[active + side]?.dataset.tab;
		if (shift !== 0 && value !== undefined && shown !== side) {
			shown = side;
			host.show({
				from: host.value,
				left: side * width,
				top: wayUp(row),
				value,
			});
			room = heightsOf(frame);
		}
		const part = Math.abs(shift) / width;
		const open = value !== undefined && room.beside > room.own;
		hold(
			frame,
			open && footMoves(frame, room.own, room.beside)
				? roomAt(room.own, room.beside, part)
				: null
		);
		trackOf(frame).style.transform = `translateX(${shift}px)`;
		const markTo = value === undefined ? null : mark?.placeOf(value);
		if (mark && markFrom) {
			mark.place(markTo ? between(markFrom, markTo, part) : markFrom);
		}
	};

	const goBack = () => {
		if (still || !frame || !host) {
			return;
		}
		// The same slide, to the tab that is already there.
		const now: Slide = {
			animation: null,
			arrived: false,
			copy: null,
			frame,
			from: shift,
			mark,
			markFrom: mark?.now() ?? null,
			name: host.name,
			room: frame.offsetHeight,
			rowTop: null,
			show: host.show,
			side: 1,
			still: false,
			timer: 0,
			value: host.value,
			width,
		};
		slide = now;
		run(now, {
			markTo: markFrom,
			room: heightsOf(frame).own,
			to: 0,
		}).onfinish = () => finish();
		now.arrived = true;
	};

	return {
		cancel: goBack,
		end: (speed) => {
			const side = turnOf({ shift, speed, width });
			const tab = side === 0 ? undefined : tabs[active + side];
			if (!(side && tab)) {
				goBack();
				return;
			}
			if (frame && host) {
				begin({
					frame,
					host,
					mark,
					shift,
					side,
					still,
					value: tab.dataset.tab ?? "",
					width,
				});
			}
			press(tab);
		},
		move,
	};
}

/** A tap on a tab, before the page hears of it. */
export function onTabTap(event: MouseEvent) {
	if (
		pressing ||
		event.button !== 0 ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey ||
		!(event.target instanceof Element) ||
		wantsStill()
	) {
		return;
	}
	const tab = event.target.closest<HTMLElement>("[data-tab]");
	const area = tab?.closest("[data-swipe-tabs]");
	if (!(tab && area)) {
		return;
	}
	const { active, frame, host, row, tabs } = partsOf(area);
	const index = tabs.indexOf(tab);
	if (
		!(frame && host && row) ||
		active < 0 ||
		index < 0 ||
		index === active ||
		tab.matches(":disabled, [aria-disabled=true]")
	) {
		return;
	}
	finish();
	begin({
		frame,
		host,
		mark: openMark(row),
		shift: 0,
		side: index > active ? 1 : -1,
		still: false,
		value: tab.dataset.tab ?? "",
		width: sidesOf(frame).width,
	});
}
