"use client";

import type {
	LinkedSocialAccount,
	MySocialLinks,
} from "@updatenight/types/social-links";
import { useEffect } from "react";
import {
	createLiveState,
	mySocialLinks,
	useLiveState,
} from "@/src/lib/live-state";
import { loadMySocialLinks } from "@/src/lib/social-links";

/**
 * Which linked accounts a new post goes to as well. The server remembers the
 * member's last choice; what they change here wins until it is sent.
 */

const FRESH_MS = 60_000;

const picks = createLiveState<Record<string, boolean>>();
let off = false;
let readAt = 0;

/** The accounts a post can go to: with the plan, and a sign-in that works. */
export function openAccounts(
	links: MySocialLinks | undefined
): LinkedSocialAccount[] {
	return links?.allowed
		? links.accounts.filter((account) => !account.needsRelink)
		: [];
}

/** With the plan, the accounts that have to be linked again first. */
export function closedAccounts(
	links: MySocialLinks | undefined
): LinkedSocialAccount[] {
	return links?.allowed
		? links.accounts.filter((account) => account.needsRelink)
		: [];
}

export function isPicked(
	account: LinkedSocialAccount,
	changed: Record<string, boolean> | undefined
): boolean {
	return changed?.[account.id] ?? account.selected;
}

export function pickAccount(id: string, picked: boolean) {
	picks.set("me", { ...picks.get("me"), [id]: picked });
}

/**
 * The picked accounts for a new post, none picked included, so the server
 * remembers that too. Undefined when there is nothing to pick from.
 */
export function crossPostTo(): string[] | undefined {
	const accounts = openAccounts(mySocialLinks.get("me"));
	const changed = picks.get("me");
	return accounts.length > 0
		? accounts
				.filter((account) => isPicked(account, changed))
				.map((account) => account.id)
		: undefined;
}

/** The accounts and the choice, read once more when they are a minute old. */
export function useCrossPostChoice() {
	const links = useLiveState(mySocialLinks, "me");
	const changed = useLiveState(picks, "me");
	useEffect(() => {
		if (off || (mySocialLinks.get("me") && Date.now() - readAt < FRESH_MS)) {
			return;
		}
		readAt = Date.now();
		loadMySocialLinks().then((next) => {
			if (next === "off") {
				off = true;
			} else if (next) {
				mySocialLinks.sync("me", next);
			}
		});
	}, []);
	return {
		accounts: openAccounts(links),
		changed,
		closed: closedAccounts(links),
	};
}
