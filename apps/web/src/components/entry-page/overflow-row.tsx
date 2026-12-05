"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { MoreHorizontal } from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

export interface OverflowItem {
	id: string;
	node: ReactNode;
	/** Never folds into the menu (the main action, the save heart). */
	pin?: boolean;
}

const GAP = 8;
const MORE = 40;

const useIsoLayoutEffect =
	typeof window === "undefined" ? useEffect : useLayoutEffect;

function sameSet(a: Set<string>, b: Set<string>) {
	if (a.size !== b.size) {
		return false;
	}
	for (const v of a) {
		if (!b.has(v)) {
			return false;
		}
	}
	return true;
}

const span = (ws: number[]) =>
	ws.reduce((s, w) => s + w, 0) + GAP * Math.max(0, ws.length - 1);

/**
 * Which items fold away: the unpinned ones from the end, until what is left
 * and the "…" button fit in the width there is.
 */
function folded(
	items: OverflowItem[],
	widths: Map<string, number>,
	avail: number
) {
	const keep = items.map((i) => ({
		id: i.id,
		pin: i.pin,
		w: widths.get(i.id) ?? 0,
	}));
	const drop = new Set<string>();
	if (span(keep.map((k) => k.w)) <= avail) {
		return drop;
	}
	for (let i = keep.length - 1; i >= 0; i--) {
		if (span(keep.map((k) => k.w)) + GAP + MORE <= avail) {
			break;
		}
		const item = keep[i];
		if (item && !item.pin) {
			drop.add(item.id);
			keep.splice(i, 1);
		}
	}
	return drop;
}

/**
 * A row of actions that never wraps: what does not fit the width folds into
 * a "…" menu at the end, and comes back out when there is room again. Items
 * keep their order; the last unpinned ones fold first.
 */
export function OverflowRow({
	className,
	items,
}: {
	className?: string;
	items: OverflowItem[];
}) {
	const outerRef = useRef<HTMLDivElement>(null);
	const rowRef = useRef<HTMLDivElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const widths = useRef(new Map<string, number>());
	const [hidden, setHidden] = useState<Set<string>>(() => new Set());
	const [open, setOpen] = useState(false);
	const ids = items.map((i) => i.id).join("|");

	// biome-ignore lint/correctness/useExhaustiveDependencies: ids stands for items
	const layout = useCallback(() => {
		const outer = outerRef.current;
		const row = rowRef.current;
		if (!(outer && row)) {
			return;
		}
		for (const el of row.querySelectorAll<HTMLElement>("[data-overflow-id]")) {
			const id = el.dataset.overflowId;
			if (id) {
				widths.current.set(id, el.offsetWidth);
			}
		}
		const drop = folded(items, widths.current, outer.clientWidth);
		setHidden((prev) => (sameSet(prev, drop) ? prev : drop));
	}, [ids]);

	useIsoLayoutEffect(() => {
		layout();
		const outer = outerRef.current;
		if (!outer) {
			return;
		}
		const observer = new ResizeObserver(layout);
		observer.observe(outer);
		return () => observer.disconnect();
	}, [layout]);

	// Close on a click outside the menu or on Escape.
	useEffect(() => {
		if (!open) {
			return;
		}
		const onDown = (e: PointerEvent) => {
			if (!menuRef.current?.contains(e.target as Node)) {
				setOpen(false);
			}
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setOpen(false);
			}
		};
		// A link or button picked in the menu closes it. The share menu inside
		// (a details element) keeps it open and closes itself.
		const onPick = (e: MouseEvent) => {
			const target = e.target as Element;
			if (target.closest("a, button") && !target.closest("details")) {
				setOpen(false);
			}
		};
		const panel = panelRef.current;
		document.addEventListener("pointerdown", onDown);
		document.addEventListener("keydown", onKey);
		panel?.addEventListener("click", onPick);
		return () => {
			document.removeEventListener("pointerdown", onDown);
			document.removeEventListener("keydown", onKey);
			panel?.removeEventListener("click", onPick);
		};
	}, [open]);

	const shown = items.filter((i) => !hidden.has(i.id));
	const folds = items.filter((i) => hidden.has(i.id));

	return (
		<div
			className={cn("flex min-w-0 items-center gap-2", className)}
			ref={outerRef}
		>
			{/* Padded so focus rings are not cut by the clip that hides overflow
			    for the one frame before the first measure. */}
			<div
				className="-m-1 flex min-w-0 items-center gap-2 overflow-hidden p-1"
				ref={rowRef}
			>
				{shown.map((item) => (
					<div className="shrink-0" data-overflow-id={item.id} key={item.id}>
						{item.node}
					</div>
				))}
			</div>
			{folds.length > 0 && (
				<div className="relative shrink-0" ref={menuRef}>
					<button
						aria-expanded={open}
						aria-haspopup="true"
						aria-label="More actions"
						className={cn(
							"inline-flex size-10 items-center justify-center rounded-full bg-frame text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring",
							open && "bg-frame-hover"
						)}
						onClick={() => setOpen((o) => !o)}
						type="button"
					>
						<MoreHorizontal aria-hidden="true" className="size-4" />
					</button>
					{/* Kept mounted while closed, so a dialog an item opened (Request
					    update) stays open after the menu closes. */}
					<div
						className={cn(
							// z-50, over the phone tab bar (z-40), so the share sheet
							// that opens from inside the menu covers it too.
							"absolute top-full right-0 z-50 mt-2 flex min-w-52 flex-col gap-0.5 rounded-2xl bg-popover p-1.5 text-popover-foreground shadow-[0_12px_40px_-12px_rgb(0_0_0/0.35)] ring-1 ring-foreground/5",
							"[&>div>a:hover]:bg-frame [&>div>a]:w-full [&>div>a]:justify-start [&>div>a]:bg-transparent",
							"[&>div>button:hover]:bg-frame [&>div>button]:w-full [&>div>button]:justify-start [&>div>button]:bg-transparent",
							"[&>div>details>summary:hover]:bg-frame [&>div>details>summary]:w-full [&>div>details>summary]:justify-start [&>div>details>summary]:bg-transparent [&>div>details]:block",
							!open && "hidden"
						)}
						ref={panelRef}
					>
						{folds.map((item) => (
							<div key={item.id}>{item.node}</div>
						))}
					</div>
				</div>
			)}
		</div>
	);
}
