"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { NewsletterFailure, NewsletterResult } from "@/src/lib/newsletter";
import { currentToken, takeTokenOut } from "./link-token";

export type TokenLoad<T> =
	/** The page was opened without a token: a reload, the back button, or a bare address. */
	| { state: "no-link" }
	| { state: "loading" }
	| { reason: NewsletterFailure; state: "failed" }
	| { data: T; state: "ready" };

/**
 * True when a failure means the link itself is bad. Anything else (too many
 * tries, a server error, no connection) is passing, so the page asks the
 * reader to try again instead of calling a good link broken.
 */
export function linkIsBroken(reason: NewsletterFailure): boolean {
	return reason === "invalid" || reason === "expired" || reason === "not-found";
}

/** Where a page stands before its first answer. */
export function firstLoad<T>(token: string): TokenLoad<T> {
	return token ? { state: "loading" } : { state: "no-link" };
}

/** Where a page stands once the server answered what its link is about. */
export function loadAnswer<T>(result: NewsletterResult<T>): TokenLoad<T> {
	return result.ok
		? { state: "ready", data: result.data }
		: { state: "failed", reason: result.reason };
}

/**
 * The token of the email link the page was opened from; "" when it has
 * none. The page keeps the token in state and takes it out of the address
 * bar as soon as it is shown (link-token.ts says why), so the token stays
 * the same when the address no longer has it.
 */
export function useEmailToken(): string {
	const inAddress = useSearchParams().get("token") ?? "";
	const [held, setHeld] = useState(inAddress);
	// Another email link opened in the same tab replaces the held token.
	if (inAddress && inAddress !== held) {
		setHeld(inAddress);
	}
	useEffect(() => {
		if (inAddress) {
			takeTokenOut(window);
		}
	}, [inAddress]);
	return currentToken(inAddress, held);
}

/**
 * Reads what an email link is about when the page opens. Reading changes
 * nothing on the server, so a mail scanner that opens the link does no harm.
 * `setData` lets the page show the answer of a later change.
 */
export function useTokenLoad<T>(
	token: string,
	load: (token: string) => Promise<NewsletterResult<T>>
): [TokenLoad<T>, (data: T) => void] {
	const [loaded, setLoaded] = useState<TokenLoad<T>>(() => firstLoad(token));

	useEffect(() => {
		if (!token) {
			setLoaded({ state: "no-link" });
			return;
		}
		let stale = false;
		setLoaded({ state: "loading" });
		load(token).then((result) => {
			if (!stale) {
				setLoaded(loadAnswer(result));
			}
		});
		return () => {
			stale = true;
		};
	}, [token, load]);

	return [loaded, (data: T) => setLoaded({ state: "ready", data })];
}
