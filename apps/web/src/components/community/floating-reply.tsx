"use client";

import { Button } from "@updatenight/ui/components/button";
import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	fitTextarea,
	keyboardBottom,
	keyboardInset,
	REPLY_MAX_HEIGHT,
	replyLift,
} from "./reply-float";

const LIFT_VAR = "--un-reply-lift";
const SCROLLS = /(auto|scroll)/;
/** The height of each box in view; the page lifts the Ask button and the toasts by the tallest. */
const visibleHeights = new Map<string, number>();

function publishLift() {
	document.documentElement.style.setProperty(
		LIFT_VAR,
		`${replyLift(visibleHeights.values())}px`
	);
}

/**
 * The bottom padding of the nearest scrolling ancestor. A sticky box measures
 * its `bottom` from inside that padding, not from the screen's edge.
 */
function scrollerPadding(element: HTMLElement | null): number {
	let node = element?.parentElement ?? null;
	while (node) {
		const style = getComputedStyle(node);
		if (SCROLLS.test(style.overflowY)) {
			return Number.parseFloat(style.paddingBottom) || 0;
		}
		node = node.parentElement;
	}
	return 0;
}

/** The distance the on-screen keyboard covers, kept up to date. */
function useKeyboardInset(): number {
	const [inset, setInset] = useState(0);
	useEffect(() => {
		const viewport = window.visualViewport;
		if (!viewport) {
			return;
		}
		const update = () =>
			setInset(
				keyboardInset({
					layoutHeight: window.innerHeight,
					viewportHeight: viewport.height,
					viewportOffsetTop: viewport.offsetTop,
				})
			);
		update();
		viewport.addEventListener("resize", update);
		viewport.addEventListener("scroll", update);
		return () => {
			viewport.removeEventListener("resize", update);
			viewport.removeEventListener("scroll", update);
		};
	}, []);
	return inset;
}

/**
 * The reply box at the foot of a thread. It sticks to the bottom of the
 * screen while the thread runs below it, like the input of an AI chat, and
 * rests at the end of the thread once that is in view, so the last reply is
 * never covered. On a phone it stands above the tab bar and above the
 * on-screen keyboard.
 */
export function FloatingReply({
	authenticated,
	id,
	loginHref,
	onChange,
	onSubmit,
	saving,
	value,
}: {
	authenticated: boolean;
	id: string;
	loginHref: string;
	onChange: (value: string) => void;
	onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
	saving: boolean;
	value: string;
}) {
	const box = useRef<HTMLDivElement>(null);
	const field = useRef<HTMLTextAreaElement>(null);
	const inset = useKeyboardInset();
	const bottom = keyboardBottom(
		inset,
		inset > 0 ? scrollerPadding(box.current) : 0
	);

	// The field is one line tall until the words need more, then scrolls.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the value is what changes the height
	useLayoutEffect(() => {
		const textarea = field.current;
		if (!textarea) {
			return;
		}
		textarea.style.height = "auto";
		const { height, scrolls } = fitTextarea(textarea.scrollHeight);
		textarea.style.height = `${height}px`;
		textarea.style.overflowY = scrolls ? "auto" : "hidden";
	}, [value]);

	// While the box is on screen, the Ask button and the toasts stand above it.
	useEffect(() => {
		const element = box.current;
		if (!element) {
			return;
		}
		let inView = false;
		const publish = () => {
			if (inView) {
				visibleHeights.set(id, element.getBoundingClientRect().height);
			} else {
				visibleHeights.delete(id);
			}
			publishLift();
		};
		const seen = new IntersectionObserver(([entry]) => {
			inView = Boolean(entry?.isIntersecting);
			publish();
		});
		const sized = new ResizeObserver(publish);
		seen.observe(element);
		sized.observe(element);
		return () => {
			seen.disconnect();
			sized.disconnect();
			visibleHeights.delete(id);
			publishLift();
		};
	}, [id]);

	// Below lg the page's scroll area (main, pb-24) already ends 96px above the
	// screen's edge, and a sticky box measures from there. The tab bar, the Ask
	// button and the toasts sit at 86px + the safe area, so the box comes down
	// by the 10px difference to stand on the same line, under the Ask button.
	return (
		<div
			className="sticky bottom-[calc(max(14px,env(safe-area-inset-bottom,0px))-10px)] z-30 mx-auto mt-3.5 w-full max-w-xl lg:bottom-6"
			ref={box}
			style={bottom === null ? undefined : { bottom }}
		>
			{authenticated ? (
				<form
					className="flex items-end gap-2 rounded-3xl bg-popover py-2 pr-2 pl-4 text-popover-foreground shadow-[0_0_0_1px_color-mix(in_oklch,var(--foreground)_8%,transparent),0_12px_32px_-12px_rgb(0_0_0/0.22)] focus-within:shadow-[0_0_0_2px_color-mix(in_oklch,var(--foreground)_22%,transparent),0_12px_32px_-12px_rgb(0_0_0/0.22)]"
					onSubmit={onSubmit}
				>
					<label className="sr-only" htmlFor={id}>
						Write a reply
					</label>
					<textarea
						className="min-w-0 flex-1 resize-none self-center bg-transparent py-1 text-[14px] leading-6 outline-none placeholder:text-foreground/40"
						id={id}
						maxLength={800}
						onChange={(event) => onChange(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
								event.preventDefault();
								event.currentTarget.form?.requestSubmit();
							}
						}}
						placeholder="Write a reply"
						ref={field}
						rows={1}
						style={{ maxHeight: REPLY_MAX_HEIGHT }}
						value={value}
					/>
					<Button
						aria-label="Post reply"
						className="rounded-full"
						disabled={!value.trim() || saving}
						size="icon"
						type="submit"
					>
						<ArrowUp className="size-4" strokeWidth={2.25} />
					</Button>
				</form>
			) : (
				<div className="flex items-center justify-between gap-3 rounded-3xl bg-popover py-2 pr-2 pl-5 text-popover-foreground shadow-[0_0_0_1px_color-mix(in_oklch,var(--foreground)_8%,transparent),0_12px_32px_-12px_rgb(0_0_0/0.22)]">
					<p className="text-[14px] text-foreground/65">Sign in to reply</p>
					<Link
						className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-foreground px-5 font-medium text-[14px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring"
						href={loginHref}
					>
						Sign in
					</Link>
				</div>
			)}
		</div>
	);
}
