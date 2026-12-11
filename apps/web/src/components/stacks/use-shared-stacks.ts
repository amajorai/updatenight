"use client";

import type { SharedStackSummary } from "@updatenight/types/stack";
import { useEffect, useState } from "react";
import { apiGet } from "@/src/lib/api";
import { authClient } from "@/src/lib/auth-client";

/**
 * Who is signed in on the Stack page and the stacks they have shared. The
 * list is read once per sign-in; the page keeps it current as stacks are
 * made, updated and deleted there.
 */
export function useSharedStacks() {
	const { data: session, isPending } = authClient.useSession();
	const [mounted, setMounted] = useState(false);
	const [stacks, setStacks] = useState<SharedStackSummary[]>([]);
	const userId = mounted ? session?.user?.id : undefined;

	useEffect(() => {
		setMounted(true);
	}, []);

	useEffect(() => {
		if (!userId) {
			setStacks([]);
			return;
		}
		let current = true;
		apiGet<{ items: SharedStackSummary[] }>("/api/stacks/mine")
			.then((result) => {
				if (current) {
					setStacks(result.items);
				}
			})
			.catch(() => {
				// Without the list the page still works; the section stays away.
			});
		return () => {
			current = false;
		};
	}, [userId]);

	return {
		ownerName: session?.user?.name,
		/** False until the browser knows whether someone is signed in. */
		ready: mounted && !isPending,
		setStacks,
		signedIn: Boolean(userId),
		stacks,
	};
}
