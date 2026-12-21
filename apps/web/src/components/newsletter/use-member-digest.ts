"use client";

import { useEffect, useState } from "react";
import { authClient } from "@/src/lib/auth-client";
import { myNewsletter, useLiveState } from "@/src/lib/live-state";
import { getMyNewsletter, type MyNewsletter } from "@/src/lib/newsletter";
import type { SignedInAccount } from "./member-signup";

/**
 * One read of the member's digest settings (GET /me) per account and tab.
 * A page can hold several signup fields (the rail, the footer), and they all
 * share this read and the live copy the account page writes too, so a change
 * in one shows in all of them.
 */
let read: {
	done: boolean;
	promise: Promise<MyNewsletter | null>;
	userId: string;
} | null = null;

export function loadMyNewsletter(userId: string): Promise<MyNewsletter | null> {
	// A read for this account is in flight, or its answer is still the live
	// copy (sign-out clears the copy, so the next sign-in reads again).
	if (
		read?.userId === userId &&
		(!read.done || myNewsletter.get("me") !== undefined)
	) {
		return read.done
			? Promise.resolve(myNewsletter.get("me") ?? null)
			: read.promise;
	}
	const current = {
		done: false,
		userId,
		promise: getMyNewsletter().then((result) => {
			current.done = true;
			if (!result.ok) {
				// Not kept: the next field or click asks again.
				if (read === current) {
					read = null;
				}
				return null;
			}
			myNewsletter.set("me", result.data);
			return result.data;
		}),
	};
	read = current;
	return current.promise;
}

/**
 * Reads the member's settings again after something that is not one of the
 * fields changed them: the confirm page links the reader to the account. A
 * failed read keeps the copy there is.
 */
export async function reloadMyNewsletter(): Promise<void> {
	const result = await getMyNewsletter();
	if (result.ok) {
		myNewsletter.set("me", result.data);
	}
}

export type MemberDigest =
	| { status: "signed-out" }
	| {
			account: SignedInAccount;
			/** Null while the settings load, and when they could not be read. */
			me: MyNewsletter | null;
			status: "loading" | "ready" | "failed";
			userId: string;
	  };

/** The signed-in member and their digest settings; "signed-out" for a visitor. */
export function useMemberDigest(): MemberDigest {
	const { data: session } = authClient.useSession();
	const user = session?.user;
	const userId = user?.id ?? null;
	const [loaded, setLoaded] = useState<{ ok: boolean; userId: string } | null>(
		null
	);
	const live = useLiveState(myNewsletter, "me");

	useEffect(() => {
		if (!userId) {
			return;
		}
		let active = true;
		loadMyNewsletter(userId).then((data) => {
			if (active) {
				setLoaded({ ok: data !== null, userId });
			}
		});
		return () => {
			active = false;
		};
	}, [userId]);

	if (!(user && userId)) {
		return { status: "signed-out" };
	}
	const account = { email: user.email, verified: user.emailVerified === true };
	if (loaded?.userId !== userId) {
		return { account, me: null, status: "loading", userId };
	}
	if (!loaded.ok) {
		return { account, me: null, status: "failed", userId };
	}
	return { account, me: live ?? null, status: "ready", userId };
}
