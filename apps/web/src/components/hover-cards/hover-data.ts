import { useEffect, useState } from "react";
import { apiGet } from "@/src/lib/api";

/** What a hover card is about: a person, a publisher, a tool or a story. */
export type HoverTarget =
	| { handle: string; type: "person" }
	| { slug: string; type: "publisher" }
	| { kind: string; slug: string; type: "entry" }
	| { id: string; type: "news" };

/** The public API answer each card reads, by the kind of thing it shows. */
export function hoverPath(target: HoverTarget): string {
	switch (target.type) {
		case "person":
			return `/api/community/people/${encodeURIComponent(target.handle)}`;
		case "publisher":
			return `/api/brands/${encodeURIComponent(target.slug)}`;
		case "entry":
			return `/api/entries/${encodeURIComponent(target.kind)}/${encodeURIComponent(target.slug)}`;
		default:
			return `/api/news/${encodeURIComponent(target.id)}`;
	}
}

/**
 * One request per thing for the whole visit: a card opened twice, or the
 * same person on ten rows, asks the API once. A failed answer is forgotten,
 * so the next hover tries again.
 */
const answers = new Map<string, Promise<unknown>>();

function load<T>(path: string): Promise<T> {
	let answer = answers.get(path);
	if (!answer) {
		answer = apiGet<T>(path).catch((error: unknown) => {
			answers.delete(path);
			throw error;
		});
		answers.set(path, answer);
	}
	return answer as Promise<T>;
}

export type HoverState<T> =
	| { data: T; status: "ready" }
	| { status: "failed" }
	| { status: "loading" };

/** Reads the answer for a card while it is open. */
export function useHoverData<T>(path: string): HoverState<T> {
	const [state, setState] = useState<HoverState<T>>({ status: "loading" });
	useEffect(() => {
		let live = true;
		load<T>(path).then(
			(data) => live && setState({ data, status: "ready" }),
			() => live && setState({ status: "failed" })
		);
		return () => {
			live = false;
		};
	}, [path]);
	return state;
}

const LEADING_WWW = /^www\./;

/** The host of a link, without "www.", for a quiet line under a card. */
export function hostOf(url?: string | null): string | undefined {
	if (!url) {
		return;
	}
	try {
		return new URL(url).hostname.replace(LEADING_WWW, "");
	} catch {
		return;
	}
}

/** A count in few letters: 1.2k, 34k. */
export function shortCount(value: number): string {
	return new Intl.NumberFormat("en", {
		maximumFractionDigits: 1,
		notation: "compact",
	}).format(value);
}
