import type { TurnstileApi, TurnstileOptions } from "./turnstile";

/**
 * How long a failed check waits before each new try. After the last one it
 * stops and the form offers "Try again". Cloudflare's own retry (`retry:
 * "auto"`) has no limit: where its challenge can not be reached it starts
 * over every 8 seconds for as long as the page is open, and that kept the
 * account page busy (#283).
 */
export const RETRY_DELAYS_MS: readonly number[] = [1500, 4000];

/**
 * Errors that a new try can not solve: a wrong or switched off site key, a
 * domain that is not allowed, a wrong clock on the device.
 * developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes
 */
const FINAL_ERRORS: ReadonlySet<string> = new Set([
	"110100",
	"110110",
	"110200",
	"200100",
	"400020",
	"400021",
	"400070",
]);

export function canRetry(code: unknown): boolean {
	return !FINAL_ERRORS.has(String(code));
}

/** What a form hears about its check. */
export interface CheckEvents {
	/** The token ran out before it was used. */
	onExpired: () => void;
	/** No token, and no more tries on its own. */
	onFailure: () => void;
	/** Cloudflare now shows a box the person must click. */
	onInteractive: () => void;
	onToken: (token: string) => void;
}

/**
 * Draws one check in `container` and starts it. A failed one is tried again
 * a few times (RETRY_DELAYS_MS), then `onFailure` is called once. Returns
 * what takes it away again; nothing is called after that.
 */
export function drawCheck(
	turnstile: TurnstileApi,
	container: HTMLElement,
	{
		appearance,
		onExpired,
		onFailure,
		onInteractive,
		onToken,
		retryDelays = RETRY_DELAYS_MS,
		siteKey,
		theme,
	}: CheckEvents & {
		appearance: TurnstileOptions["appearance"];
		retryDelays?: readonly number[];
		siteKey: string;
		theme: TurnstileOptions["theme"];
	}
): () => void {
	const always = appearance === "always";
	let id: string | undefined;
	let gone = false;
	let failed = false;
	let retries = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const fail = () => {
		if (!(gone || failed)) {
			failed = true;
			onFailure();
		}
	};
	const retry = () => {
		timer = undefined;
		if (id !== undefined) {
			turnstile.reset(id);
		}
	};

	id = turnstile.render(container, {
		appearance,
		"before-interactive-callback": () => {
			if (!gone) {
				onInteractive();
			}
		},
		callback: (token) => {
			if (gone) {
				return;
			}
			clearTimeout(timer);
			timer = undefined;
			failed = false;
			retries = 0;
			onToken(token);
		},
		"error-callback": (code) => {
			// One problem can be told more than once: a waiting retry covers it.
			if (gone || failed || timer !== undefined) {
				return true;
			}
			const delay = retryDelays[retries];
			if (delay === undefined || !canRetry(code)) {
				fail();
			} else {
				retries += 1;
				timer = setTimeout(retry, delay);
			}
			// Handled here: the form says what went wrong.
			return true;
		},
		"expired-callback": () => {
			if (!gone) {
				onExpired();
			}
		},
		// A form in view keeps a fresh token. A hidden check runs only when
		// asked, so it never starts over on its own.
		"refresh-expired": always ? "auto" : "never",
		"refresh-timeout": always ? "auto" : "manual",
		retry: "never",
		sitekey: siteKey,
		theme,
		"unsupported-callback": fail,
	});

	return () => {
		gone = true;
		clearTimeout(timer);
		if (id !== undefined) {
			turnstile.remove(id);
		}
	};
}
