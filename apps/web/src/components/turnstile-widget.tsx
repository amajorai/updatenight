"use client";

import { useTheme } from "next-themes";
import {
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	CAPTCHA_WORDS,
	loadTurnstile,
	TURNSTILE_SITE_KEY,
	turnstileTheme,
} from "@/src/lib/turnstile";

type Appearance = "always" | "interaction-only";

/** How often finished() looks again. */
const POLL_MS = 150;

/** The Turnstile check of one form (src/lib/turnstile.ts). */
export interface TurnstileCheck {
	/**
	 * Why the form cannot be sent yet, in plain words; undefined when it can
	 * (always, in a build without a site key).
	 */
	blocker: () => string | undefined;
	/**
	 * Waits until the check is done or failed, or the time is up. A form with
	 * a hidden check calls it on submit: there the check can still be running
	 * and the person can not see that.
	 */
	finished: (timeoutMs: number) => Promise<void>;
	/** Draws a fresh check; call it after every request that used the token. */
	reset: () => void;
	/** The token for the next request; undefined without one. */
	token: () => string | undefined;
	/** The widget to put in the form; null in a build without a site key. */
	widget: ReactNode;
}

/**
 * Cloudflare Turnstile for one form, in managed mode, in the site's light or
 * dark theme. A build without NEXT_PUBLIC_TURNSTILE_SITE_KEY draws nothing
 * and every form works as it did before.
 *
 * Each token works once: reset after a request, whatever its answer.
 */
export function useTurnstile({
	appearance = "always",
	siteKey = TURNSTILE_SITE_KEY,
}: {
	/** "interaction-only" stays hidden unless Cloudflare needs a click. */
	appearance?: Appearance;
	siteKey?: string;
} = {}): TurnstileCheck {
	// Refs, not state: the forms read them inside submit handlers made on an
	// earlier render.
	const tokenRef = useRef<string | undefined>(undefined);
	const failedRef = useRef(false);
	const widgetRef = useRef<string | undefined>(undefined);
	const [failed, setFailed] = useState(false);

	const onToken = useCallback((value: string | undefined) => {
		tokenRef.current = value;
		if (value) {
			failedRef.current = false;
			setFailed(false);
		}
	}, []);
	const onFailure = useCallback(() => {
		tokenRef.current = undefined;
		failedRef.current = true;
		setFailed(true);
	}, []);

	const reset = useCallback(() => {
		tokenRef.current = undefined;
		const id = widgetRef.current;
		if (id && window.turnstile) {
			window.turnstile.reset(id);
		}
	}, []);

	const blocker = useCallback(() => {
		if (!siteKey) {
			return;
		}
		if (failedRef.current) {
			return CAPTCHA_WORDS.unavailable;
		}
		return tokenRef.current ? undefined : CAPTCHA_WORDS.missing;
	}, [siteKey]);

	const finished = useCallback(
		async (timeoutMs: number) => {
			const end = Date.now() + timeoutMs;
			while (
				siteKey &&
				!(tokenRef.current || failedRef.current) &&
				Date.now() < end
			) {
				await new Promise((resolve) => setTimeout(resolve, POLL_MS));
			}
		},
		[siteKey]
	);

	const token = useCallback(
		() => (siteKey ? tokenRef.current : undefined),
		[siteKey]
	);

	return {
		blocker,
		finished,
		reset,
		token,
		widget: siteKey ? (
			<TurnstileBox
				appearance={appearance}
				failed={failed}
				onFailure={onFailure}
				onToken={onToken}
				siteKey={siteKey}
				widgetRef={widgetRef}
			/>
		) : null,
	};
}

function TurnstileBox({
	appearance,
	failed,
	onFailure,
	onToken,
	siteKey,
	widgetRef,
}: {
	appearance: Appearance;
	failed: boolean;
	onFailure: () => void;
	onToken: (value: string | undefined) => void;
	siteKey: string;
	widgetRef: RefObject<string | undefined>;
}) {
	const box = useRef<HTMLDivElement>(null);
	const { resolvedTheme } = useTheme();
	const theme = turnstileTheme(resolvedTheme);

	useEffect(() => {
		let cancelled = false;
		let id: string | undefined;
		onToken(undefined);
		loadTurnstile().then(
			(turnstile) => {
				const container = box.current;
				if (cancelled || !container) {
					return;
				}
				id = turnstile.render(container, {
					appearance,
					callback: (value) => onToken(value),
					// Handled here: the form says what went wrong.
					"error-callback": () => {
						onFailure();
						return true;
					},
					"expired-callback": () => onToken(undefined),
					sitekey: siteKey,
					theme,
				});
				widgetRef.current = id;
			},
			() => {
				if (!cancelled) {
					onFailure();
				}
			}
		);
		return () => {
			cancelled = true;
			if (id) {
				window.turnstile?.remove(id);
			}
			widgetRef.current = undefined;
		};
	}, [appearance, onFailure, onToken, siteKey, theme, widgetRef]);

	return (
		<div data-testid="turnstile">
			<div
				className={
					appearance === "always" ? "flex min-h-[65px] justify-center" : ""
				}
				ref={box}
			/>
			{failed ? (
				<p className="mt-2 text-center text-destructive text-sm" role="alert">
					{CAPTCHA_WORDS.unavailable}
				</p>
			) : null}
		</div>
	);
}
