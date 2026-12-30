import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	CheckFailed,
	type TurnstileCheck,
	useTurnstile,
} from "@/src/components/turnstile-widget";
import { authRequestError } from "./auth-errors";
import {
	CAPTCHA_HEADER,
	CAPTCHA_WORDS,
	captchaFetchOptions,
	type TurnstileOptions,
	turnstileSiteKey,
	turnstileTheme,
	withCheckToken,
} from "./turnstile";
import { canRetry, drawCheck, RETRY_DELAYS_MS } from "./turnstile-check";

const LONG_DASH = /[–—]/;

describe("turnstileSiteKey", () => {
	test("a build without a key, or with a blank one, has no widget", () => {
		expect(turnstileSiteKey(undefined)).toBeUndefined();
		expect(turnstileSiteKey("")).toBeUndefined();
		expect(turnstileSiteKey("   ")).toBeUndefined();
	});

	test("a key is used as given, without spaces around it", () => {
		expect(turnstileSiteKey(" 0x4AAAAAAGiaVWJq8YmjsWBD ")).toBe(
			"0x4AAAAAAGiaVWJq8YmjsWBD"
		);
	});
});

describe("captchaFetchOptions", () => {
	test("sends the token in the header the Better Auth captcha plugin reads", () => {
		expect(CAPTCHA_HEADER).toBe("x-captcha-response");
		expect(captchaFetchOptions("a-token")).toEqual({
			headers: { "x-captcha-response": "a-token" },
		});
	});

	test("adds nothing without a token, so requests stay as they were", () => {
		expect(captchaFetchOptions(undefined)).toEqual({});
		expect(captchaFetchOptions(null)).toEqual({});
		expect(captchaFetchOptions("")).toEqual({});
	});
});

describe("withCheckToken", () => {
	function oneCheck() {
		let token: string | undefined = "a-token";
		return {
			reset: () => {
				token = undefined;
			},
			token: () => token,
		};
	}

	test("a request that worked used the token up", async () => {
		const check = oneCheck();
		const sent = await withCheckToken(check, (token) => Promise.resolve(token));
		expect(sent).toBe("a-token");
		expect(check.token()).toBeUndefined();
	});

	test("so did a request that failed", async () => {
		const check = oneCheck();
		await expect(
			withCheckToken(check, () => Promise.reject(new Error("no answer")))
		).rejects.toThrow("no answer");
		expect(check.token()).toBeUndefined();
	});
});

describe("turnstileTheme", () => {
	test("follows the site's dark theme, and is light otherwise", () => {
		expect(turnstileTheme("dark")).toBe("dark");
		expect(turnstileTheme("light")).toBe("light");
		expect(turnstileTheme(undefined)).toBe("light");
	});
});

describe("captcha errors of the auth server", () => {
	test("are said in plain words", () => {
		expect(
			authRequestError(
				{ code: "MISSING_RESPONSE", message: "Missing CAPTCHA response" },
				"Unable to sign in"
			)
		).toBe(CAPTCHA_WORDS.missing);
		expect(
			authRequestError(
				{
					code: "VERIFICATION_FAILED",
					message: "Captcha verification failed",
				},
				"Unable to sign in"
			)
		).toBe(CAPTCHA_WORDS.failed);
	});

	test("use no long dashes", () => {
		for (const words of Object.values(CAPTCHA_WORDS)) {
			expect(words).not.toMatch(LONG_DASH);
		}
	});
});

function Probe({ siteKey }: { siteKey?: string }) {
	const captcha = useTurnstile({ siteKey });
	return (
		<form>
			{captcha.widget}
			<output>{captcha.blocker() ?? "ready"}</output>
		</form>
	);
}

describe("useTurnstile", () => {
	test("draws nothing and blocks nothing in a build without a site key", () => {
		const html = renderToStaticMarkup(<Probe siteKey="" />);
		expect(html).not.toContain("turnstile");
		expect(html).toContain("<output>ready</output>");
	});

	test("draws the widget and waits for its token with a site key", () => {
		const html = renderToStaticMarkup(<Probe siteKey="test-site-key" />);
		expect(html).toContain('data-testid="turnstile"');
		expect(html).toContain(`<output>${CAPTCHA_WORDS.missing}</output>`);
	});
});

/** A hook's answer, read after the first render of a form. */
function firstRender(appearance: "always" | "interaction-only"): {
	captcha: TurnstileCheck;
	html: string;
} {
	let captcha: TurnstileCheck | undefined;
	function Form() {
		captcha = useTurnstile({ appearance, siteKey: "test-site-key" });
		return <form>{captcha.widget}</form>;
	}
	const html = renderToStaticMarkup(<Form />);
	if (!captcha) {
		throw new Error("The form was not drawn");
	}
	return { captcha, html };
}

describe("a hidden check", () => {
	test("loads nothing until the form asks for it", () => {
		expect(firstRender("interaction-only").html).toBe("<form></form>");
		expect(firstRender("always").html).toContain('data-testid="turnstile"');
	});

	test("that is still running does not ask for a click nobody can make", async () => {
		const { captcha } = firstRender("interaction-only");
		await captcha.finished(0);
		expect(captcha.blocker()).toBe(CAPTCHA_WORDS.slow);
		expect(captcha.token()).toBeUndefined();
	});
});

describe("CheckFailed", () => {
	test("says what happened and offers another try, without sending the form", () => {
		const html = renderToStaticMarkup(
			<CheckFailed
				onRetry={() => {
					// Not pressed here.
				}}
			/>
		);
		expect(html).toContain(CAPTCHA_WORDS.unavailable);
		expect(html).toContain("Try again</button>");
		expect(html).toContain('type="button"');
	});
});

/** One check drawn with a stand-in for Cloudflare's script. */
function draw({
	appearance = "always",
	retryDelays = [0, 0],
}: {
	appearance?: "always" | "interaction-only";
	retryDelays?: number[];
} = {}) {
	const calls: string[] = [];
	let options: TurnstileOptions | undefined;
	const remove = drawCheck(
		{
			remove: (id) => calls.push(`remove ${id}`),
			render: (_container, given) => {
				options = given;
				return "w1";
			},
			reset: (id) => calls.push(`reset ${id}`),
		},
		{} as HTMLElement,
		{
			appearance,
			onExpired: () => calls.push("expired"),
			onFailure: () => calls.push("failure"),
			onInteractive: () => calls.push("interactive"),
			onToken: (token) => calls.push(`token ${token}`),
			retryDelays,
			siteKey: "test-site-key",
			theme: "light",
		}
	);
	if (!options) {
		throw new Error("The check was not drawn");
	}
	return { calls, options, remove };
}

const nextTry = () => new Promise((resolve) => setTimeout(resolve, 10));

describe("drawCheck", () => {
	test("leaves no retry to Cloudflare, whose own retry has no limit", () => {
		expect(draw().options.retry).toBe("never");
		expect(RETRY_DELAYS_MS.length).toBeLessThanOrEqual(3);
	});

	test("a form in view keeps a fresh token, a hidden check does not restart", () => {
		const always = draw().options;
		expect(always["refresh-expired"]).toBe("auto");
		expect(always["refresh-timeout"]).toBe("auto");
		const hidden = draw({ appearance: "interaction-only" }).options;
		expect(hidden["refresh-expired"]).toBe("never");
		expect(hidden["refresh-timeout"]).toBe("manual");
	});

	test("tries a failed check again, then stops and says so once", async () => {
		const { calls, options } = draw();
		for (let at = 0; at < 5; at += 1) {
			expect(options["error-callback"]("300010")).toBe(true);
			await nextTry();
		}
		expect(calls).toEqual(["reset w1", "reset w1", "failure"]);
	});

	test("one problem told twice is one retry", async () => {
		const { calls, options } = draw();
		options["error-callback"]("300010");
		options["error-callback"]("300010");
		await nextTry();
		expect(calls).toEqual(["reset w1"]);
	});

	test("a token stops the waiting retry and gives the next failure its tries back", async () => {
		const { calls, options } = draw({ retryDelays: [5] });
		options["error-callback"]("300010");
		options.callback("a");
		await nextTry();
		expect(calls).toEqual(["token a"]);
		options["error-callback"]("300010");
		await nextTry();
		expect(calls).toEqual(["token a", "reset w1"]);
	});

	test("does not repeat what a new try can not solve", async () => {
		expect(canRetry("110200")).toBe(false);
		expect(canRetry("600010")).toBe(true);
		expect(canRetry(undefined)).toBe(true);
		const { calls, options } = draw();
		options["error-callback"]("110200");
		await nextTry();
		expect(calls).toEqual(["failure"]);
	});

	test("a browser Turnstile does not support fails at once", () => {
		const { calls, options } = draw();
		options["unsupported-callback"]();
		expect(calls).toEqual(["failure"]);
	});

	test("nothing runs or is called after the form took it away", async () => {
		const { calls, options, remove } = draw();
		options["error-callback"]("300010");
		remove();
		options.callback("late");
		options["error-callback"]("300010");
		options["expired-callback"]();
		await nextTry();
		expect(calls).toEqual(["remove w1"]);
	});
});
