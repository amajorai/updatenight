/** Cloudflare's security check and the mail service of feature-account-forms. */

/** Cloudflare's public key for tests; the build draws the check with it. */
export const CHECK_KEY = "1x00000000000000000000AA";
export const MAIL_HOST = "send.account.example";

/**
 * A stand-in for Turnstile. `window.madeUpCheck` says how it goes: "fail"
 * (every try fails), "slow" (after three seconds), else it passes at once. The
 * box says so when it passed: the form does not send before.
 */
const CHECK = `
	const boxes = new Map();
	let count = 0;
	const start = (id) => {
		const { container, options } = boxes.get(id);
		const how = window.madeUpCheck ?? "pass";
		window.madeUpTries = (window.madeUpTries ?? 0) + 1;
		if (options.appearance === "always") {
			container.innerHTML = '<div style="width:300px;height:65px;border:1px solid #8888;display:flex;align-items:center;padding-left:14px;font:14px sans-serif;background:' + (options.theme === "dark" ? "#232323;color:#fff" : "#fafafa;color:#222") + '">Made-up security check</div>';
		}
		setTimeout(() => {
			if (boxes.has(id)) {
				if (how === "fail") options["error-callback"]("300030");
				else {
					container.querySelector("div")?.append(" passed");
					options.callback("made-up-token-" + id);
				}
			}
		}, how === "slow" ? 3000 : 200);
	};
	window.turnstile = {
		remove: (id) => { boxes.get(id)?.container.replaceChildren(); boxes.delete(id); },
		render: (container, options) => { count += 1; const id = "box-" + count; boxes.set(id, { container, options }); start(id); return id; },
		reset: (id) => { if (boxes.has(id)) start(id); },
	};
`;

export const answers = {
	"challenges.cloudflare.com": () =>
		new Response(CHECK, {
			headers: {
				"access-control-allow-origin": "*",
				"cache-control": "public, max-age=300",
				"content-type": "text/javascript",
			},
		}),
	[MAIL_HOST]: () => Response.json({ emailId: "made-up-account" }),
};
