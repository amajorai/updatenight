"use client";

import type { CommunityAuthor } from "@updatenight/types";
import { useEffect, useRef, useState } from "react";
import { keyboardBottom, keyboardInset, replyLift } from "./reply-float";
import { ReplyForm } from "./reply-form";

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
 * never covered. It serves the thread under a post on a wide screen; a
 * phone answers in the bottom sheet. Should a narrow window show it, it
 * still stands above the tab bar and the on-screen keyboard.
 */
export function FloatingReply({
	authenticated,
	error,
	fieldRef,
	id,
	loginHref,
	onCancelReplyTo,
	onChange,
	onSubmit,
	replyTo,
	saving,
	value,
}: {
	authenticated: boolean;
	error?: string | null;
	fieldRef: React.RefObject<HTMLTextAreaElement | null>;
	id: string;
	loginHref: string;
	onCancelReplyTo?: () => void;
	onChange: (value: string) => void;
	onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
	replyTo?: CommunityAuthor | null;
	saving: boolean;
	value: string;
}) {
	const box = useRef<HTMLDivElement>(null);
	const inset = useKeyboardInset();
	const bottom = keyboardBottom(
		inset,
		inset > 0 ? scrollerPadding(box.current) : 0
	);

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
			<ReplyForm
				authenticated={authenticated}
				error={error}
				fieldRef={fieldRef}
				id={id}
				loginHref={loginHref}
				onCancelReplyTo={onCancelReplyTo}
				onChange={onChange}
				onSubmit={onSubmit}
				replyTo={replyTo}
				saving={saving}
				value={value}
			/>
		</div>
	);
}
