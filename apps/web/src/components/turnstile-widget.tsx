"use client";

import { Button } from "@updatenight/ui/components/button";
import { useTheme } from "next-themes";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	CAPTCHA_WORDS,
	loadTurnstile,
	TURNSTILE_SITE_KEY,
	turnstileTheme,
} from "@/src/lib/turnstile";
import { type CheckEvents, drawCheck } from "@/src/lib/turnstile-check";

type Appearance = "always" | "interaction-only";

/** How often finished() looks again. */
const POLL_MS = 150;

/** After this long without Cloudflare's script the form says so. */
const LOAD_LIMIT_MS = 15_000;

/**
 * How long a form with a hidden check waits for it: the script has to load,
 * and the check itself took up to 7 seconds on the live site.
 */
export const HIDDEN_CHECK_TIMEOUT_MS = 20_000;

/** The Turnstile check of one form (src/lib/turnstile.ts). */
export interface TurnstileCheck {
	/**
	 * Why the form cannot be sent yet, in plain words; undefined when it can
	 * (always, in a build without a site key).
	 */
	blocker: () => string | undefined;
	/**
	 * Waits until the check is done or failed, or the time is up. A form with
	 * a hidden check calls it on submit: that starts the check, or starts it
	 * again after it failed.
	 */
	finished: (timeoutMs: number) => Promise<void>;
	/** Call it after every request that used the token, which works once. */
	reset: () => void;
	/** The token for the next request; undefined without one. */
	token: () => string | undefined;
	/** The widget to put in the form; null while there is nothing to draw. */
	widget: ReactNode;
}

/**
 * Cloudflare Turnstile for one form, in managed mode, in the site's light or
 * dark theme. A build without NEXT_PUBLIC_TURNSTILE_SITE_KEY draws nothing
 * and every form works as it did before.
 *
 * - "always" (sign in, sign up, forgot password): drawn with the form.
 *   After a request a fresh check is drawn; after a failure the form shows
 *   "Try again".
 * - "interaction-only" (the email buttons of the account page): nothing is
 *   loaded or drawn until finished() asks for it, and it is taken away after
 *   the request. The form says what went wrong; its button tries again.
 */
export function useTurnstile({
	appearance = "always",
	siteKey = TURNSTILE_SITE_KEY,
}: {
	/** "interaction-only" stays hidden unless Cloudflare needs a click. */
	appearance?: Appearance;
	siteKey?: string;
} = {}): TurnstileCheck {
	const onDemand = appearance === "interaction-only";
	// Refs, not state: the forms read them inside submit handlers made on an
	// earlier render.
	const tokenRef = useRef<string | undefined>(undefined);
	const failedRef = useRef(false);
	const interactiveRef = useRef(false);
	// The check that is drawn now, 0 for none. A new number draws a new one.
	const [run, setRun] = useState(onDemand ? 0 : 1);
	const runRef = useRef(run);
	const countRef = useRef(1);
	const [failed, setFailed] = useState(false);

	const show = useCallback((next: number) => {
		tokenRef.current = undefined;
		failedRef.current = false;
		interactiveRef.current = false;
		runRef.current = next;
		setFailed(false);
		setRun(next);
	}, []);
	const begin = useCallback(() => {
		countRef.current += 1;
		show(countRef.current);
	}, [show]);
	const reset = useCallback(() => {
		if (onDemand) {
			show(0);
		} else {
			begin();
		}
	}, [begin, onDemand, show]);

	const events = useMemo<CheckEvents>(
		() => ({
			onExpired: () => {
				if (onDemand) {
					show(0);
				} else {
					tokenRef.current = undefined;
				}
			},
			onFailure: () => {
				tokenRef.current = undefined;
				failedRef.current = true;
				setFailed(true);
			},
			onInteractive: () => {
				interactiveRef.current = true;
			},
			onToken: (value) => {
				tokenRef.current = value;
				failedRef.current = false;
				setFailed(false);
			},
		}),
		[onDemand, show]
	);

	const blocker = useCallback(() => {
		if (!siteKey || tokenRef.current) {
			return;
		}
		if (failedRef.current) {
			return CAPTCHA_WORDS.unavailable;
		}
		// Nobody can complete a check that shows nothing.
		return onDemand && !interactiveRef.current
			? CAPTCHA_WORDS.slow
			: CAPTCHA_WORDS.missing;
	}, [onDemand, siteKey]);

	const finished = useCallback(
		async (timeoutMs: number) => {
			if (!siteKey) {
				return;
			}
			if (onDemand && (runRef.current === 0 || failedRef.current)) {
				begin();
			}
			const end = Date.now() + timeoutMs;
			while (!(tokenRef.current || failedRef.current) && Date.now() < end) {
				await new Promise((resolve) => setTimeout(resolve, POLL_MS));
			}
		},
		[begin, onDemand, siteKey]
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
		widget:
			siteKey && run > 0 ? (
				<div data-testid="turnstile">
					<TurnstileBox
						appearance={appearance}
						events={events}
						key={run}
						siteKey={siteKey}
					/>
					{failed && !onDemand ? <CheckFailed onRetry={begin} /> : null}
				</div>
			) : null,
	};
}

/** Under a check that gave up: what happened, and a button for a new one. */
export function CheckFailed({ onRetry }: { onRetry: () => void }) {
	return (
		<div className="mt-2 flex flex-col items-center gap-2">
			<p className="text-center text-destructive text-sm" role="alert">
				{CAPTCHA_WORDS.unavailable}
			</p>
			<Button onClick={onRetry} size="sm" type="button" variant="outline">
				Try again
			</Button>
		</div>
	);
}

function TurnstileBox({
	appearance,
	events,
	siteKey,
}: {
	appearance: Appearance;
	events: CheckEvents;
	siteKey: string;
}) {
	const box = useRef<HTMLDivElement>(null);
	const { resolvedTheme } = useTheme();
	const theme = turnstileTheme(resolvedTheme);

	useEffect(() => {
		let cancelled = false;
		let remove: (() => void) | undefined;
		// A script that hangs gives no error. When it comes later after all,
		// the check still starts, and its token takes the message away.
		const limit = setTimeout(events.onFailure, LOAD_LIMIT_MS);
		loadTurnstile()
			.then((turnstile) => {
				clearTimeout(limit);
				const container = box.current;
				if (cancelled || !container) {
					return;
				}
				remove = drawCheck(turnstile, container, {
					...events,
					appearance,
					siteKey,
					theme,
				});
			})
			.catch(() => {
				clearTimeout(limit);
				if (!cancelled) {
					events.onFailure();
				}
			});
		return () => {
			cancelled = true;
			clearTimeout(limit);
			remove?.();
		};
	}, [appearance, events, siteKey, theme]);

	return (
		<div
			className={
				appearance === "always" ? "flex min-h-[65px] justify-center" : ""
			}
			ref={box}
		/>
	);
}
