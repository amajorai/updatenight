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

/**
 * True once the server says it registers `provider`. False while asking and
 * when it does not, so the button for it is simply not shown.
 */
export function useSignInProvider(provider: SocialProviderId): boolean {
	const [enabled, setEnabled] = useState(false);

	useEffect(() => {
		let current = true;
		loadSignInProviders().then((providers) => {
			if (current) {
				setEnabled(providers.includes(provider));
			}
		});
		return () => {
			current = false;
		};
	}, [provider]);

	return enabled;
}
