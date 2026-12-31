"use client";

import type { SharedStackSummary } from "@updatenight/types/stack";
import { useCallback, useEffect, useRef, useState } from "react";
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
	const [failed, setFailed] = useState(false);
	// Counts the reads, so only the answer of the last one is used.
	const reads = useRef(0);
	const userId = mounted ? session?.user?.id : undefined;

	useEffect(() => {
		setMounted(true);
	}, []);

	const load = useCallback(() => {
		reads.current += 1;
		const read = reads.current;
		if (!userId) {
			return;
		}
		apiGet<{ items: SharedStackSummary[] }>("/api/stacks/mine")
			.then((result) => {
				if (read === reads.current) {
					setStacks(result.items);
					setFailed(false);
				}
			})
			.catch(() => {
				if (read === reads.current) {
					setFailed(true);
				}
			});
	}, [userId]);

	useEffect(() => {
		// Never the list of whoever was signed in before.
		setStacks([]);
		setFailed(false);
		load();
		return () => {
			reads.current += 1;
		};
	}, [load]);

	return {
		/** True when the list could not be loaded, until a try works. */
		failed,
		ownerName: session?.user?.name,
		/** False until the browser knows whether someone is signed in. */
		ready: mounted && !isPending,
		/** Reads the list again. */
		retry: load,
		setStacks,
		signedIn: Boolean(userId),
		stacks,
	};
}
