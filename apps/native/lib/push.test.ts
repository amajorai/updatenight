import { describe, expect, it } from "bun:test";
import { parsePushDevice, pushTarget } from "./push";

describe("pushTarget", () => {
	it("opens a post on its own screen", () => {
		expect(pushTarget("/posts/6650f0")).toEqual({
			kind: "screen",
			href: "/post/6650f0",
		});
	});

	it("opens the pages the app has no screen for on the site", () => {
		for (const path of [
			"/people/ada",
			"/people/ada/followers",
			"/jobs/engineer-at-acme",
			"/newsletter/week-52",
		]) {
			expect(pushTarget(path)).toEqual({ kind: "site", path });
		}
	});

	it("goes nowhere for anything else", () => {
		for (const url of [
			undefined,
			null,
			42,
			"",
			"/",
			"/account",
			"/posts/",
			"/posts/a/b",
			"//example.com/posts/a",
			"https://example.com",
		]) {
			expect(pushTarget(url)).toBeNull();
		}
	});
});

describe("parsePushDevice", () => {
	it("reads what the app stored", () => {
		const device = { token: "ExponentPushToken[a]", userId: "u1" };
		expect(parsePushDevice(JSON.stringify(device))).toEqual(device);
	});

	it("is null for a missing or broken value", () => {
		for (const value of [null, undefined, "", "null", "{", '{"token":"a"}']) {
			expect(parsePushDevice(value)).toBeNull();
		}
	});
});
