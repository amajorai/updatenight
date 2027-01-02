"use client";

import { READ_MS } from "@updatenight/types";
import { type RefObject, useCallback, useEffect, useRef } from "react";
import { isInView } from "@/src/lib/feed-reading/visit";
import { scrollArea } from "@/src/lib/scroll-area";

/** Often enough to see half a screen of a very tall post come in. */
const STEPS = Array.from({ length: 51 }, (_, step) => step / 50);

/**
 * Tells which rows were read: enough of the row in view for a second, in a
 * window the reader has in front. `watch` takes the rows as they mount.
 */
export function useReadRows({
	list,
	onRead,
}: {
	list: RefObject<HTMLElement | null>;
	onRead: (key: string) => void;
}) {
	const rows = useRef(new Map<HTMLElement, string>());
	const timers = useRef(new Map<Element, number>());
	const observer = useRef<IntersectionObserver | null>(null);
	const read = useRef(onRead);
	read.current = onRead;

	const stop = useCallback((row: Element) => {
		window.clearTimeout(timers.current.get(row));
		timers.current.delete(row);
	}, []);

	useEffect(() => {
		if (!list.current) {
			return;
		}
		const watching = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					const { boundingClientRect, intersectionRect, rootBounds, target } =
						entry;
					const inView =
						!document.hidden &&
						isInView({
							row: boundingClientRect.height,
							seen: intersectionRect.height,
							view: rootBounds?.height ?? window.innerHeight,
						});
					if (!inView) {
						stop(target);
					} else if (!timers.current.has(target)) {
						const done = () => {
							const key = rows.current.get(target as HTMLElement);
							if (key) {
								read.current(key);
							}
						};
						timers.current.set(target, window.setTimeout(done, READ_MS));
					}
				}
			},
			{ root: scrollArea(list.current), threshold: STEPS }
		);
		const watchAll = () => {
			for (const row of rows.current.keys()) {
				watching.observe(row);
			}
		};
		const stopAll = () => {
			watching.disconnect();
			for (const row of [...timers.current.keys()]) {
				stop(row);
			}
		};
		// Another browser tab in front: the second starts again after.
		const turn = () => {
			stopAll();
			if (!document.hidden) {
				watchAll();
			}
		};
		observer.current = watching;
		watchAll();
		document.addEventListener("visibilitychange", turn);
		return () => {
			observer.current = null;
			document.removeEventListener("visibilitychange", turn);
			stopAll();
		};
	}, [list, stop]);

	return useCallback(
		(key: string, row: HTMLElement) => {
			rows.current.set(row, key);
			observer.current?.observe(row);
			return () => {
				rows.current.delete(row);
				observer.current?.unobserve(row);
				stop(row);
			};
		},
		[stop]
	);
}
