"use client";

import type { SocialProviderId } from "@updatenight/auth/social-providers";
import { useEffect, useState } from "react";
import { apiGet } from "@/src/lib/api";

interface SignInProvidersAnswer {
	providers: SocialProviderId[];
}

let request: Promise<SocialProviderId[]> | null = null;

/**
 * The social sign-in providers the server registers, asked once per page
 * load. A failed request counts as none, so the email form stays the only
 * way in rather than a button that cannot work; the next page asks again.
 */
export function loadSignInProviders(): Promise<SocialProviderId[]> {
	request ??= apiGet<SignInProvidersAnswer>("/api/sign-in-providers").then(
		(answer) => (Array.isArray(answer.providers) ? answer.providers : []),
		() => {
			request = null;
			return [];
		}
	);
	return request;
}

/** Forgets the cached answer (tests). */
export function resetSignInProviders(): void {
	request = null;
}

/** The form does not wait longer than this for the list. */
const WAIT_MS = 2000;

/**
 * The providers the server registers, null while asking. The form waits for
 * the answer, so its buttons do not push the fields down once it shows; a
 * server that is slow to say leaves the email form.
 */
export function useSignInProviders(): readonly SocialProviderId[] | null {
	const [providers, setProviders] = useState<
		readonly SocialProviderId[] | null
	>(null);

	useEffect(() => {
		let current = true;
		loadSignInProviders().then((answer) => {
			if (current) {
				setProviders(answer);
			}
		});
		const waited = window.setTimeout(
			() => setProviders((now) => now ?? []),
			WAIT_MS
		);
		return () => {
			current = false;
			window.clearTimeout(waited);
		};
	}, []);

	return providers;
}
