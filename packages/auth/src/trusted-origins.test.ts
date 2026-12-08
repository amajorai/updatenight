import {
	afterEach,
	beforeEach,
	expect,
	setSystemTime,
	spyOn,
	test,
} from "bun:test";
import { createTrustedOrigins } from "./trusted-origins";

// The trusted origins the auth server hands to better-auth, and the old web
// address of LEGACY_WEB_ORIGIN_UNTIL in them.

const SWITCH = new Date("2026-12-08T04:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const OLD = "https://app.updatenight.com";
const CHROME = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
const SETTINGS = {
	CORS_EXTENSION_ORIGINS: `${CHROME},https://evil.test`,
	CORS_ORIGIN: "https://updatenight.com",
	NODE_ENV: "production",
};
const request = () =>
	new Request("https://api.updatenight.com/api/auth/verify-email");

let warn: ReturnType<typeof spyOn<Console, "warn">>;

beforeEach(() => {
	setSystemTime(SWITCH);
	warn = spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
	setSystemTime();
	warn.mockRestore();
});

test("without the setting the old address is never trusted", () => {
	const origins = createTrustedOrigins(SETTINGS);

	expect(origins(request())).toEqual([
		"https://updatenight.com",
		"updatenight://",
		CHROME,
	]);
	expect(origins()).toEqual(origins(request()));
	expect(warn).not.toHaveBeenCalled();
});

test("within the window the old address is trusted on requests only", () => {
	const origins = createTrustedOrigins({
		...SETTINGS,
		LEGACY_WEB_ORIGIN_UNTIL: "2026-12-15T04:00:00Z",
	});

	expect(origins(request())).toEqual([
		"https://updatenight.com",
		"updatenight://",
		CHROME,
		OLD,
	]);
	// The list better-auth makes at start, without a request, and keeps for
	// direct auth.api calls never holds it.
	expect(origins()).not.toContain(OLD);
	expect(warn).not.toHaveBeenCalled();
});

test("the old address drops out when the window ends, without a restart", () => {
	const origins = createTrustedOrigins({
		...SETTINGS,
		LEGACY_WEB_ORIGIN_UNTIL: "2026-12-15T04:00:00Z",
	});

	setSystemTime(new Date(SWITCH.getTime() + 7 * DAY - 1));
	expect(origins(request())).toContain(OLD);
	setSystemTime(new Date(SWITCH.getTime() + 7 * DAY));
	expect(origins(request())).not.toContain(OLD);
	setSystemTime(new Date(SWITCH.getTime() + 60 * DAY));
	expect(origins(request())).not.toContain(OLD);
});

test("a window that has already passed trusts nothing and warns about nothing", () => {
	const origins = createTrustedOrigins({
		...SETTINGS,
		LEGACY_WEB_ORIGIN_UNTIL: "2026-12-01T00:00:00Z",
	});

	expect(origins(request())).not.toContain(OLD);
	expect(warn).not.toHaveBeenCalled();
});

test("a bad or too distant setting warns once, without its value, and trusts nothing", () => {
	for (const value of [
		"2026-12-14",
		"https://evil.test",
		"2026-12-17T04:00:01Z",
		"2027-12-15T04:00:00Z",
	]) {
		warn.mockClear();
		const origins = createTrustedOrigins({
			...SETTINGS,
			LEGACY_WEB_ORIGIN_UNTIL: value,
		});
		for (let call = 0; call < 3; call += 1) {
			expect(origins(request())).not.toContain(OLD);
		}

		expect(warn).toHaveBeenCalledTimes(1);
		const [message] = warn.mock.calls[0] ?? [];
		expect(String(message)).toStartWith("[auth] LEGACY_WEB_ORIGIN_UNTIL ");
		expect(String(message)).not.toContain(value);
	}
});
