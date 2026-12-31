"use client";

import {
	type FocusEvent,
	type KeyboardEvent,
	type MouseEvent,
	memo,
	type Ref,
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
} from "react";
import { moveInGrid } from "@/src/lib/emoji-grid";

export interface GridGroup {
	emojis: { emoji: string; name: string }[];
	id: string;
	label: string;
}

export interface GridHandle {
	focusFirst: () => void;
	/** Scrolls to a group. */
	goTo: (id: string) => void;
}

const COLUMNS = 8;

type ButtonHandlers = Pick<
	React.ComponentProps<"button">,
	"onClick" | "onFocus" | "onKeyDown"
>;

/**
 * One group. It is long, and only a part is on the screen: the browser skips
 * the work for the rest, at the height the rows will have.
 */
const Group = memo(function EmojiGroupRows({
	emojis,
	handlers,
	label,
}: Pick<GridGroup, "emojis" | "label"> & { handlers: ButtonHandlers }) {
	const rows = Math.ceil(emojis.length / COLUMNS);
	return (
		<section aria-label={label}>
			<h3 className="sticky top-0 z-10 bg-popover px-1.5 py-1.5 font-medium text-[12.5px] text-foreground/60">
				{label}
			</h3>
			<ul
				className="grid grid-cols-8 [content-visibility:auto]"
				style={{
					containIntrinsicBlockSize: `calc(var(--emoji-row) * ${rows})`,
				}}
			>
				{emojis.map(({ emoji, name }) => (
					<li key={emoji}>
						<button
							aria-label={name}
							className="flex h-(--emoji-row) w-full cursor-pointer touch-manipulation select-none items-center justify-center rounded-lg text-[24px] leading-none outline-none hover:bg-foreground/8 focus-visible:bg-foreground/8 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
							data-emoji={emoji}
							tabIndex={-1}
							title={name}
							type="button"
							{...handlers}
						>
							{emoji}
						</button>
					</li>
				))}
			</ul>
		</section>
	);
});

const buttonsOf = (from: Element) => [
	...from.querySelectorAll<HTMLButtonElement>("button[data-emoji]"),
];

/**
 * The emoji in rows, group by group, in a box that scrolls. Tab stops at one
 * emoji, and the arrow keys go from there.
 */
export function EmojiGrid({
	groups,
	handle,
	onLeaveTop,
	onPick,
	onPlace,
}: {
	groups: readonly GridGroup[];
	handle: Ref<GridHandle>;
	/** An arrow up from the first row. */
	onLeaveTop: () => void;
	onPick: (emoji: string) => void;
	/** The group at the top of the box, when it changes. */
	onPlace: (id: string) => void;
}) {
	const box = useRef<HTMLDivElement>(null);
	const now = useRef({ onLeaveTop, onPick });
	now.current = { onLeaveTop, onPick };

	const sections = useCallback(
		() => [...(box.current?.querySelectorAll("section") ?? [])],
		[]
	);

	useImperativeHandle(
		handle,
		() => ({
			focusFirst: () => {
				box.current?.scrollTo({ top: 0 });
				box.current
					?.querySelector<HTMLButtonElement>("button[data-emoji]")
					?.focus();
			},
			goTo: (id) => {
				const at = groups.findIndex((group) => group.id === id);
				box.current?.scrollTo({ top: sections()[at]?.offsetTop ?? 0 });
			},
		}),
		[groups, sections]
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: another list has other buttons
	useEffect(() => {
		const { current } = box;
		if (current && !current.querySelector("button[tabindex='0']")) {
			const [first] = buttonsOf(current);
			if (first) {
				first.tabIndex = 0;
			}
		}
	}, [groups]);

	const handlers = useRef<ButtonHandlers>({
		onClick: (event: MouseEvent<HTMLButtonElement>) => {
			const { emoji } = event.currentTarget.dataset;
			if (emoji) {
				now.current.onPick(emoji);
			}
		},
		onFocus: (event: FocusEvent<HTMLButtonElement>) => {
			const old = box.current?.querySelector<HTMLButtonElement>(
				"button[tabindex='0']"
			);
			if (old) {
				old.tabIndex = -1;
			}
			event.currentTarget.tabIndex = 0;
		},
		onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
			const all = sections().map(buttonsOf);
			const group = all.findIndex((some) => some.includes(event.currentTarget));
			const to = moveInGrid(
				all.map((some) => some.length),
				{ group, index: all[group]?.indexOf(event.currentTarget) ?? 0 },
				event.key,
				COLUMNS
			);
			if (to === undefined) {
				return;
			}
			event.preventDefault();
			if (to) {
				all[to.group]?.[to.index]?.focus();
			} else {
				now.current.onLeaveTop();
			}
		},
	}).current;

	return (
		<div
			className="relative min-h-0 flex-1 scroll-pt-8 overflow-y-auto overscroll-contain px-1.5 pb-1.5 [--emoji-row:2.5rem] pointer-coarse:[--emoji-row:2.75rem]"
			onScroll={(event) => {
				const { scrollTop } = event.currentTarget;
				const at = sections().findLastIndex(
					(section) => section.offsetTop <= scrollTop + 1
				);
				onPlace(groups[Math.max(0, at)]?.id ?? "");
			}}
			ref={box}
		>
			{groups.map(({ emojis, id, label }) => (
				<Group emojis={emojis} handlers={handlers} key={id} label={label} />
			))}
		</div>
	);
}
