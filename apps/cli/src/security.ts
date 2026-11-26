const JSON_INDENT = 2;
const UNICODE_ESCAPE_LENGTH = 4;
const HEXADECIMAL = 16;

const CONTROL_CHARACTER = /\p{Cc}/u;
const CONTROL_CHARACTERS = /\p{Cc}/gu;
const CONTROL_CHARACTERS_EXCEPT_LINE_FEEDS = /[^\P{Cc}\n]/gu;
const CONTROL_CHARACTERS_EXCEPT_LINE_FEEDS_AND_TABS = /[^\P{Cc}\n\t]/gu;
const CARRIAGE_RETURNS = /\r\n?/g;

/**
 * Removes every control character so text from the API cannot drive the
 * terminal with escape sequences, bells, or cursor movement. Use this for
 * values that belong on one line.
 */
export const terminalText = (value: string): string =>
	value.replace(CONTROL_CHARACTERS, "");

/**
 * Like terminalText, but keeps line feeds and tabs for multi-line values such
 * as descriptions and install snippets. Carriage returns become line feeds so
 * they cannot move the cursor back over text that was already printed.
 */
export const terminalBlock = (value: string): string =>
	value
		.replace(CARRIAGE_RETURNS, "\n")
		.replace(CONTROL_CHARACTERS_EXCEPT_LINE_FEEDS_AND_TABS, "");

/**
 * Serializes JSON for the terminal without losing data. JSON.stringify already
 * escapes C0 controls. DEL and the C1 controls (which include a one-character
 * CSI) are left raw, so they are escaped here.
 */
export const terminalJson = (value: unknown): string =>
	JSON.stringify(value, null, JSON_INDENT).replace(
		CONTROL_CHARACTERS_EXCEPT_LINE_FEEDS,
		(character) =>
			`\\u${character
				.charCodeAt(0)
				.toString(HEXADECIMAL)
				.padStart(UNICODE_ESCAPE_LENGTH, "0")}`,
	);

export const isLoopbackHostname = (hostname: string): boolean =>
	hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";

/**
 * Validates a link before it is handed to the system browser. Only HTTPS
 * links, or HTTP links to this machine, are accepted. Links with embedded
 * credentials or control characters are rejected.
 */
export const parseBrowserUrl = (target: string): URL => {
	if (CONTROL_CHARACTER.test(target)) {
		throw new Error("Browser links cannot contain control characters.");
	}

	let url: URL;
	try {
		url = new URL(target);
	} catch (error) {
		throw new Error("Browser links must be absolute URLs.", { cause: error });
	}

	const isLocalHttp =
		url.protocol === "http:" && isLoopbackHostname(url.hostname);
	if (url.protocol !== "https:" && !isLocalHttp) {
		throw new Error("Only HTTPS links and localhost HTTP links can be opened.");
	}
	if (url.username || url.password) {
		throw new Error("Browser links cannot contain credentials.");
	}
	return url;
};
