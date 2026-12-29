"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type AskedQuestion, onAsk } from "./ask-event";

/**
 * The questions asked from the composer dock, oldest first, kept until the
 * chat has sent them: its code loads on the first question.
 */
export function useAskedQuestions(listening: boolean, onNew: () => void) {
	const [asked, setAsked] = useState<AskedQuestion[]>([]);
	const count = useRef(0);
	const opened = useRef(onNew);
	opened.current = onNew;
	useEffect(() => {
		if (!listening) {
			return;
		}
		return onAsk((text) => {
			count.current += 1;
			const id = count.current;
			setAsked((waiting) => [...waiting, { id, text }]);
			opened.current();
		});
	}, [listening]);
	const onSent = useCallback(
		(id: number) =>
			setAsked((waiting) => waiting.filter((question) => question.id !== id)),
		[]
	);
	return { asked, onSent };
}

/**
 * Sends the waiting questions one at a time, each when the saved chat is
 * there and no answer is streaming.
 */
export function useSendAsked({
	asked,
	free,
	onSent,
	send,
}: {
	asked: AskedQuestion[];
	/** The chat can take a message now. */
	free: boolean;
	onSent: (id: number) => void;
	send: (text: string) => void;
}) {
	// The saved chat starts to load right after the first draw, so nothing is
	// sent before that, or it would go to a chat that is about to be replaced.
	const [drawn, setDrawn] = useState(false);
	useEffect(() => setDrawn(true), []);
	const sent = useRef(0);
	const latest = useRef(send);
	latest.current = send;
	const next = asked[0];
	useEffect(() => {
		if (!(drawn && free && next) || next.id <= sent.current) {
			return;
		}
		sent.current = next.id;
		latest.current(next.text);
		onSent(next.id);
	}, [drawn, free, next, onSent]);
}
